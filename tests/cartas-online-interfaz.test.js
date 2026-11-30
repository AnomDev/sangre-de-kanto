import { test } from 'node:test';
import assert from 'node:assert/strict';

const ui = await import(new URL('../src/online/onlineUi.ts', import.meta.url));
const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const { changedCells, eventFromLast, playedCell } = ui;
const { createMatch, getLegalMoves, playCard } = engine;
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));

test('changedCells: sin tablero anterior no resalta nada y tras una jugada marca la carta y lo que cambió', () => {
  const game = createMatch({ rng: seededRng(7) });
  assert.equal(changedCells(null, game.board).size, 0);
  assert.equal(changedCells(game.board, game.board).size, 0);
  const move = getLegalMoves(game)[0];
  const next = playCard(game, move.cardId, move.row, move.col);
  const changed = changedCells(game.board, next.state.board);
  assert.ok(changed.has(`${move.row},${move.col}`), 'la casilla de la carta');
  for (const change of next.changes) assert.ok(changed.has(`${change.row},${change.col}`), 'las casillas de influencia');
  assert.equal(changed.size, 1 + next.changes.length);
});

test('eventFromLast: el anfitrión ve sus jugadas como P1 y las del rival como AI, con las mismas columnas', () => {
  const play = { seat: 'P1', kind: 'play', cardName: 'Pikachu', row: 1, col: 2, effects: [{ kind: 'debuff', row: 1, col: 3, delta: -2, name: 'Rattata' }] };
  const mine = eventFromLast(play, 'P1');
  assert.deepEqual(mine, { player: 'P1', kind: 'play', cardName: 'Pikachu', row: 1, col: 2, powerChanges: [{ kind: 'debuff', card: { name: 'Rattata' }, row: 1, col: 3, delta: -2 }] });
  assert.equal(eventFromLast(play, 'P2').player, 'AI');
  assert.equal(eventFromLast(play, 'P2').powerChanges[0].col, 1, 'el invitado ve la columna espejada para colocar el número flotante');
});

test('eventFromLast: el invitado ve las columnas espejadas y el pase no lleva carta', () => {
  const play = { seat: 'P1', kind: 'play', cardName: 'Pikachu', row: 1, col: 1, effects: [] };
  assert.equal(eventFromLast(play, 'P2').col, 3);
  assert.equal(eventFromLast({ seat: 'P2', kind: 'play', cardName: 'x', row: 0, col: 4, effects: [] }, 'P2').col, 0);
  assert.deepEqual(eventFromLast({ seat: 'P2', kind: 'pass', effects: [] }, 'P2'), { player: 'P1', kind: 'pass' });
  assert.deepEqual(eventFromLast({ seat: 'P2', kind: 'pass', effects: [] }, 'P1'), { player: 'AI', kind: 'pass' });
  assert.equal(eventFromLast(null, 'P1'), null);
});

test('playedCell: la casilla de la jugada en la vista de cada jugador y nada en un pase', () => {
  const play = { seat: 'P2', kind: 'play', cardName: 'x', row: 2, col: 1, effects: [] };
  assert.equal(playedCell(play, 'P1'), '2,1');
  assert.equal(playedCell(play, 'P2'), '2,3');
  assert.equal(playedCell({ seat: 'P1', kind: 'pass', effects: [] }, 'P1'), null);
  assert.equal(playedCell(null, 'P1'), null);
});
