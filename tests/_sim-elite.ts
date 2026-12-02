import { writeFileSync } from 'node:fs';
import { AI_PASS_THRESHOLD, evaluateMove } from '../src/game/ai.ts';
import { seededRng } from '../src/game/deck.ts';
import { createMatch, getLegalMoves, getWinner, pass, playCard, scoreBoard } from '../src/game/gameEngine.ts';
import { buildPokemonDeck } from '../src/game/pokemonCards.ts';
import type { Card, GameState, Move, PlayerId } from '../src/game/types.ts';
import { catalog } from './_util.ts';

const ELITE = ['150', '250', '384', '493'];
const NAMES: Record<string, string> = { '150': 'Mewtwo', '250': 'Ho-Oh', '384': 'Rayquaza', '493': 'Arceus' };
const pool = catalog.filter((card) => !ELITE.includes(card.id));
const cardOf = (id: string): Card => catalog.find((card) => card.id === id) as Card;
const rayquazaWith = (columns: number): Card => ({ ...cardOf('384'), ability: { type: 'CLEAR_SKY', value: columns } });
interface Entry { readonly label: string; readonly id: string; readonly card: Card }
const ENTRIES: readonly Entry[] = [
  { label: 'Mewtwo', id: '150', card: cardOf('150') },
  { label: 'Ho-Oh', id: '250', card: cardOf('250') },
  { label: 'Rayq. 1 col', id: '384', card: rayquazaWith(1) },
  { label: 'Rayq. 2 col', id: '384', card: rayquazaWith(2) },
  { label: 'Arceus', id: '493', card: cardOf('493') },
];

function setup(seed: number, holder: PlayerId, star: Card | null): GameState | null {
  const rng = seededRng(seed);
  const decks = { P1: buildPokemonDeck(pool, rng), AI: buildPokemonDeck(pool, rng) };
  let state = createMatch({ decks, rng: seededRng(seed + 100000), firstPlayer: 'P1' });
  const hand = [...state.hands[holder]];
  const index = hand.findIndex((card) => card.cost === 3);
  if (index < 0) return null;
  if (star !== null) hand[index] = star;
  state = { ...state, hands: { ...state.hands, [holder]: hand } };
  return state;
}

interface Outcome { winner: PlayerId | 'draw'; margin: number; played: boolean; destroyedOwn: number; destroyedRival: number; resetFired: boolean; ownCardsAtPlay: number; ownRowAtPlay: number }

function best(state: GameState, moves: readonly Move[]): { move: Move; score: number } | null {
  let top: { move: Move; score: number } | null = null;
  for (const move of moves) {
    const evaluation = evaluateMove(state, move);
    if (evaluation !== null && (top === null || evaluation.score > top.score)) top = { move, score: evaluation.score };
  }
  return top;
}

function run(seed: number, holder: PlayerId, star: Card | null, blind: boolean): Outcome | null {
  let state = setup(seed, holder, star);
  if (state === null) return null;
  const starId = star?.id;
  let played = false;
  let destroyedOwn = 0;
  let destroyedRival = 0;
  let resetFired = false;
  let ownCardsAtPlay = 0;
  let ownRowAtPlay = 0;
  for (let step = 0; step < 300 && state.status === 'playing'; step++) {
    const moves = getLegalMoves(state);
    const mover = state.current;
    const starMoves = starId === undefined ? [] : moves.filter((move) => mover === holder && move.cardId === starId);
    let move: Move | null;
    if (blind && starMoves.length > 0) move = (best(state, starMoves) as { move: Move }).move;
    else {
      const top = best(state, moves);
      move = top === null || top.score < AI_PASS_THRESHOLD ? null : top.move;
    }
    if (move === null) {
      const result = pass(state);
      if (!result.ok) break;
      state = result.state;
      continue;
    }
    const playsStar = starId !== undefined && mover === holder && move.cardId === starId;
    if (playsStar) {
      played = true;
      ownCardsAtPlay = state.board.flat().filter((cell) => cell.card !== null && cell.owner === mover).length;
      ownRowAtPlay = state.board.flat().filter((cell, index) => cell.card !== null && cell.owner === mover && (mover === 'P1' ? index % 5 : 4 - (index % 5)) < 2).length;
    }
    const result = playCard(state, move.cardId, move.row, move.col, move.copy, move.into);
    if (!result.ok) break;
    if (playsStar) {
      for (const change of result.powerChanges) if (change.kind === 'destroy') (change.owner === mover ? destroyedOwn++ : destroyedRival++);
      if (starId === '493' && result.state.board[move.row][move.col].card !== null && (result.state.board[move.row][move.col].bonus ?? 0) < 0) resetFired = true;
    }
    state = result.state;
  }
  const totals = scoreBoard(state.board).totals;
  return { winner: getWinner(state) ?? 'draw', margin: totals.P1 - totals.AI, played, destroyedOwn, destroyedRival, resetFired, ownCardsAtPlay, ownRowAtPlay };
}

const mean = (list: number[]): number => (list.length === 0 ? Number.NaN : list.reduce((sum, value) => sum + value, 0) / list.length);
const pct = (value: number): string => (Number.isNaN(value) ? '  n/d' : `${(value * 100).toFixed(0).padStart(3)}%`);
const num = (value: number, digits = 1): string => (Number.isNaN(value) ? 'n/d' : (value >= 0 ? '+' : '') + value.toFixed(digits));
const plain = (value: number, digits = 1): string => (Number.isNaN(value) ? 'n/d' : value.toFixed(digits));

const [, , modeArg, from, to, outFile] = process.argv;
const seeds = Array.from({ length: Number(to) - Number(from) + 1 }, (_, index) => Number(from) + index);
const blind = modeArg === 'blind';
const cases = seeds.flatMap((seed) => (['P1', 'AI'] as const).map((holder) => ({ seed, holder })));
const score = (o: Outcome, holder: PlayerId): number => (o.winner === holder ? 1 : o.winner === 'draw' ? 0.5 : 0);
const marginOf = (o: Outcome, holder: PlayerId): number => (holder === 'P1' ? o.margin : -o.margin);
const lines: string[] = [];
const started = Date.now();

const controls = new Map<string, Outcome | null>();
for (const { seed, holder } of cases) controls.set(`${seed}:${holder}`, run(seed, holder, null, blind));
lines.push(`ELITE | politica: ${blind ? 'JUGARLA EN CUANTO SE PUEDA (a ciegas)' : 'la IA decide (solo la juega si le compensa)'} | la carta sustituye a una de coste 3 de la mano inicial | control = la misma partida con la carta normal`);
lines.push('carta'.padEnd(12) + ' partidas | la juega | victorias cuando la juega (control) | margen cuando la juega (control) | muertas propias | muertas rivales');
for (const { label, id, card: star } of ENTRIES) {
  const rows: Outcome[] = [];
  const pairs: { test: number; control: number; mTest: number; mControl: number }[] = [];
  let games = 0;
  for (const { seed, holder } of cases) {
    const control = controls.get(`${seed}:${holder}`);
    if (control === null || control === undefined) continue;
    const outcome = run(seed, holder, star, blind) as Outcome;
    games++;
    if (outcome.played) {
      rows.push(outcome);
      pairs.push({ test: score(outcome, holder), control: score(control, holder), mTest: marginOf(outcome, holder), mControl: marginOf(control, holder) });
    }
  }
  lines.push(`${label.padEnd(12)} ${String(games).padStart(8)} | ${pct(rows.length / games)} (${rows.length}) | ${pct(mean(pairs.map((p) => p.test)))} (${pct(mean(pairs.map((p) => p.control)))}) | ${plain(mean(pairs.map((p) => p.mTest)))} (${plain(mean(pairs.map((p) => p.mControl)))}) | ${plain(mean(rows.map((r) => r.destroyedOwn)), 2)} | ${plain(mean(rows.map((r) => r.destroyedRival)), 2)}`);
  if (id === '493') lines.push(`   Arceus: el reseteo salta en ${pct(mean(rows.map((r) => (r.resetFired ? 1 : 0))))} de las veces que se juega`);
  if (id === '384') lines.push(`   ${label}: cartas propias en sus 2 columnas al jugarla ${plain(mean(rows.map((r) => r.ownRowAtPlay)), 2)}; en el tablero ${plain(mean(rows.map((r) => r.ownCardsAtPlay)), 2)}; sin ninguna en esas columnas ${pct(mean(rows.map((r) => (r.ownRowAtPlay === 0 ? 1 : 0))))}`);
  if (id === '250') lines.push(`   Ho-Oh: cartas propias en el tablero al jugarla ${plain(mean(rows.map((r) => r.ownCardsAtPlay)), 2)}; sin ninguna carta propia (handicap gratis) en ${pct(mean(rows.map((r) => (r.ownCardsAtPlay === 0 ? 1 : 0))))}`);
  if (id === '150') lines.push(`   Mewtwo: cartas propias en el tablero al jugarla ${plain(mean(rows.map((r) => r.ownCardsAtPlay)), 2)}`);
  void num;
}
lines.push('');
lines.push(`tiempo: ${((Date.now() - started) / 1000).toFixed(0)} s`);
writeFileSync(outFile, lines.join('\n') + '\n', 'utf8');
