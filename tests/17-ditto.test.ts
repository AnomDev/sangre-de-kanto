import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_PASS_THRESHOLD, chooseBestMove } from '../src/game/ai.ts';
import { seededRng } from '../src/game/deck.ts';
import { canTransform, createGame, createMatch, getCopyTargets, getLegalMoves, getPlacementError, playCard } from '../src/game/gameEngine.ts';
import { buildPokemonDeck, describeAbility, pokedexId } from '../src/game/pokemonCards.ts';
import { tradeValue } from '../src/game/trade.ts';
import { needsCopyChoice } from '../src/hooks/useCopyPicker.ts';
import type { Card, Cell, GameState } from '../src/game/types.ts';
import { catalog } from './_util.ts';

const ditto = catalog.find((card) => card.id === '132') as Card;
const plain = (id: string, power: number): Card => ({ id, name: id, cost: 1, power, influencePattern: [[0, 1]] });
const held = (owner: 'P1' | 'AI', card: Card): Cell => ({ owner, pawns: 0, card });

/** Ditto en la mano de P1 con 2 peones en (1,0); `cells` coloca cartas en el resto del tablero. */
function scenario(cells: readonly [number, number, Cell][]): GameState {
  const state = createGame({ hands: { P1: [ditto], AI: [] }, firstPlayer: 'P1' });
  const board = state.board.map((row) => row.slice());
  board[1][0] = { owner: 'P1', pawns: 2, card: null };
  for (const [row, col, cell] of cells) board[row][col] = cell;
  return { ...state, board };
}

test('DITTO: cuesta 2 peones y conserva su habilidad de copiar', () => {
  assert.equal(ditto.cost, 2);
  assert.equal(ditto.ability?.type, 'TRANSFORM');
  assert.ok(canTransform(ditto));
  assert.equal(catalog.filter((card) => card.cost === 2).length, 175);
  assert.equal(catalog.filter((card) => card.cost === 1).length, 185);
  const withOnePawn = scenario([]);
  withOnePawn.board[1][0] = { owner: 'P1', pawns: 1, card: null };
  assert.equal(getPlacementError(withOnePawn, ditto.id, 1, 0), 'NOT_ENOUGH_PAWNS', 'con 1 peón ya no se puede jugar');
});

test('DITTO: solo puede copiar una carta de la fila en la que se coloca (propia o rival)', () => {
  const state = scenario([[1, 3, held('AI', plain('rival-fila', 5))], [1, 4, held('P1', plain('propia-fila', 3))], [0, 2, held('AI', plain('arriba', 7))], [2, 2, held('P1', plain('abajo', 6))]]);
  assert.deepEqual(getCopyTargets(state.board, 1).map((target) => `${target.row},${target.col}`), ['1,3', '1,4']);
  assert.deepEqual(getCopyTargets(state.board, 0).map((target) => `${target.row},${target.col}`), ['0,2']);
  assert.deepEqual(getCopyTargets(state.board, 7), [], 'una fila que no existe no da objetivos');
  assert.equal(getPlacementError(state, ditto.id, 1, 0, { row: 1, col: 3 }), null);
  assert.equal(getPlacementError(state, ditto.id, 1, 0, { row: 1, col: 4 }), null);
  assert.equal(getPlacementError(state, ditto.id, 1, 0, { row: 0, col: 2 }), 'INVALID_COPY', 'carta de la fila de arriba');
  assert.equal(getPlacementError(state, ditto.id, 1, 0, { row: 2, col: 2 }), 'INVALID_COPY', 'carta de la fila de abajo');
  assert.equal(getPlacementError(state, ditto.id, 1, 0, { row: 1, col: 1 }), 'INVALID_COPY', 'casilla sin carta');
  const rejected = playCard(state, ditto.id, 1, 0, { row: 0, col: 2 });
  assert.ok(!rejected.ok && rejected.error === 'INVALID_COPY');
  const accepted = playCard(state, ditto.id, 1, 0, { row: 1, col: 3 });
  assert.ok(accepted.ok);
  assert.equal(accepted.state.board[1][0].card?.copyOf, 'rival-fila');
  assert.equal(accepted.state.board[1][0].card?.cost, 2, 'la copia conserva el coste de Ditto');
  assert.equal(accepted.state.board[1][0].card?.power, 4, 'copia con 1 menos de poder');
});

test('DITTO: la lista de jugadas legales solo trae copias de su fila y siempre queda la jugada sin copiar', () => {
  const state = scenario([[1, 3, held('AI', plain('rival-fila', 5))], [0, 2, held('AI', plain('arriba', 7))], [2, 2, held('P1', plain('abajo', 6))]]);
  const moves = getLegalMoves(state).filter((move) => move.cardId === ditto.id);
  assert.ok(moves.length > 0);
  for (const move of moves) {
    if (move.copy !== undefined) assert.equal(move.copy.row, move.row, `copia fuera de fila: ${JSON.stringify(move)}`);
    assert.equal(getPlacementError(state, ditto.id, move.row, move.col, move.copy), null);
  }
  assert.ok(moves.some((move) => move.row === 1 && move.col === 0 && move.copy === undefined), 'se puede jugar como Ditto sin copiar');
  assert.ok(moves.some((move) => move.row === 1 && move.col === 0 && move.copy?.row === 1 && move.copy.col === 3));
  assert.ok(!moves.some((move) => move.row === 1 && move.copy?.row !== 1 && move.copy !== undefined));
});

test('DITTO: sin cartas en su fila no hay nada que elegir y se juega como Ditto aunque haya cartas en otras filas', () => {
  const lonely = scenario([[0, 2, held('AI', plain('arriba', 7))], [2, 2, held('P1', plain('abajo', 6))]]);
  assert.equal(needsCopyChoice(lonely, ditto.id, 1, 0), false);
  const played = playCard(lonely, ditto.id, 1, 0);
  assert.ok(played.ok);
  assert.equal(played.state.board[1][0].card?.name, 'Ditto');
  const sameRow = scenario([[1, 3, held('AI', plain('rival-fila', 5))]]);
  assert.equal(needsCopyChoice(sameRow, ditto.id, 1, 0), true);
});

test('DITTO: el texto de la habilidad habla de su fila y no deja huecos sin rellenar', () => {
  const text = describeAbility(ditto.ability!);
  assert.ok(/misma fila/.test(text) && !/\{\w+\}/.test(text), text);
});

test('DITTO: en la tienda vale lo que una carta de coste 2 normal', () => {
  assert.equal(tradeValue(ditto), 10);
});

test('DITTO: la IA y las partidas completas con Ditto en el mazo solo juegan copias legales (200 partidas)', () => {
  let copies = 0;
  let plainPlays = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const rng = seededRng(seed);
    const pool = catalog.filter((card) => card.id !== '132');
    const deck = buildPokemonDeck(pool, rng);
    const slot = deck.findIndex((card) => card.cost === 2);
    deck[slot] = ditto;
    let state = createMatch({ decks: { P1: deck, AI: buildPokemonDeck(pool, rng) }, rng, firstPlayer: seed % 2 === 0 ? 'P1' : 'AI', handSize: 7 });
    for (let step = 0; step < 200 && state.status === 'playing'; step++) {
      const move = chooseBestMove(state, seed % 3 === 0 ? -Infinity : AI_PASS_THRESHOLD);
      const moves = getLegalMoves(state);
      const pick = move ?? (moves.length === 0 ? null : moves[Math.floor(rng() * moves.length)]);
      const result = pick === null ? null : playCard(state, pick.cardId, pick.row, pick.col, pick.copy, pick.into);
      if (pick !== null && pokedexId({ id: pick.cardId }) === 132) {
        if (pick.copy !== undefined) {
          assert.equal(pick.copy.row, pick.row, `seed ${seed}: copia fuera de su fila`);
          copies++;
        } else plainPlays++;
      }
      if (result === null) {
        state = { ...state, status: 'finished' };
        break;
      }
      assert.ok(result.ok, `seed ${seed}: jugada ilegal ${JSON.stringify(pick)}`);
      state = result.state;
    }
  }
  assert.ok(copies > 0, 'Ditto nunca copió a nadie en 200 partidas');
  assert.ok(plainPlays >= 0);
});
