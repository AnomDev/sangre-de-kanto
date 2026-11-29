import { test } from 'node:test';
import assert from 'node:assert/strict';

const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const ai = await import(new URL('../src/game/ai.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));
const { CARD_LIBRARY } = await import(new URL('../src/game/cards.ts', import.meta.url));
const { createGame, createMatch, getLegalMoves, playCard } = engine;
const { evaluateMove, evaluateMoves, chooseBestMove, AI_WEIGHTS, AI_PASS_THRESHOLD } = ai;

const card = (id, cost, power, influencePattern, ability) => ({ id, name: id, cost, power, influencePattern, ...(ability ? { ability } : {}) });
const placed = (owner, c) => ({ owner, pawns: 0, card: c });
const pawns = (owner, count) => ({ owner, pawns: count, card: null });
const ally = (power) => card('aliada' + power, 1, power, [[0, 1]]);

/** La IA juega con `hand`; el tablero parte de la configuración inicial con `cells` aplicadas. */
function aiTurn(hand, cells = []) {
  const state = createGame({ hands: { P1: [], AI: hand }, firstPlayer: 'AI' });
  const board = state.board.map(row => row.slice());
  for (const [row, col, cell] of cells) board[row][col] = cell;
  return { ...state, board };
}
const score = (state, cardId, row = 0, col = 4) => evaluateMove(state, { cardId, row, col });

test('los pesos son los pedidos: +10 conquista, +20 robo, +5 peón, +3 poder neto, +15 por voltear una fila', () => {
  assert.deepEqual({ ...AI_WEIGHTS }, { conquer: 10, steal: 20, pawn: 5, power: 3, rowFlipBonus: 15 });
});

test('+10 por cada casilla neutral conquistada (más +3 por punto de poder y +15 por pasar a ganar la fila)', () => {
  const a2 = card('a2', 1, 2, [[0, 1]]);
  const result = score(aiTurn([a2]), 'a2');
  assert.deepEqual(result.breakdown, { conquered: 1, stolen: 0, pawnLevels: 0, netPower: 2, flippedRows: 1 });
  assert.equal(result.score, 10 + 2 * 3 + 15);
  const two = card('dos', 1, 2, [[0, 1], [0, 2]]);
  assert.equal(score(aiTurn([two]), 'dos').breakdown.conquered, 2);
  assert.equal(score(aiTurn([two]), 'dos').score, 20 + 6 + 15);
});

test('+20 por cada casilla robada al jugador, el doble que una neutral', () => {
  const a2 = card('a2', 1, 2, [[0, 1]]);
  const result = score(aiTurn([a2], [[0, 3, pawns('P1', 1)]]), 'a2');
  assert.deepEqual(result.breakdown, { conquered: 0, stolen: 1, pawnLevels: 0, netPower: 2, flippedRows: 1 });
  assert.equal(result.score, 20 + 6 + 15);
});

test('+5 por cada nivel de peón ganado en casillas propias y nada si ya tiene el máximo', () => {
  const a2 = card('a2', 1, 2, [[0, 1]]);
  assert.equal(score(aiTurn([a2], [[0, 3, pawns('AI', 1)]]), 'a2').score, 5 + 6 + 15);
  assert.equal(score(aiTurn([a2], [[0, 3, pawns('AI', 1)]]), 'a2').breakdown.pawnLevels, 1);
  const full = score(aiTurn([a2], [[0, 3, pawns('AI', 3)]]), 'a2');
  assert.deepEqual(full.breakdown, { conquered: 0, stolen: 0, pawnLevels: 0, netPower: 2, flippedRows: 1 });
  assert.equal(full.score, 6 + 15);
});

test('+3 por punto de poder neto en la fila y el bonus de +15 solo si pasa de perder o empatar a ganar', () => {
  const a2 = card('a2', 1, 2, [[0, 1]]);
  const winning = score(aiTurn([a2], [[0, 2, placed('AI', ally(5))], [0, 3, pawns('AI', 3)]]), 'a2');
  assert.deepEqual(winning.breakdown, { conquered: 0, stolen: 0, pawnLevels: 0, netPower: 2, flippedRows: 0 }, 'ya iba ganando la fila: sin bonus');
  assert.equal(winning.score, 6);

  const a5 = card('a5', 1, 5, [[0, 1]]);
  const turnaround = score(aiTurn([a5], [[0, 1, placed('P1', ally(4))], [0, 3, pawns('AI', 3)]]), 'a5');
  assert.equal(turnaround.breakdown.flippedRows, 1, 'pasa de -4 a +1');
  assert.equal(turnaround.score, 5 * 3 + 15);

  const onlyTie = score(aiTurn([a2], [[0, 1, placed('P1', ally(2))], [0, 3, pawns('AI', 3)]]), 'a2');
  assert.equal(onlyTie.breakdown.flippedRows, 0, 'empatar no es ganar: no hay bonus');
  assert.equal(onlyTie.score, 6);
});

test('un debuff cuenta como poder neto (el rival pierde poder) y destruir una carta también', () => {
  const mage = card('mage', 1, 2, [[0, 1]], { type: 'DEBUFF_ENEMIES', value: 2 });
  const debuff = score(aiTurn([mage], [[0, 3, placed('P1', ally(4))]]), 'mage');
  assert.deepEqual(debuff.breakdown, { conquered: 0, stolen: 0, pawnLevels: 0, netPower: 4, flippedRows: 0 }, 'AI 2 vs P1 4->2: la diferencia pasa de -4 a 0');
  assert.equal(debuff.score, 12);

  const kill = score(aiTurn([mage], [[0, 3, placed('P1', ally(2))]]), 'mage');
  assert.deepEqual(kill.breakdown, { conquered: 0, stolen: 0, pawnLevels: 0, netPower: 4, flippedRows: 1 }, 'la carta rival se destruye: de -2 a +2');
  assert.equal(kill.score, 12 + 15);
});

test('un buff a una aliada cuenta como poder neto', () => {
  const bard = card('bard', 1, 1, [[0, 1]], { type: 'BUFF_ALLIES', value: 2 });
  const result = score(aiTurn([bard], [[0, 3, placed('AI', ally(3))]]), 'bard');
  assert.deepEqual(result.breakdown, { conquered: 0, stolen: 0, pawnLevels: 0, netPower: 3, flippedRows: 0 });
  assert.equal(result.score, 9, '1 de la carta + 2 del buff = 3 puntos de poder');
});

test('el poder neto se mide en la fila de la carta; los efectos en otras filas solo cuentan para el bonus de voltear filas', () => {
  const sniper = card('sniper', 1, 2, [[-1, 1]], { type: 'DEBUFF_ENEMIES', value: 2 });
  const state = aiTurn([sniper], [[0, 3, placed('P1', ally(3))], [0, 2, placed('AI', ally(2))], [1, 3, pawns('AI', 3)]]);
  const result = score(state, 'sniper', 1, 4);
  assert.deepEqual(result.breakdown, { conquered: 0, stolen: 0, pawnLevels: 0, netPower: 2, flippedRows: 2 }, 'fila 1 pasa de 0 a +2 y fila 0 de -1 a +1');
  assert.equal(result.score, 2 * 3 + 2 * 15);
});

test('evaluateMove devuelve null para jugadas ilegales y funciona igual para el jugador humano (simétrico)', () => {
  const a2 = card('a2', 1, 2, [[0, 1]]);
  const state = aiTurn([a2]);
  assert.equal(evaluateMove(state, { cardId: 'a2', row: 0, col: 2 }), null, 'casilla neutral');
  assert.equal(evaluateMove(state, { cardId: 'no-existe', row: 0, col: 4 }), null);
  const human = createGame({ hands: { P1: [a2], AI: [] }, firstPlayer: 'P1' });
  assert.equal(evaluateMove(human, { cardId: 'a2', row: 0, col: 0 }).score, 10 + 6 + 15, 'mismo resultado jugando desde la izquierda');
});

test('evaluateMoves evalúa todas las jugadas legales ordenadas de mejor a peor y chooseBestMove elige la primera', () => {
  const state = createMatch({ rng: seededRng(2), firstPlayer: 'AI' });
  const evaluations = evaluateMoves(state);
  assert.equal(evaluations.length, getLegalMoves(state).length);
  for (let index = 1; index < evaluations.length; index++) assert.ok(evaluations[index - 1].score >= evaluations[index].score);
  assert.deepEqual(chooseBestMove(state), evaluations[0].move);
  const maxScore = evaluations[0].score;
  const ties = evaluations.filter(item => item.score === maxScore);
  assert.deepEqual(chooseBestMove(state), ties[0].move, 'en un empate gana el primero por orden de mano y casilla');
  assert.deepEqual(chooseBestMove(state), chooseBestMove(state), 'determinista');
});

test('la IA pasa si no hay jugadas legales o si la mejor vale menos que el umbral', () => {
  assert.equal(AI_PASS_THRESHOLD, 4);
  assert.equal(chooseBestMove(aiTurn([])), null, 'sin cartas');
  assert.equal(chooseBestMove(aiTurn([card('c3', 3, 4, [[0, 1]])])), null, 'sin casillas con peones suficientes');

  const weak = card('debil', 1, 1, [[0, 1]]);
  const cells = [0, 1, 2].flatMap(row => [[row, 2, placed('AI', ally(1))], [row, 3, pawns('AI', 3)]]);
  const state = aiTurn([weak], cells);
  const evaluations = evaluateMoves(state);
  assert.equal(evaluations.length, 6, 'las casillas (fila, 3) y (fila, 4) son jugables en las 3 filas');
  assert.ok(evaluations.every(item => item.score === 3), 'una carta de poder 1 sin efecto vale 3 puntos: ' + JSON.stringify(evaluations.map(item => item.score)));
  assert.equal(chooseBestMove(state), null, '3 < 4: pasa');
  assert.deepEqual(chooseBestMove(state, 3), { cardId: 'debil', row: 0, col: 3 }, 'con un umbral de 3 sí juega, y la primera por orden de casilla');
  assert.equal(chooseBestMove(state, 3.1), null);
});

test('la IA elige siempre una jugada legal y juega bien las situaciones claras', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const random = seededRng(seed);
    let state = createMatch({ rng: random, firstPlayer: seed % 2 ? 'AI' : 'P1' });
    for (let step = 0; step < 12 && state.status === 'playing'; step++) {
      const moves = getLegalMoves(state);
      const move = chooseBestMove(state);
      if (move !== null) assert.ok(moves.some(item => item.cardId === move.cardId && item.row === move.row && item.col === move.col), 'jugada ilegal elegida');
      const choice = move ?? moves[Math.floor(random() * moves.length)];
      if (!choice) break;
      state = playCard(state, choice.cardId, choice.row, choice.col).state;
    }
  }
  const steal = aiTurn([card('lobo', 1, 3, [[0, 1]])], [[1, 3, pawns('P1', 2)]]);
  assert.deepEqual(chooseBestMove(steal), { cardId: 'lobo', row: 1, col: 4 }, 'prefiere la fila donde puede robar una casilla');
  const mage = card('mago', 1, 2, [[0, 1]], { type: 'DEBUFF_ENEMIES', value: 2 });
  const quiet = [[0, 2, placed('AI', ally(5))], [0, 3, pawns('AI', 3)], [1, 2, placed('AI', ally(5))], [1, 3, pawns('AI', 3)]];
  const killShot = aiTurn([mage, card('relleno', 1, 1, [[0, 1]])], [...quiet, [2, 3, placed('P1', ally(2))]]);
  assert.deepEqual(chooseBestMove(killShot), { cardId: 'mago', row: 2, col: 4 }, 'cuando no hay nada mejor, prefiere destruir la carta rival');
  const conquest = aiTurn([mage], [[2, 3, placed('P1', ally(2))]]);
  assert.deepEqual(chooseBestMove(conquest), { cardId: 'mago', row: 0, col: 4 }, 'con los pesos pedidos conquistar y ganar una fila vacía (31) vale más que destruir una carta de poder 2 (27)');
  assert.ok(CARD_LIBRARY.length === 16);
});
