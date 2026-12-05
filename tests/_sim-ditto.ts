import { writeFileSync } from 'node:fs';
import { AI_PASS_THRESHOLD, evaluateMoves } from '../src/game/ai.ts';
import { seededRng } from '../src/game/deck.ts';
import { createMatch, getWinner, pass, playCard, scoreBoard } from '../src/game/gameEngine.ts';
import { buildPokemonDeck, pokedexId } from '../src/game/pokemonCards.ts';
import type { Card, GameState, Move, PlayerId } from '../src/game/types.ts';
import { catalog } from './_util.ts';

/**
 * Simulador de variantes de Ditto. Compara, con las reglas y la IA reales, el mazo base de P1 contra el mismo mazo con Ditto en lugar de otra carta del
 * mismo coste, en partidas pareadas (misma semilla, mismo rival y mismo primer jugador).
 *   base : coste 1, copia cualquier carta del tablero (como está hoy)
 *   A    : coste 3, copia cualquier carta del tablero
 *   B    : coste 1, solo copia cartas de coste 1
 *   C    : coste 2, solo copia cartas de su misma fila
 *   real : el Ditto tal y como está ahora en el juego (coste y restricción de fila las aplica el motor)
 * `forced`: P1 juega Ditto en cuanto puede (mide su fuerza intrínseca). Las restricciones se aplican a los dos bandos.
 * Uso: node --experimental-strip-types tests/_sim-ditto.ts <variante> <forced|normal> <pares> <semilla> <salida.json>
 */

type Variant = 'base' | 'A' | 'B' | 'C' | 'real';
const VARIANT_COST: Record<Variant, number> = { base: 1, A: 3, B: 1, C: 2, real: 2 };
const ditto: Card = catalog.find((card) => card.id === '132') as Card;

function allowed(variant: Variant, state: GameState, move: Move): boolean {
  if (move.copy === undefined) return true;
  const target = state.board[move.copy.row][move.copy.col].card;
  if (target === null) return false;
  if (variant === 'B') return target.cost === 1 || (target.copyOf !== undefined && target.cost === 1);
  if (variant === 'C') return move.copy.row === move.row;
  return true;
}

interface Sample {
  readonly winner: PlayerId | 'draw';
  readonly margin: number;
  readonly dittoPlays: number;
  readonly copiedOwn: number;
  readonly copiedRival: number;
  readonly copiedPower: number;
  readonly turn: number;
  readonly drawn: boolean;
}

function play(variant: Variant, decks: Record<PlayerId, readonly Card[]>, seed: number, first: PlayerId, blind: boolean, dittoOn: boolean): Sample {
  let state: GameState = createMatch({ decks, rng: seededRng(seed + 700001), firstPlayer: first });
  let dittoPlays = 0;
  let copiedOwn = 0;
  let copiedRival = 0;
  let copiedPower = 0;
  let turn = -1;
  let drawn = false;
  const isDitto = (card: Pick<Card, 'id'>): boolean => pokedexId(card) === 132;
  for (let step = 0; step < 300 && state.status === 'playing'; step++) {
    if (dittoOn && !drawn && state.hands.P1.some(isDitto)) drawn = true;
    const mover = state.current;
    const evaluations = evaluateMoves(state).filter((evaluation) => allowed(variant, state, evaluation.move));
    let chosen: Move | null = evaluations[0] !== undefined && evaluations[0].score >= AI_PASS_THRESHOLD ? evaluations[0].move : null;
    if (blind && dittoOn && mover === 'P1') {
      const forced = evaluations.find((evaluation) => state.hands.P1.some((card) => card.id === evaluation.move.cardId && isDitto(card)));
      if (forced !== undefined) chosen = forced.move;
    }
    if (chosen === null) {
      const result = pass(state);
      if (!result.ok) break;
      state = result.state;
      continue;
    }
    const held = state.hands[mover].find((card) => card.id === chosen!.cardId);
    const mine = dittoOn && mover === 'P1' && held !== undefined && isDitto(held) && chosen.copy !== undefined;
    const targetCell = chosen.copy === undefined ? null : state.board[chosen.copy.row][chosen.copy.col];
    const at = state.turn;
    const result = playCard(state, chosen.cardId, chosen.row, chosen.col, chosen.copy, chosen.into);
    if (!result.ok) break;
    if (mine && targetCell !== null && targetCell.card !== null) {
      dittoPlays++;
      if (turn < 0) turn = at;
      if (targetCell.owner === 'P1') copiedOwn++;
      else copiedRival++;
      copiedPower += targetCell.card.power;
    }
    state = result.state;
  }
  const totals = scoreBoard(state.board).totals;
  return { winner: getWinner(state) ?? 'draw', margin: totals.P1 - totals.AI, dittoPlays, copiedOwn, copiedRival, copiedPower, turn, drawn };
}

const score = (winner: PlayerId | 'draw'): number => (winner === 'P1' ? 1 : winner === 'draw' ? 0.5 : 0);

const [, , variantArg, modeArg, pairsArg, seedArg, outFile] = process.argv;
const variant = (variantArg ?? 'base') as Variant;
const blind = modeArg === 'forced';
const pairs = Number(pairsArg ?? 1000);
const seedBase = Number(seedArg ?? 1);
const variantCard: Card = { ...ditto, cost: VARIANT_COST[variant] };
const pool = catalog.filter((card) => card.id !== '132');

let games = 0;
let gain = 0;
let marginGain = 0;
let drawn = 0;
let played = 0;
let plays = 0;
let own = 0;
let rival = 0;
let power = 0;
let turnSum = 0;
let turnCount = 0;
let winTrial = 0;
let winControl = 0;
for (let attempt = 0; games < pairs && attempt < pairs * 4; attempt++) {
  const seed = seedBase + attempt * 7919;
  const rng = seededRng(seed);
  const decks = { P1: buildPokemonDeck(pool, rng), AI: buildPokemonDeck(pool, rng) };
  const slots = decks.P1.map((card, index) => ({ card, index })).filter((slot) => slot.card.cost === variantCard.cost);
  const slot = slots[Math.min(slots.length - 1, Math.floor(rng() * slots.length))];
  const withDitto = [...decks.P1];
  withDitto[slot.index] = variantCard;
  const first: PlayerId = attempt % 2 === 0 ? 'P1' : 'AI';
  const control = play(variant, decks, seed, first, false, false);
  const trial = play(variant, { P1: withDitto, AI: decks.AI }, seed, first, blind, true);
  games++;
  gain += score(trial.winner) - score(control.winner);
  winTrial += score(trial.winner);
  winControl += score(control.winner);
  marginGain += trial.margin - control.margin;
  if (trial.drawn) drawn++;
  if (trial.dittoPlays > 0) played++;
  plays += trial.dittoPlays;
  own += trial.copiedOwn;
  rival += trial.copiedRival;
  power += trial.copiedPower;
  if (trial.turn >= 0) {
    turnSum += trial.turn;
    turnCount++;
  }
}
writeFileSync(outFile ?? `sim-ditto-${variant}-${modeArg}.json`, JSON.stringify({ variant, mode: modeArg, games, gain, marginGain, drawn, played, plays, own, rival, power, turn: turnCount === 0 ? -1 : turnSum / turnCount, winTrial, winControl }));
