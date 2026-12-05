import { writeFileSync } from 'node:fs';
import { AI_PASS_THRESHOLD, chooseBestMove, evaluateMove } from '../src/game/ai.ts';
import { seededRng } from '../src/game/deck.ts';
import { getLegalMoves, createMatch, getWinner, pass, playCard, scoreBoard } from '../src/game/gameEngine.ts';
import { buildPokemonDeck, pokedexId } from '../src/game/pokemonCards.ts';
import type { Ability, Card, GameState, PlayerId } from '../src/game/types.ts';
import { catalog } from './_util.ts';

/**
 * Smeargle (235) con distintas habilidades y poderes, frente a una carta media del mismo coste, en partidas pareadas con la IA real.
 * Uso: node --experimental-strip-types tests/_sim-smeargle.ts <etiqueta> <poder> <tipo|none> <valor> <pares> <semilla> <forced|normal> <salida.json>
 */
const [, , label, powerArg, typeArg, valueArg, pairsArg, seedArg, modeArg, outFile] = process.argv;
const base = catalog.find((card) => card.id === '235') as Card;
const ability: Ability | undefined = typeArg === 'none' ? undefined : ({ type: typeArg, value: Number(valueArg) } as Ability);
const variant: Card = { ...base, power: Number(powerArg), ...(ability === undefined ? { ability: undefined } : { ability }) };
if (ability === undefined) delete (variant as { ability?: Ability }).ability;
const blind = modeArg === 'forced';
const pool = catalog.filter((card) => card.id !== '235');
const score = (winner: PlayerId | 'draw'): number => (winner === 'P1' ? 1 : winner === 'draw' ? 0.5 : 0);

function play(decks: Record<PlayerId, readonly Card[]>, seed: number, first: PlayerId, featured: boolean): { winner: PlayerId | 'draw'; margin: number; played: number; drawn: boolean } {
  let state: GameState = createMatch({ decks, rng: seededRng(seed + 700001), firstPlayer: first });
  let played = 0;
  let drawn = false;
  const isIt = (card: Pick<Card, 'id'>): boolean => pokedexId(card) === 235;
  for (let step = 0; step < 300 && state.status === 'playing'; step++) {
    if (featured && !drawn && state.hands.P1.some(isIt)) drawn = true;
    let move = chooseBestMove(state, AI_PASS_THRESHOLD);
    if (blind && featured && state.current === 'P1') {
      let top: { move: NonNullable<typeof move>; score: number } | null = null;
      for (const candidate of getLegalMoves(state)) {
        const held = state.hands.P1.find((item) => item.id === candidate.cardId);
        if (held === undefined || !isIt(held)) continue;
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
    const mine = featured && state.current === 'P1' && isIt(state.hands.P1.find((item) => item.id === move!.cardId) ?? { id: '' });
    const result = playCard(state, move.cardId, move.row, move.col, move.copy, move.into);
    if (!result.ok) break;
    if (mine) played++;
    state = result.state;
  }
  const totals = scoreBoard(state.board).totals;
  return { winner: getWinner(state) ?? 'draw', margin: totals.P1 - totals.AI, played, drawn };
}

let games = 0, gain = 0, marginGain = 0, drawn = 0, played = 0;
for (let attempt = 0; games < Number(pairsArg) && attempt < Number(pairsArg) * 4; attempt++) {
  const seed = Number(seedArg) + attempt * 7919;
  const rng = seededRng(seed);
  const decks = { P1: buildPokemonDeck(pool, rng), AI: buildPokemonDeck(pool, rng) };
  const slots = decks.P1.map((card, index) => ({ card, index })).filter((slot) => slot.card.cost === variant.cost);
  const slot = slots[Math.min(slots.length - 1, Math.floor(rng() * slots.length))];
  const withIt = [...decks.P1];
  withIt[slot.index] = variant;
  const first: PlayerId = attempt % 2 === 0 ? 'P1' : 'AI';
  const control = play(decks, seed, first, false);
  const trial = play({ P1: withIt, AI: decks.AI }, seed, first, true);
  games++;
  gain += score(trial.winner) - score(control.winner);
  marginGain += trial.margin - control.margin;
  if (trial.drawn) drawn++;
  if (trial.played > 0) played++;
}
writeFileSync(outFile, JSON.stringify({ label, games, gain, marginGain, drawn, played }));
