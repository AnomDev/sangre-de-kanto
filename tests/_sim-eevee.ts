import { writeFileSync } from 'node:fs';
import { AI_PASS_THRESHOLD, evaluateMoves } from '../src/game/ai.ts';
import { seededRng } from '../src/game/deck.ts';
import { copyId } from '../src/game/deckbuilder.ts';
import { evolutionOptions, setEvolutionCatalog } from '../src/game/evolution.ts';
import { createMatch, getWinner, pass, playCard, scoreBoard } from '../src/game/gameEngine.ts';
import { buildPokemonDeck, pokedexId } from '../src/game/pokemonCards.ts';
import type { Card, GameState, Move, PlayerId } from '../src/game/types.ts';
import { catalog } from './_util.ts';

/**
 * Simulador de variantes de la regla de Eevee. Compara, con las reglas y la IA reales, el mazo base de P1 contra el mismo mazo con una PAREJA de Eevee (id e id#2)
 * en lugar de dos cartas de su coste, en partidas pareadas (misma semilla, mismo rival y mismo primer jugador). Las reglas se aplican a los dos bandos.
 *   base     : el juego tal y como está (desde la 1.0 el motor ya exige que el tipo de la forma esté en su fila: es la variante «rowAny»). Las demás variantes
 *              se añaden ENCIMA de eso con un filtro; sirvieron para elegir la regla cuando el motor aún no la tenía (con el motor antiguo, base daba +17,5)
 *   rowOwn   : Eevee solo evoluciona si en su fila ya hay una carta TUYA del tipo de la forma elegida
 *   rowAny   : ... una carta de ese tipo en su fila, tuya o rival
 *   boardOwn : ... una carta TUYA de ese tipo en cualquier parte del tablero
 *   boardAny : ... una carta de ese tipo en cualquier parte del tablero, tuya o rival
 *   nerf1    : las evoluciones de Eevee no ganan el +1 de poder que da evolucionar (se resta 1 a sus formas)
 *   cost2    : Eevee cuesta 2 (la pareja ocupa dos huecos de coste 2)
 * Uso: node --experimental-strip-types tests/_sim-eevee.ts <variante> <pares> <semilla> <salida.json>
 */

type Variant = 'base' | 'rowOwn' | 'rowAny' | 'boardOwn' | 'boardAny' | 'nerf1' | 'cost2';
const EEVEE = '133';
/** Con CARD=<número de Pokédex> se mide la pareja de otra carta con las reglas actuales (sirve de referencia para comparar con Eevee). */
const FEATURED_ID = process.env.CARD ?? EEVEE;
const eevee: Card = catalog.find((card) => card.id === FEATURED_ID) as Card;
const FORMS = new Set(evolutionOptions(catalog.find((card) => card.id === EEVEE) as Card).map((form) => form.id));

function allowed(variant: Variant, state: GameState, move: Move): boolean {
  if (variant === 'base' || variant === 'nerf1' || variant === 'cost2') return true;
  const mover = state.current;
  if (state.board[move.row][move.col].card === null) return true;
  const held = state.hands[mover].find((card) => card.id === move.cardId);
  if (held === undefined || pokedexId(held) !== 133) return true;
  const options = evolutionOptions(held);
  const form = options.find((option) => option.id === move.into) ?? options[0];
  if (form === undefined) return true;
  const rows = variant === 'rowOwn' || variant === 'rowAny' ? [state.board[move.row]] : state.board;
  const ownOnly = variant === 'rowOwn' || variant === 'boardOwn';
  return rows.some((cells) => cells.some((cell, col) => (cells !== state.board[move.row] || col !== move.col) && cell.card !== null && cell.card.primaryType === form.primaryType && (!ownOnly || cell.owner === mover)));
}

interface Sample {
  readonly winner: PlayerId | 'draw';
  readonly margin: number;
  readonly evolved: number;
  readonly intoForms: readonly string[];
  readonly eeveePlays: number;
}

function play(variant: Variant, decks: Record<PlayerId, readonly Card[]>, seed: number, first: PlayerId): Sample {
  let state: GameState = createMatch({ decks, rng: seededRng(seed + 700001), firstPlayer: first });
  let evolved = 0;
  let eeveePlays = 0;
  const intoForms: string[] = [];
  for (let step = 0; step < 300 && state.status === 'playing'; step++) {
    const mover = state.current;
    const evaluations = evaluateMoves(state).filter((evaluation) => allowed(variant, state, evaluation.move));
    const chosen: Move | null = evaluations[0] !== undefined && evaluations[0].score >= AI_PASS_THRESHOLD ? evaluations[0].move : null;
    if (chosen === null) {
      const result = pass(state);
      if (!result.ok) break;
      state = result.state;
      continue;
    }
    const held = state.hands[mover].find((card) => card.id === chosen.cardId);
    const mine = mover === 'P1' && held !== undefined && pokedexId(held) === Number(FEATURED_ID);
    const result = playCard(state, chosen.cardId, chosen.row, chosen.col, chosen.copy, chosen.into);
    if (!result.ok) break;
    if (mine) {
      eeveePlays++;
      if (result.evolution !== undefined) {
        evolved++;
        intoForms.push(result.evolution.to.name);
      }
    }
    state = result.state;
  }
  const totals = scoreBoard(state.board).totals;
  return { winner: getWinner(state) ?? 'draw', margin: totals.P1 - totals.AI, evolved, intoForms, eeveePlays };
}

const score = (winner: PlayerId | 'draw'): number => (winner === 'P1' ? 1 : winner === 'draw' ? 0.5 : 0);

const [, , variantArg, pairsArg, seedArg, outFile] = process.argv;
const variant = (variantArg ?? 'base') as Variant;
const pairs = Number(pairsArg ?? 2000);
const seedBase = Number(seedArg ?? 1);
const featured: Card = variant === 'cost2' ? { ...eevee, cost: 2 } : eevee;
if (variant === 'nerf1' && FEATURED_ID === EEVEE) setEvolutionCatalog(catalog.map((card) => (FORMS.has(card.id) ? { ...card, power: card.power - 1 } : card)));
const pool = catalog.filter((card) => card.id !== FEATURED_ID);

let games = 0;
let gain = 0;
let marginGain = 0;
let evolutions = 0;
let evolvedGames = 0;
let plays = 0;
const forms: Record<string, number> = {};
for (let attempt = 0; games < pairs && attempt < pairs * 4; attempt++) {
  const seed = seedBase + attempt * 7919;
  const rng = seededRng(seed);
  const decks = { P1: buildPokemonDeck(pool, rng), AI: buildPokemonDeck(pool, rng) };
  const slots = decks.P1.map((card, index) => ({ card, index })).filter((slot) => slot.card.cost === featured.cost);
  if (slots.length < 2) continue;
  const withPair = [...decks.P1];
  for (let copy = 1; copy <= 2; copy++) {
    const [slot] = slots.splice(Math.min(slots.length - 1, Math.floor(rng() * slots.length)), 1);
    withPair[slot.index] = copy === 1 ? featured : { ...featured, id: copyId(featured.id, 2) };
  }
  const first: PlayerId = attempt % 2 === 0 ? 'P1' : 'AI';
  const control = play(variant, decks, seed, first);
  const trial = play(variant, { P1: withPair, AI: decks.AI }, seed, first);
  games++;
  gain += score(trial.winner) - score(control.winner);
  marginGain += trial.margin - control.margin;
  evolutions += trial.evolved;
  if (trial.evolved > 0) evolvedGames++;
  plays += trial.eeveePlays;
  for (const name of trial.intoForms) forms[name] = (forms[name] ?? 0) + 1;
}
writeFileSync(outFile ?? `sim-eevee-${variant}.json`, JSON.stringify({ variant, games, gain, marginGain, evolutions, evolvedGames, plays, forms }));
