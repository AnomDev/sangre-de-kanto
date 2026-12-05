import { chooseBestMove } from '../src/game/ai.ts';
import { seededRng } from '../src/game/deck.ts';
import { createMatch, getWinner, pass, playCard, scoreBoard } from '../src/game/gameEngine.ts';
import { buildPokemonDeck } from '../src/game/pokemonCards.ts';
import { STARTER_COLLECTION, aiPool } from '../src/game/drops.ts';
import { DECK_COMPOSITION } from '../src/game/pokemonCards.ts';
import { WALLET_CONFIG, rollPayout } from '../src/game/wallet.ts';
import type { GameState } from '../src/game/types.ts';
import { catalog } from './_util.ts';

const rng = seededRng(2024);
const own = catalog.filter((card) => (STARTER_COLLECTION[card.id] ?? 0) > 0);
const totals = { win: [0, 0, 0, 0], loss: [0, 0, 0, 0], draw: [0, 0, 0, 0] } as Record<string, number[]>;
const GAMES = 600;
for (let index = 0; index < GAMES; index++) {
  let state: GameState = createMatch({ decks: { P1: buildPokemonDeck(own, rng), AI: buildPokemonDeck(aiPool(catalog, 30, DECK_COMPOSITION), rng) } });
  let guard = 0;
  while (state.status !== 'finished' && guard++ < 200) {
    const move = state.current === 'AI' || rng() < 0.5 ? chooseBestMove(state) : null;
    if (move === null) {
      const r = pass(state);
      if (!r.ok) break;
      state = r.state;
    } else {
      const r = playCard(state, move.cardId, move.row, move.col, move.copy, move.into);
      if (!r.ok) { const p = pass(state); if (!p.ok) break; state = p.state; } else state = r.state;
    }
  }
  const winner = getWinner(state);
  const score = scoreBoard(state.board);
  const outcome = winner === 'P1' ? 'win' : winner === 'draw' ? 'draw' : 'loss';
  const paid = rollPayout({ outcome, turns: state.turn, mine: score.totals.P1, rival: score.totals.AI }, rng);
  const row = totals[outcome];
  row[0]++; row[1] += state.turn; row[2] += Math.abs(score.totals.P1 - score.totals.AI); row[3] += paid;
}
for (const [outcome, [n, turns, margin, paid]] of Object.entries(totals)) console.log(outcome, 'partidas', n, 'movs', (turns / Math.max(1, n)).toFixed(1), 'margen', (margin / Math.max(1, n)).toFixed(1), 'euros/partida', (paid / Math.max(1, n)).toFixed(2));
console.log('config', JSON.stringify(WALLET_CONFIG.chance));
