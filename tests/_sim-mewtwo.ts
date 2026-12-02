import { writeFileSync } from 'node:fs';
import { AI_PASS_THRESHOLD } from '../src/game/ai.ts';
import { seededRng } from '../src/game/deck.ts';
import { createMatch, getLegalMoves, getWinner, pass, playCard, previewPlay, scoreBoard } from '../src/game/gameEngine.ts';
import { buildPokemonDeck } from '../src/game/pokemonCards.ts';
import type { Board, Card, GameState, Move, PlayerId, RowScore } from '../src/game/types.ts';
import { catalog } from './_util.ts';

const CURSE = 2;
type Scope = 'all' | 'other-rows' | null;
interface Variant { readonly key: string; readonly mew: Card; readonly scope: Scope; readonly amount?: number }

const original = catalog.find((card) => card.id === '150') as Card;
const { ability: _removed, ...bare } = original;
const strong: Card = { ...bare, power: 11 };
const VARIANTS: readonly Variant[] = [
  { key: 'Mewtwo 11, -2 otras filas (decidido)', mew: strong, scope: 'other-rows', amount: 2 },
  { key: 'Mewtwo 11, -1 otras filas', mew: strong, scope: 'other-rows', amount: 1 },
  { key: 'Mew 3, +2 otras filas (decidido)', mew: { ...bare, power: 3 }, scope: 'other-rows', amount: -2 },
  { key: 'Mew 4, +2 otras filas', mew: { ...bare, power: 4 }, scope: 'other-rows', amount: -2 },
  { key: 'Mew 5, +2 otras filas', mew: { ...bare, power: 5 }, scope: 'other-rows', amount: -2 },
  { key: 'Mew 3, +3 otras filas', mew: { ...bare, power: 3 }, scope: 'other-rows', amount: -3 },
  { key: 'Mew 5, +2 toda la mesa (el de antes)', mew: { ...bare, power: 5 }, scope: 'all', amount: -2 },
  { key: 'referencia: coste 3 normal, poder 6', mew: { ...bare, power: 6 }, scope: null },
];
const NEUTRAL = VARIANTS[0];
const pool = catalog.filter((card) => card.id !== '150');
const other = (player: PlayerId): PlayerId => (player === 'P1' ? 'AI' : 'P1');
const rowDiff = (row: RowScore, player: PlayerId): number => (player === 'P1' ? row.P1 - row.AI : row.AI - row.P1);

interface Cursed { board: Board; destroyed: number; powerLost: number }
function applyCurse(board: Board, row: number, col: number, player: PlayerId, scope: 'all' | 'other-rows', amount: number): Cursed {
  let destroyed = 0;
  let powerLost = 0;
  const next = board.map((cells, r) => cells.map((cell, c) => {
    if (cell.card === null || cell.owner !== player || (r === row && c === col)) return cell;
    if (scope === 'other-rows' && r === row) return cell;
    const before = cell.card.power + (cell.bonus ?? 0);
    if (before - amount <= 0) { destroyed++; powerLost += before; return { owner: cell.owner, pawns: 1, card: null }; }
    powerLost += amount;
    return { ...cell, bonus: (cell.bonus ?? 0) - amount };
  }));
  return { board: next, destroyed, powerLost };
}

const isMew = (state: GameState, move: Move): boolean => state.hands[state.current].find((card) => card.id === move.cardId)?.id === '150';
const withMew = (state: GameState, holder: PlayerId, mew: Card): GameState => ({ ...state, hands: { ...state.hands, [holder]: state.hands[holder].map((card) => (card.id === '150' ? mew : card)) } });

interface Assessment { score: number; swing: number; destroyed: number; powerLost: number }
/** Puntuación de la jugada para la IA que ve todo el tablero, puntos que gana o pierde al instante y daño que se hace a sí mismo. */
function assess(state: GameState, move: Move, variant: Variant): Assessment | null {
  const preview = previewPlay(state, move.cardId, move.row, move.col, move.copy, move.into);
  if (!preview.ok) return null;
  const player = state.current;
  let board = preview.board;
  let destroyed = 0;
  let powerLost = 0;
  if (variant.scope !== null && isMew(state, move)) {
    const cursed = applyCurse(board, move.row, move.col, player, variant.scope, variant.amount ?? 2);
    board = cursed.board;
    destroyed = cursed.destroyed;
    powerLost = cursed.powerLost;
  }
  let conquered = 0;
  let stolen = 0;
  let pawnLevels = 0;
  for (const change of preview.changes) {
    if (change.before.owner === null) conquered++;
    else if (change.before.owner !== player) stolen++;
    else pawnLevels += change.after.pawns - change.before.pawns;
  }
  const beforeScore = scoreBoard(state.board);
  const afterScore = scoreBoard(board);
  let score = conquered * 10 + stolen * 20 + pawnLevels * 5;
  for (let r = 0; r < beforeScore.rows.length; r++) {
    const b = rowDiff(beforeScore.rows[r], player);
    const a = rowDiff(afterScore.rows[r], player);
    score += (a - b) * 3;
    if (b <= 0 && a > 0) score += 15;
    if (b > 0 && a <= 0) score -= 15;
  }
  const op = other(player);
  const swing = afterScore.totals[player] - afterScore.totals[op] - (beforeScore.totals[player] - beforeScore.totals[op]);
  return { score, swing, destroyed, powerLost };
}

interface Best { move: Move; a: Assessment }
function best(state: GameState, moves: readonly Move[], variant: Variant): Best | null {
  let top: Best | null = null;
  for (const move of moves) {
    const a = assess(state, move, variant);
    if (a !== null && (top === null || a.score > top.a.score)) top = { move, a };
  }
  return top;
}

const alliesOf = (state: GameState, player: PlayerId): number => state.board.flat().filter((cell) => cell.card !== null && cell.owner === player).length;
const split = (state: GameState): { mew: Move[]; rest: Move[] } => {
  const moves = getLegalMoves(state);
  return { mew: moves.filter((move) => isMew(state, move)), rest: moves.filter((move) => !isMew(state, move)) };
};

function setup(seed: number, holder: PlayerId, mew: Card | null): GameState | null {
  const rng = seededRng(seed);
  const decks = { P1: buildPokemonDeck(pool, rng), AI: buildPokemonDeck(pool, rng) };
  let state = createMatch({ decks, rng: seededRng(seed + 100000), firstPlayer: 'P1' });
  const hand = [...state.hands[holder]];
  const index = hand.findIndex((card) => card.cost === 3);
  if (index < 0) return null;
  if (mew !== null) hand[index] = mew;
  state = { ...state, hands: { ...state.hands, [holder]: hand } };
  return state;
}

const mean = (list: number[]): number => (list.length === 0 ? Number.NaN : list.reduce((sum, value) => sum + value, 0) / list.length);
const pct = (value: number): string => (Number.isNaN(value) ? '  n/d' : `${(value * 100).toFixed(0).padStart(3)}%`);
const num = (value: number, digits = 1): string => (Number.isNaN(value) ? ' n/d' : (value >= 0 ? '+' : '') + value.toFixed(digits));
const plain = (value: number, digits = 1): string => (Number.isNaN(value) ? 'n/d' : value.toFixed(digits));

const [, , modeArg, from, to, outFile] = process.argv;
const seeds = Array.from({ length: Number(to) - Number(from) + 1 }, (_, index) => Number(from) + index);
const lines: string[] = [];
const started = Date.now();

if (modeArg === 'points') {
  interface Rec { allies: number; prefers: boolean; mew: number; alt: number; destroyed: number; powerLost: number; first: boolean }
  const records = new Map<string, Rec[]>(VARIANTS.map((variant) => [variant.key, []]));
  let games = 0;
  let gamesWithChance = 0;
  for (const seed of seeds) {
    for (const holder of ['P1', 'AI'] as const) {
      let state = setup(seed, holder, strong);
      if (state === null) continue;
      games++;
      let first = true;
      for (let step = 0; step < 300 && state.status === 'playing'; step++) {
        const { mew, rest } = split(state);
        const altBest = best(state, rest, NEUTRAL);
        const altOk = altBest !== null && altBest.a.score >= AI_PASS_THRESHOLD;
        if (state.current === holder && mew.length > 0) {
          for (const variant of VARIANTS) {
            const here = withMew(state, holder, variant.mew);
            const mewBest = best(here, mew, variant);
            if (mewBest === null) continue;
            const altScore = altOk ? altBest.a.score : AI_PASS_THRESHOLD - 1;
            records.get(variant.key)?.push({ allies: alliesOf(state, holder), prefers: mewBest.a.score >= AI_PASS_THRESHOLD && mewBest.a.score > altScore, mew: mewBest.a.swing, alt: altOk ? altBest.a.swing : 0, destroyed: mewBest.a.destroyed, powerLost: mewBest.a.powerLost, first });
          }
          if (first) gamesWithChance++;
          first = false;
        }
        const move = altOk ? altBest.move : null;
        const result = move === null ? pass(state) : playCard(state, move.cardId, move.row, move.col, move.copy, move.into);
        if (!result.ok) break;
        state = result.state;
      }
    }
  }
  lines.push(`PUNTOS AL INSTANTE | ${games} partidas con Mewtwo en la mano inicial; en ${gamesWithChance} (${pct(gamesWithChance / games)}) llega un momento en que se puede jugar (hace falta una casilla propia con 3 peones)`);
  lines.push('Cada fila: momentos en los que se puede jugar Mewtwo. "mejor opcion" = la IA la prefiere a su mejor alternativa. "Mewtwo" y "alternativa" = cambio inmediato en la diferencia de puntos (tuyos - rival) al jugar la mejor Mewtwo / la mejor alternativa.');
  const buckets: { name: string; min: number; max: number }[] = [{ name: '0-3 propias', min: 0, max: 3 }, { name: '4-5 propias', min: 4, max: 5 }, { name: '6-7 propias', min: 6, max: 7 }, { name: '8+ propias', min: 8, max: 99 }];
  for (const variant of VARIANTS) {
    const all = records.get(variant.key) as Rec[];
    const firsts = all.filter((rec) => rec.first);
    lines.push('');
    lines.push(`${variant.key}: ${all.length} momentos (${firsts.length} primeros de cada partida) | mejor opcion en ${pct(mean(all.map((rec) => (rec.prefers ? 1 : 0))))} (en el primero de cada partida: ${pct(mean(firsts.map((rec) => (rec.prefers ? 1 : 0))))}) | Mewtwo ${num(mean(all.map((rec) => rec.mew)))} pts vs alternativa ${num(mean(all.map((rec) => rec.alt)))} pts | cartas propias muertas ${plain(mean(all.map((rec) => rec.destroyed)), 2)}, poder propio perdido ${plain(mean(all.map((rec) => rec.powerLost)))}`);
    for (const bucket of buckets) {
      const part = all.filter((rec) => rec.allies >= bucket.min && rec.allies <= bucket.max);
      if (part.length === 0) continue;
      lines.push(`   ${bucket.name.padEnd(12)} n=${String(part.length).padStart(5)} | mejor opcion ${pct(mean(part.map((rec) => (rec.prefers ? 1 : 0))))} | Mewtwo ${num(mean(part.map((rec) => rec.mew))).padStart(6)} pts | alternativa ${num(mean(part.map((rec) => rec.alt))).padStart(6)} pts | muertas ${plain(mean(part.map((rec) => rec.destroyed)), 2)}`);
    }
  }
} else {
  const blind = modeArg === 'blind';
  interface Outcome { winner: PlayerId | 'draw'; margin: number; played: boolean; destroyed: number }
  const run = (seed: number, holder: PlayerId, variant: Variant | null): Outcome | null => {
    let state = setup(seed, holder, variant === null ? null : variant.mew);
    if (state === null) return null;
    const v = variant ?? NEUTRAL;
    let played = false;
    let destroyed = 0;
    for (let step = 0; step < 300 && state.status === 'playing'; step++) {
      const { mew, rest } = split(state);
      const mover = state.current;
      let move: Move | null;
      if (blind && mover === holder && mew.length > 0) move = (best(state, mew, v) as Best).move;
      else {
        const top = best(state, mew.length > 0 ? [...rest, ...mew] : rest, v);
        move = top === null || top.a.score < AI_PASS_THRESHOLD ? null : top.move;
      }
      if (move === null) {
        const result = pass(state);
        if (!result.ok) break;
        state = result.state;
        continue;
      }
      const playsMew = mover === holder && isMew(state, move);
      const result = playCard(state, move.cardId, move.row, move.col, move.copy, move.into);
      if (!result.ok) break;
      if (playsMew && v.scope !== null) {
        const cursed = applyCurse(result.state.board, move.row, move.col, mover, v.scope, v.amount ?? 2);
        state = { ...result.state, board: cursed.board };
        destroyed = cursed.destroyed;
      } else state = result.state;
      if (playsMew) played = true;
    }
    const totals = scoreBoard(state.board).totals;
    return { winner: getWinner(state) ?? 'draw', margin: totals.P1 - totals.AI, played, destroyed };
  };
  const score = (o: Outcome, holder: PlayerId): number => (o.winner === holder ? 1 : o.winner === 'draw' ? 0.5 : 0);
  const marginOf = (o: Outcome, holder: PlayerId): number => (holder === 'P1' ? o.margin : -o.margin);
  const cases = seeds.flatMap((seed) => (['P1', 'AI'] as const).map((holder) => ({ seed, holder })));
  const controls = new Map<string, Outcome | null>();
  for (const { seed, holder } of cases) controls.set(`${seed}:${holder}`, run(seed, holder, null));
  lines.push(`RESULTADO DE LA PARTIDA | politica: ${blind ? 'JUGAR MEWTWO EN CUANTO SE PUEDA (a ciegas)' : 'la IA decide (solo la juega si le compensa)'} | Mewtwo en la mano inicial, sustituye a una carta de coste 3 | control = la misma partida con esa carta normal`);
  lines.push('variante'.padEnd(26) + ' partidas | la juega | victorias cuando la juega (control en esas mismas partidas) | margen de puntos cuando la juega (control) | cartas propias muertas');
  for (const variant of VARIANTS) {
    const rows: { test: number; control: number; mTest: number; mControl: number; destroyed: number }[] = [];
    let games = 0;
    for (const { seed, holder } of cases) {
      const control = controls.get(`${seed}:${holder}`);
      if (control === null || control === undefined) continue;
      const outcome = run(seed, holder, variant) as Outcome;
      games++;
      if (outcome.played) rows.push({ test: score(outcome, holder), control: score(control, holder), mTest: marginOf(outcome, holder), mControl: marginOf(control, holder), destroyed: outcome.destroyed });
    }
    lines.push(`${variant.key.padEnd(26)} ${String(games).padStart(8)} | ${pct(rows.length / games)} (${rows.length}) | ${pct(mean(rows.map((r) => r.test)))} (${pct(mean(rows.map((r) => r.control)))}) | ${plain(mean(rows.map((r) => r.mTest)))} (${plain(mean(rows.map((r) => r.mControl)))}) | ${plain(mean(rows.map((r) => r.destroyed)), 2)}`);
  }
}
lines.push('');
lines.push(`tiempo: ${((Date.now() - started) / 1000).toFixed(0)} s`);
writeFileSync(outFile, lines.join('\n') + '\n', 'utf8');
