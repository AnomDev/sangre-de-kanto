import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGame, effectivePower, playCard } from '../src/game/gameEngine.ts';
import { describeAbility } from '../src/game/pokemonCards.ts';
import type { Card, Cell } from '../src/game/types.ts';
import { catalog } from './_util.ts';

const smeargle = catalog.find((card) => card.id === '235') as Card;
const mine = (id: string, power: number): Cell => ({ owner: 'P1', pawns: 0, card: { id, name: id, cost: 1, power, influencePattern: [[0, 1]] } });

test('SMEARGLE: sigue siendo coste 1 y poder 1, y ahora lleva un Himno (+1 a todas tus demás cartas) que compensa jugarla', () => {
  assert.equal(smeargle.cost, 1);
  assert.equal(smeargle.power, 1);
  assert.deepEqual(smeargle.ability, { type: 'GLOBAL_BUFF', value: 1 });
  const text = describeAbility(smeargle.ability as NonNullable<Card['ability']>);
  assert.ok(text.length > 20 && !/\{\w+\}/.test(text), text);
});

test('SMEARGLE: al jugarla mejora en 1 a todas tus demás cartas, estén donde estén, y no a las del rival ni a sí misma', () => {
  const state = createGame({ hands: { P1: [smeargle], AI: [] }, firstPlayer: 'P1' });
  const board = state.board.map((row) => row.slice());
  board[1][0] = { owner: 'P1', pawns: 1, card: null };
  board[0][2] = mine('a', 3);
  board[2][3] = mine('b', 4);
  board[1][3] = { ...mine('rival', 5), owner: 'AI' };
  const result = playCard({ ...state, board }, smeargle.id, 1, 0);
  assert.ok(result.ok);
  assert.equal(effectivePower(result.state.board, 0, 2), 4, 'una carta tuya de otra fila gana 1');
  assert.equal(effectivePower(result.state.board, 2, 3), 5);
  assert.equal(effectivePower(result.state.board, 1, 3), 5, 'la del rival no cambia');
  assert.equal(effectivePower(result.state.board, 1, 0), 1, 'ella misma no se mejora');
});
