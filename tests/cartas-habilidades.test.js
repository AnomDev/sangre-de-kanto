import { test } from 'node:test';
import assert from 'node:assert/strict';

const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const { CARD_LIBRARY, validateCard } = await import(new URL('../src/game/cards.ts', import.meta.url));
const { createGame, playCard, previewPlay, scoreBoard, cellPower, getLegalMoves, pass } = engine;

const card = (id, cost, power, influencePattern, ability) => ({ id, name: id, cost, power, influencePattern, ...(ability ? { ability } : {}) });
const placed = (owner, c, bonus) => ({ owner, pawns: 0, card: c, ...(bonus === undefined ? {} : { bonus }) });
const pawns = (owner, count) => ({ owner, pawns: count, card: null });

const mago = card('mago', 1, 2, [[0, 1]], { type: 'DEBUFF_ENEMIES', value: 2 });
const bardo = card('bardo', 1, 1, [[0, 1], [0, -1]], { type: 'BUFF_ALLIES', value: 2 });
const capitan = card('capitan', 1, 3, [[0, 1]], { type: 'ROW_COMMANDER', value: 1 });
const plain = (id, power) => card(id, 1, power, [[0, 1]]);

function scenario({ hand, cells = [], player = 'P1', other = [] }) {
  const state = createGame({ hands: { P1: player === 'P1' ? hand : other, AI: player === 'AI' ? hand : other }, firstPlayer: player });
  const board = state.board.map(row => row.slice());
  for (const [row, col, cell] of cells) board[row][col] = cell;
  return { ...state, board };
}
function deepFreeze(value) { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(deepFreeze); } return value; }

test('DEBUFF_ENEMIES resta poder a las cartas rivales de su patrón y la carta sigue en el tablero', () => {
  const state = deepFreeze(scenario({ hand: [mago], cells: [[0, 1, placed('AI', plain('lobo', 4))]] }));
  const result = playCard(state, 'mago', 0, 0);
  assert.equal(result.ok, true);
  const target = result.state.board[0][1];
  assert.equal(target.card.id, 'lobo');
  assert.equal(target.owner, 'AI');
  assert.equal(target.bonus, -2);
  assert.equal(cellPower(target), 2);
  assert.deepEqual(result.powerChanges.map(({ row, col, kind, delta, before, after, owner }) => ({ row, col, kind, delta, before, after, owner })), [{ row: 0, col: 1, kind: 'debuff', delta: -2, before: 4, after: 2, owner: 'AI' }]);
  assert.equal(scoreBoard(result.state.board).rows[0].AI, 2, 'la puntuación usa el poder efectivo');
  assert.equal(state.board[0][1].bonus, undefined, 'el estado anterior no se modifica');
});

test('una carta rival que llega a 0 o menos se destruye y su casilla vuelve a su dueño con 1 peón', () => {
  for (const [power, label] of [[2, 'justo a 0'], [1, 'por debajo de 0']]) {
    const state = scenario({ hand: [mago], cells: [[0, 1, placed('AI', plain('victima', power))]] });
    const result = playCard(state, 'mago', 0, 0);
    assert.deepEqual(result.state.board[0][1], { owner: 'AI', pawns: 1, card: null }, label);
    assert.deepEqual(result.powerChanges.map(change => [change.kind, change.before, change.after, change.card.id]), [['destroy', power, power - 2, 'victima']], label);
    assert.equal(scoreBoard(result.state.board).rows[0].AI, 0);
  }
  const survives = playCard(scenario({ hand: [mago], cells: [[0, 1, placed('AI', plain('fuerte', 3))]] }), 'mago', 0, 0);
  assert.equal(cellPower(survives.state.board[0][1]), 1, 'poder 3 - 2 = 1: sobrevive');
  assert.equal(survives.powerChanges[0].kind, 'debuff');
});

test('los debuffs se acumulan sobre el modificador existente y un buff previo cuenta para la destrucción', () => {
  const buffed = scenario({ hand: [mago], cells: [[0, 1, placed('AI', plain('buffeada', 2), 2)]] });
  const first = playCard(buffed, 'mago', 0, 0);
  assert.equal(first.state.board[0][1].bonus, 0, 'poder 2 con +2 y -2 queda en 2');
  assert.equal(cellPower(first.state.board[0][1]), 2);
  assert.equal(first.powerChanges[0].kind, 'debuff');

  const weakened = scenario({ hand: [mago], cells: [[0, 1, placed('AI', plain('debil', 3), -1)]] });
  const second = playCard(weakened, 'mago', 0, 0);
  assert.deepEqual(second.state.board[0][1], { owner: 'AI', pawns: 1, card: null }, '3 - 1 - 2 = 0: se destruye');
  assert.equal(second.powerChanges[0].before, 2);
});

test('DEBUFF_ENEMIES no toca a las cartas propias, ni a las casillas vacías, ni a las cartas fuera de su patrón', () => {
  const state = scenario({
    hand: [mago],
    cells: [[0, 1, placed('P1', plain('aliada', 4))], [1, 0, placed('AI', plain('fuera-del-patron', 4))], [0, 2, placed('AI', plain('lejos', 4))]],
  });
  const result = playCard(state, 'mago', 0, 0);
  assert.deepEqual(result.powerChanges, []);
  assert.equal(result.state.board[0][1].bonus, undefined);
  assert.equal(result.state.board[1][0].bonus, undefined);
  assert.equal(result.state.board[0][2].bonus, undefined);
});

test('BUFF_ALLIES suma poder a las cartas aliadas del patrón (persistente y acumulable) y no a las rivales', () => {
  const state = scenario({
    hand: [bardo],
    cells: [[1, 0, pawns('P1', 1)], [1, 1, placed('P1', plain('amiga-delante', 3))], [1, 3, placed('AI', plain('rival', 3))], [1, 2, pawns(null, 0)]],
  });
  const result = playCard(state, 'bardo', 1, 0);
  assert.equal(cellPower(result.state.board[1][1]), 5);
  assert.equal(result.state.board[1][1].bonus, 2);
  assert.equal(result.state.board[1][3].bonus, undefined);
  assert.deepEqual(result.powerChanges.map(change => [change.kind, change.delta, change.before, change.after]), [['buff', 2, 3, 5]]);

  const second = scenario({ hand: [bardo], cells: [[1, 0, pawns('P1', 1)], [1, 1, placed('P1', plain('amiga', 3), 2)]] });
  assert.equal(cellPower(playCard(second, 'bardo', 1, 0).state.board[1][1]), 7, 'los buffs se acumulan');
  assert.equal(scoreBoard(result.state.board).rows[1].P1, 1 + 5, 'la puntuación suma la carta del bardo (1) y la amiga mejorada (5)');
});

test('BUFF_ALLIES también alcanza hacia atrás cuando el patrón lo hace y respeta los límites del tablero', () => {
  const state = scenario({ hand: [bardo], cells: [[1, 1, pawns('P1', 1)], [1, 0, placed('P1', plain('retaguardia', 2))]] });
  const result = playCard(state, 'bardo', 1, 1);
  assert.equal(cellPower(result.state.board[1][0]), 4, 'patrón [0,-1] llega a la casilla de atrás');
  const edge = scenario({ hand: [bardo], cells: [] });
  assert.equal(playCard(edge, 'bardo', 1, 0).ok, true, 'patrón con [0,-1] en el borde: la casilla fuera del tablero se ignora');
});

test('ROW_COMMANDER suma +1 a todas las demás cartas aliadas de su fila, estén o no en su patrón', () => {
  const state = scenario({
    hand: [capitan],
    cells: [
      [1, 1, placed('P1', plain('a', 2))], [1, 3, placed('P1', plain('b', 1))], [1, 4, placed('AI', plain('rival', 5))],
      [0, 1, placed('P1', plain('otra-fila', 2))], [2, 2, placed('P1', plain('otra-fila-2', 2))],
    ],
  });
  const result = playCard(state, 'capitan', 1, 0);
  assert.deepEqual([cellPower(result.state.board[1][1]), cellPower(result.state.board[1][3])], [3, 2], 'a (2->3) y b (1->2), b fuera del patrón [0,1]');
  assert.equal(cellPower(result.state.board[1][0]), 3, 'el capitán no se mejora a sí mismo');
  assert.equal(result.state.board[1][4].bonus, undefined, 'las rivales no cambian');
  assert.equal(result.state.board[0][1].bonus, undefined, 'otras filas no cambian');
  assert.equal(result.state.board[2][2].bonus, undefined);
  assert.deepEqual(result.powerChanges.map(change => [change.col, change.kind]), [[1, 'buff'], [3, 'buff']]);

  const alone = scenario({ hand: [capitan], cells: [] });
  assert.deepEqual(playCard(alone, 'capitan', 1, 0).powerChanges, [], 'sin aliadas en la fila no hay efecto');
});

test('las habilidades de la IA espejan el patrón y ROW_COMMANDER funciona igual para ella', () => {
  const state = scenario({ player: 'AI', hand: [mago], other: [], cells: [[1, 3, placed('P1', plain('enemiga', 4))], [1, 1, placed('P1', plain('lejana', 4))]] });
  const result = playCard(state, 'mago', 1, 4);
  assert.equal(cellPower(result.state.board[1][3]), 2, 'el patrón [0,1] de la IA apunta a la izquierda');
  assert.equal(result.state.board[1][1].bonus, undefined);

  const commander = scenario({ player: 'AI', hand: [capitan], cells: [[2, 2, placed('AI', plain('aliada-ia', 2))], [2, 0, placed('P1', plain('humana', 2))]] });
  const boosted = playCard(commander, 'capitan', 2, 4);
  assert.equal(cellPower(boosted.state.board[2][2]), 3);
  assert.equal(boosted.state.board[2][0].bonus, undefined);
});

test('la influencia se resuelve antes que la habilidad: la casilla de una carta destruida no se conquista en la misma jugada', () => {
  const state = scenario({ hand: [mago], cells: [[0, 1, placed('AI', plain('victima', 1))]] });
  const result = playCard(state, 'mago', 0, 0);
  assert.deepEqual(result.state.board[0][1], { owner: 'AI', pawns: 1, card: null }, 'vuelve a su dueño con 1 peón');
  assert.deepEqual(result.changes.filter(change => change.row === 0 && change.col === 1), [], 'no cuenta como cambio de influencia');
  const next = playCard(result.state, 'mago', 0, 4);
  assert.equal(next.ok, false, 'la IA no tiene cartas: no hay jugada');
  const reply = scenario({ player: 'AI', hand: [plain('respuesta', 2)], cells: [[0, 1, pawns('AI', 1)], [0, 4, pawns('AI', 3)]] });
  assert.equal(getLegalMoves(reply).some(move => move.row === 0 && move.col === 1), true, 'el dueño puede volver a jugar en esa casilla');
});

test('previewPlay anuncia exactamente el mismo tablero y los mismos efectos de habilidad que playCard', () => {
  const state = deepFreeze(scenario({
    hand: [mago, bardo, capitan],
    cells: [[0, 1, placed('AI', plain('r1', 2))], [1, 1, placed('P1', plain('a1', 3))], [1, 3, placed('P1', plain('a2', 1))], [1, 0, pawns('P1', 1)], [0, 0, pawns('P1', 1)]],
  }));
  for (const move of getLegalMoves(state)) {
    const preview = previewPlay(state, move.cardId, move.row, move.col);
    const real = playCard(state, move.cardId, move.row, move.col);
    assert.deepEqual(preview.powerChanges, real.powerChanges, JSON.stringify(move));
    assert.deepEqual(preview.changes, real.changes);
    assert.deepEqual(preview.board, real.state.board);
  }
});

test('una carta sin habilidad no produce efectos de poder y el poder efectivo sin modificador es el base', () => {
  const state = scenario({ hand: [plain('simple', 3)], cells: [[0, 1, placed('AI', plain('r', 2))]] });
  const result = playCard(state, 'simple', 0, 0);
  assert.deepEqual(result.powerChanges, []);
  assert.equal(cellPower(result.state.board[0][0]), 3);
  assert.equal(cellPower({ owner: null, pawns: 0, card: null }), 0);
  assert.equal(pass(state).powerChanges.length, 0);
});

test('validateCard comprueba las habilidades', () => {
  const base = card('x', 1, 1, [[0, 1]]);
  assert.deepEqual(validateCard({ ...base, ability: { type: 'BUFF_ALLIES', value: 2 } }), []);
  assert.deepEqual(validateCard({ ...base, ability: { type: 'ROW_COMMANDER', value: 1 } }), []);
  assert.ok(validateCard({ ...base, ability: { type: 'EXPLODE', value: 2 } }).some(problem => /habilidad desconocida/.test(problem)));
  for (const value of [0, -1, 1.5, NaN, '2']) assert.ok(validateCard({ ...base, ability: { type: 'BUFF_ALLIES', value } }).some(problem => /valor de habilidad/.test(problem)), String(value));
});

test('las 4 cartas del mazo básico con habilidad existen y su descripción menciona el efecto', () => {
  const byId = id => CARD_LIBRARY.find(item => item.id === id);
  const expected = { c13: ['Mago de Fuego', 'DEBUFF_ENEMIES', 2], c14: ['Bardo de Guerra', 'BUFF_ALLIES', 2], c15: ['Capitán de la Guardia', 'ROW_COMMANDER', 1], c16: ['Nigromante', 'DEBUFF_ENEMIES', 3] };
  for (const [id, [name, type, value]] of Object.entries(expected)) {
    const item = byId(id);
    assert.equal(item.name, name);
    assert.deepEqual(item.ability, { type, value });
    assert.deepEqual(validateCard(item), []);
    assert.match(item.description, new RegExp(String(value)), id + ' describe su valor');
    assert.match(item.description, /^Al jugarla/);
  }
  assert.equal(byId('c16').cost, 2, 'el Nigromante cuesta 2');
  assert.equal(CARD_LIBRARY.length, 16);
});
