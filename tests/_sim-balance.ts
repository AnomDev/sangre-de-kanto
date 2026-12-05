import { writeFileSync } from 'node:fs';
import { chooseBestMove, evaluateMove } from '../src/game/ai.ts';
import { copyId } from '../src/game/deckbuilder.ts';
import { seededRng } from '../src/game/deck.ts';
import { hasEvolution } from '../src/game/evolution.ts';
import { createMatch, getLegalMoves, getWinner, pass, playCard, scoreBoard } from '../src/game/gameEngine.ts';
import { buildPokemonDeck, pokedexId } from '../src/game/pokemonCards.ts';
import type { Card, GameState, PlayerId } from '../src/game/types.ts';
import { catalog } from './_util.ts';

/**
 * Simulador de balance carta a carta. Para cada carta del catálogo se juegan partidas IA contra IA con las reglas y la IA reales del juego,
 * en pares: la misma semilla, el mismo rival y el mismo orden de salida, una vez con el mazo base de P1 (control) y otra con la carta probada
 * puesta en lugar de otra del mismo coste. La diferencia de resultado entre las dos es lo que aporta la carta.
 *   modo "single": una copia de la carta
 *   modo "forced": una copia que P1 juega EN CUANTO PUEDE (la IA casi nunca juega las de coste 3: así se mide su fuerza real y se garantizan jugadas)
 *   modo "pair": dos copias (id e id#2) de una carta que evoluciona, para medir lo que da evolucionarla
 * Uso: node --experimental-strip-types tests/_sim-balance.ts <modo> <muestras> <semilla> <trozo> <trozos> <salida.json>
 */

interface Sample {
  readonly winner: PlayerId | 'draw';
  readonly margin: number;
  readonly played: number;
  readonly drawn: boolean;
  readonly evolved: number;
  readonly destroyedRival: number;
  readonly destroyedOwn: number;
  readonly buffs: number;
  readonly debuffs: number;
  readonly turnPlayed: number;
}

function play(decks: Record<PlayerId, readonly Card[]>, seed: number, firstPlayer: PlayerId, featuredId: string | null, blind = false): Sample {
  let state: GameState = createMatch({ decks, rng: seededRng(seed + 700001), firstPlayer });
  const target = featuredId === null ? null : pokedexId({ id: featuredId });
  let drawn = false;
  let played = 0;
  let evolved = 0;
  let destroyedRival = 0;
  let destroyedOwn = 0;
  let buffs = 0;
  let debuffs = 0;
  let turnPlayed = -1;
  const isFeatured = (card: Pick<Card, 'id'>): boolean => target !== null && pokedexId(card) === target;
  if (state.hands.P1.some(isFeatured)) drawn = true;
  for (let step = 0; step < 300 && state.status === 'playing'; step++) {
    if (!drawn && state.hands.P1.some(isFeatured)) drawn = true;
    const mover = state.current;
    let move = chooseBestMove(state);
    if (blind && mover === 'P1' && target !== null) {
      let top: { move: (typeof move); score: number } | null = null;
      for (const candidate of getLegalMoves(state)) {
        const held = state.hands.P1.find((item) => item.id === candidate.cardId);
        if (held === undefined || !isFeatured(held)) continue;
        const evaluation = evaluateMove(state, candidate);
        if (evaluation !== null && (top === null || evaluation.score > top.score)) top = { move: candidate, score: evaluation.score };
      }
      if (top !== null) move = top.move;
    }
    if (move === null) {
      const result = pass(state);
      if (!result.ok) break;
      state = result.state;
      continue;
    }
    const card = state.hands[mover].find((item) => item.id === move.cardId);
    const mine = mover === 'P1' && card !== undefined && isFeatured(card);
    const turn = state.turn;
    const result = playCard(state, move.cardId, move.row, move.col, move.copy, move.into);
    if (!result.ok) break;
    if (mine) {
      played++;
      if (turnPlayed < 0) turnPlayed = turn;
      if (result.evolution !== undefined) evolved++;
      for (const change of result.powerChanges) {
        if (change.kind === 'destroy') (change.owner === 'P1' ? destroyedOwn++ : destroyedRival++);
        else if (change.kind === 'buff' && change.owner === 'P1') buffs++;
        else if (change.kind === 'debuff' && change.owner === 'AI') debuffs++;
      }
    }
    state = result.state;
  }
  const totals = scoreBoard(state.board).totals;
  return { winner: getWinner(state) ?? 'draw', margin: totals.P1 - totals.AI, played, drawn, evolved, destroyedRival, destroyedOwn, buffs, debuffs, turnPlayed };
}

const score = (winner: PlayerId | 'draw'): number => (winner === 'P1' ? 1 : winner === 'draw' ? 0.5 : 0);

/** Mazo de P1 con `featured` (y su pareja si `copies` es 2) en lugar de cartas del mismo coste; null si el mazo base ya la llevaba. */
function withCard(base: readonly Card[], featured: Card, copies: 1 | 2, rng: () => number): Card[] | null {
  if (base.some((card) => pokedexId(card) === pokedexId(featured))) return null;
  const slots = base.map((card, index) => ({ card, index })).filter((slot) => slot.card.cost === featured.cost);
  if (slots.length < copies) return null;
  const deck = [...base];
  for (let copy = 1; copy <= copies; copy++) {
    const pick = Math.min(slots.length - 1, Math.floor(rng() * slots.length));
    const [slot] = slots.splice(pick, 1);
    deck[slot.index] = copy === 1 ? featured : { ...featured, id: copyId(featured.id, 2) };
  }
  return deck;
}

interface CardRow {
  readonly id: string;
  readonly mode: 'single' | 'pair' | 'forced';
  games: number;
  gain: number;
  winVar: number;
  winBase: number;
  marginGain: number;
  gainPlayed: number;
  marginPlayed: number;
  drawnGames: number;
  playedGames: number;
  plays: number;
  evolved: number;
  destroyedRival: number;
  destroyedOwn: number;
  buffs: number;
  debuffs: number;
  turnPlayed: number;
}

function testCard(featured: Card, mode: 'single' | 'pair' | 'forced', samples: number, seedBase: number): CardRow {
  const row: CardRow = { id: featured.id, mode, games: 0, gain: 0, winVar: 0, winBase: 0, marginGain: 0, gainPlayed: 0, marginPlayed: 0, drawnGames: 0, playedGames: 0, plays: 0, evolved: 0, destroyedRival: 0, destroyedOwn: 0, buffs: 0, debuffs: 0, turnPlayed: 0 };
  const copies = mode === 'pair' ? 2 : 1;
  let turnSamples = 0;
  for (let attempt = 0, done = 0; done < samples && attempt < samples * 6; attempt++) {
    const seed = seedBase + Number(featured.id) * 100003 + attempt * 7919;
    const rng = seededRng(seed);
    const decks = { P1: buildPokemonDeck(catalog, rng), AI: buildPokemonDeck(catalog, rng) };
    const variant = withCard(decks.P1, featured, copies, rng);
    if (variant === null) continue;
    const first: PlayerId = attempt % 2 === 0 ? 'P1' : 'AI';
    const control = play(decks, seed, first, null);
    const trial = play({ P1: variant, AI: decks.AI }, seed, first, featured.id, mode === 'forced');
    row.games++;
    done++;
    row.winVar += score(trial.winner);
    row.winBase += score(control.winner);
    row.gain += score(trial.winner) - score(control.winner);
    row.marginGain += trial.margin - control.margin;
    if (trial.played > 0) {
      row.gainPlayed += score(trial.winner) - score(control.winner);
      row.marginPlayed += trial.margin - control.margin;
    }
    if (trial.drawn) row.drawnGames++;
    if (trial.played > 0) row.playedGames++;
    row.plays += trial.played;
    row.evolved += trial.evolved;
    row.destroyedRival += trial.destroyedRival;
    row.destroyedOwn += trial.destroyedOwn;
    row.buffs += trial.buffs;
    row.debuffs += trial.debuffs;
    if (trial.turnPlayed >= 0) {
      row.turnPlayed += trial.turnPlayed;
      turnSamples++;
    }
  }
  row.turnPlayed = turnSamples === 0 ? -1 : row.turnPlayed / turnSamples;
  return row;
}

const [, , modeArg, samplesArg, seedArg, chunkArg, chunksArg, outFile] = process.argv;
const mode = modeArg === 'pair' ? 'pair' : modeArg === 'forced' ? 'forced' : 'single';
const samples = Number(samplesArg ?? 20);
const seedBase = Number(seedArg ?? 1);
const chunk = Number(chunkArg ?? 0);
const chunks = Number(chunksArg ?? 1);
const cards = catalog.filter((card, index) => index % chunks === chunk && (mode !== 'pair' || (hasEvolution(Number(card.id)) && card.id !== '150')));
const rows: CardRow[] = [];
const started = Date.now();
for (const card of cards) {
  rows.push(testCard(card, mode, samples, seedBase));
  if (rows.length % 10 === 0) process.stderr.write(`[${mode} ${chunk}/${chunks}] ${rows.length}/${cards.length} cartas, ${((Date.now() - started) / 1000).toFixed(0)} s\n`);
}
writeFileSync(outFile ?? `sim-balance-${mode}-${chunk}.json`, JSON.stringify(rows));
process.stderr.write(`[${mode} ${chunk}/${chunks}] listo: ${rows.length} cartas en ${((Date.now() - started) / 1000).toFixed(0)} s\n`);
