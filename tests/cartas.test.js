import { test } from 'node:test';
import assert from 'node:assert/strict';

const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const { CARD_LIBRARY, validateCard } = await import(new URL('../src/game/cards.ts', import.meta.url));

const TEST_DECK = [
  { id: 'escudero', name: 'Escudero', cost: 1, power: 1, influencePattern: [[0, 1]] },
  { id: 'centinela', name: 'Centinela', cost: 1, power: 2, influencePattern: [[-1, 0], [1, 0]] },
  { id: 'ballestero', name: 'Ballestero', cost: 1, power: 1, influencePattern: [[0, 1], [0, 2]] },
  { id: 'rodela', name: 'Rodela', cost: 2, power: 2, influencePattern: [[-1, 1], [0, 1], [1, 1]] },
  { id: 'lancero', name: 'Lancero', cost: 2, power: 3, influencePattern: [[0, 1], [0, 2], [0, 3]] },
  { id: 'jinete', name: 'Jinete', cost: 2, power: 3, influencePattern: [[-1, 1], [1, 1]] },
  { id: 'alferez', name: 'Alférez', cost: 2, power: 2, influencePattern: [[-1, 0], [1, 0], [0, 1], [0, -1]] },
  { id: 'canonero', name: 'Cañonero', cost: 3, power: 5, influencePattern: [[-1, 1]] },
  { id: 'mazero', name: 'Mazero', cost: 3, power: 4, influencePattern: [[-1, 1], [0, 1], [1, 1], [0, 2]] },
  { id: 'gran-maestre', name: 'Gran Maestre', cost: 3, power: 3, influencePattern: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1], [0, 1]] },
];
const {
  BOARD_ROWS, BOARD_COLS, MAX_PAWNS,
} = await import(new URL('../src/game/types.ts', import.meta.url));
const {
  createGame: createBareGame, createBoard, playCard, pass, previewPlay, getLegalMoves, getPlacementError,
  getInfluenceCells, scoreBoard, getWinner, otherPlayer, ERROR_MESSAGES,
} = engine;

const createGame = (options = {}) => createBareGame({ hands: { P1: TEST_DECK, AI: TEST_DECK }, ...options });
const card = (id, cost, power, influencePattern) => ({ id, name: id, cost, power, influencePattern });
const empty = { owner: null, pawns: 0, card: null };

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

function withBoard(state, cells) {
  const board = state.board.map(row => row.slice());
  for (const [row, col, cell] of cells) board[row][col] = cell;
  return { ...state, board };
}

function play(state, cardId, row, col) {
  const result = playCard(state, cardId, row, col);
  assert.equal(result.ok, true, `${cardId} en (${row},${col}) debería ser legal: ${result.error}`);
  return result;
}

function mulberry32(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

test('el estado inicial reparte peones: columna 0 del jugador, columna 4 de la IA y el resto neutral', () => {
  const state = createGame();
  assert.equal(BOARD_ROWS, 3);
  assert.equal(BOARD_COLS, 5);
  assert.equal(state.board.length, 3);
  for (const row of state.board) {
    assert.equal(row.length, 5);
    assert.deepEqual(row[0], { owner: 'P1', pawns: 1, card: null });
    assert.deepEqual(row[4], { owner: 'AI', pawns: 1, card: null });
    for (const col of [1, 2, 3]) assert.deepEqual(row[col], empty);
  }
  assert.equal(state.current, 'P1');
  assert.equal(state.status, 'playing');
  assert.equal(state.consecutivePasses, 0);
  assert.equal(createGame({ firstPlayer: 'AI' }).current, 'AI');
});

test('el mazo básico tiene las 12 cartas acordadas más las 4 con habilidad, válidas, únicas y con costes de 1 a 3', () => {
  assert.equal(CARD_LIBRARY.length, 16);
  assert.deepEqual(CARD_LIBRARY.map(item => item.id), ['c01', 'c02', 'c03', 'c04', 'c05', 'c06', 'c07', 'c08', 'c09', 'c10', 'c11', 'c12', 'c13', 'c14', 'c15', 'c16']);
  assert.deepEqual(CARD_LIBRARY.map(item => [item.cost, item.power]), [[1, 2], [1, 1], [1, 3], [1, 1], [1, 2], [2, 4], [2, 3], [2, 3], [2, 5], [3, 7], [3, 5], [3, 6], [1, 2], [1, 1], [2, 3], [2, 3]]);
  assert.deepEqual(CARD_LIBRARY.filter(item => item.ability).map(item => item.id), ['c13', 'c14', 'c15', 'c16'], 'solo las 4 cartas nuevas tienen habilidad');
  for (const item of CARD_LIBRARY) { assert.deepEqual(validateCard(item), [], item.id); assert.ok(item.description.length > 10, item.id); }
  assert.equal(new Set(CARD_LIBRARY.map(item => item.name)).size, 16);
  assert.deepEqual([...new Set(CARD_LIBRARY.map(item => item.cost))].sort(), [1, 2, 3]);
  assert.deepEqual(CARD_LIBRARY[11].influencePattern, [[0, -1], [0, 1], [-2, 0], [2, 0]]);
  assert.ok(CARD_LIBRARY.some(item => item.influencePattern.some(([, dCol]) => dCol < 0)), 'alguna carta influye hacia atrás');
});

test('validateCard detecta cartas mal formadas', () => {
  const good = card('x', 1, 1, [[0, 1]]);
  assert.deepEqual(validateCard(good), []);
  assert.ok(validateCard({ ...good, cost: 0 }).length);
  assert.ok(validateCard({ ...good, cost: 4 }).length);
  assert.ok(validateCard({ ...good, cost: 1.5 }).length);
  assert.ok(validateCard({ ...good, power: -1 }).length);
  assert.ok(validateCard({ ...good, power: 1.2 }).length);
  assert.ok(validateCard({ ...good, id: '' }).length);
  assert.ok(validateCard({ ...good, influencePattern: [] }).length);
  assert.ok(validateCard({ ...good, influencePattern: [[0, 0]] }).length);
  assert.ok(validateCard({ ...good, influencePattern: [[0, 1], [0, 1]] }).length);
  assert.ok(validateCard({ ...good, influencePattern: [[0.5, 1]] }).length);
  assert.throws(() => createGame({ hands: { P1: [{ ...good, cost: 9 }] } }), /inválida/);
  assert.throws(() => createGame({ hands: { AI: [good, good] } }), /repetida/);
});

test('colocación: solo en casilla vacía propia con peones >= coste', () => {
  let state = createGame();
  assert.equal(getPlacementError(state, 'escudero', 0, 0), null);
  assert.equal(getPlacementError(state, 'escudero', 1, 2), 'NOT_OWNER');
  assert.equal(getPlacementError(state, 'escudero', 1, 4), 'NOT_OWNER');
  assert.equal(getPlacementError(state, 'rodela', 1, 0), 'NOT_ENOUGH_PAWNS');
  assert.equal(getPlacementError(state, 'gran-maestre', 1, 0), 'NOT_ENOUGH_PAWNS');
  assert.equal(getPlacementError(state, 'no-existe', 1, 0), 'CARD_NOT_IN_HAND');
  for (const [row, col] of [[-1, 0], [3, 0], [0, -1], [0, 5], [0.5, 0], [0, NaN]]) assert.equal(getPlacementError(state, 'escudero', row, col), 'OUT_OF_BOUNDS', `${row},${col}`);

  state = play(state, 'escudero', 0, 0).state;
  state = pass(state).state;
  assert.equal(getPlacementError(state, 'centinela', 0, 0), 'CELL_OCCUPIED');
  assert.equal(getPlacementError(state, 'escudero', 1, 0), 'CARD_NOT_IN_HAND', 'una carta jugada sale de la mano');

  for (const code of ['GAME_OVER', 'CARD_NOT_IN_HAND', 'OUT_OF_BOUNDS', 'CELL_OCCUPIED', 'NOT_OWNER', 'NOT_ENOUGH_PAWNS']) assert.ok(ERROR_MESSAGES[code], code);
  const rejected = playCard(createGame(), 'escudero', 1, 2);
  assert.deepEqual(rejected, { ok: false, error: 'NOT_OWNER' });
});

test('una jugada ilegal no cambia nada y la legal consume la carta y pasa el turno', () => {
  const state = deepFreeze(createGame());
  assert.equal(playCard(state, 'escudero', 1, 3).ok, false);
  const result = play(state, 'centinela', 1, 0);
  assert.equal(result.state.current, 'AI');
  assert.equal(result.state.turn, 1);
  assert.equal(result.state.hands.P1.length, TEST_DECK.length - 1);
  assert.equal(result.state.hands.AI.length, TEST_DECK.length);
  assert.equal(result.state.hands.P1.some(item => item.id === 'centinela'), false);
  assert.equal(state.hands.P1.length, TEST_DECK.length, 'el estado anterior no se modifica');
  assert.deepEqual(result.state.board[1][0].card?.id, 'centinela');
  assert.equal(result.state.board[1][0].owner, 'P1');
  assert.equal(result.state.board[1][0].pawns, 0, 'la carta sustituye a los peones');
});

test('influencia: neutral pasa al jugador con 1 peón, propia suma 1 hasta 3, rival cambia de dueño conservando peones', () => {
  const probe = card('sonda', 1, 1, [[0, 1], [-1, 0], [1, 0], [0, 2]]);
  let state = createGame({ hands: { P1: [probe], AI: [] } });
  state = withBoard(state, [
    [1, 1, { owner: 'P1', pawns: 2, card: null }],
    [0, 0, { owner: 'P1', pawns: 3, card: null }],
    [2, 0, { owner: 'AI', pawns: 2, card: null }],
    [1, 0, { owner: 'P1', pawns: 1, card: null }],
  ]);
  const result = play(state, 'sonda', 1, 0);
  const board = result.state.board;
  assert.deepEqual(board[1][1], { owner: 'P1', pawns: 3, card: null }, 'propia 2 -> 3');
  assert.deepEqual(board[0][0], { owner: 'P1', pawns: 3, card: null }, 'propia al máximo no sube');
  assert.deepEqual(board[2][0], { owner: 'P1', pawns: 2, card: null }, 'rival conserva sus 2 peones');
  assert.deepEqual(board[1][2], { owner: 'P1', pawns: 1, card: null }, 'neutral -> 1 peón');
  assert.deepEqual(result.changes.map(change => [change.row, change.col]).sort(), [[1, 1], [1, 2], [2, 0]]);
  assert.ok(MAX_PAWNS === 3);

  const again = play(withBoard(createGame({ hands: { P1: [card('a', 1, 1, [[0, 1]])], AI: [] } }), [[0, 1, { owner: 'P1', pawns: 3, card: null }]]), 'a', 0, 0);
  assert.equal(again.state.board[0][1].pawns, 3, 'nunca más de 3 peones');
  assert.equal(again.changes.length, 0, 'sin cambios no se registra nada');
});

test('influencia: las casillas con carta no cambian y lo que cae fuera del tablero se ignora', () => {
  const ocupada = card('ocupada', 1, 4, [[0, 1]]);
  const fuera = card('fuera', 1, 1, [[-1, 0], [0, -1], [0, 1], [2, 0]]);
  let state = createGame({ hands: { P1: [fuera], AI: [] } });
  state = withBoard(state, [[0, 1, { owner: 'AI', pawns: 0, card: ocupada }]]);
  const result = play(state, 'fuera', 0, 0);
  assert.equal(result.state.board[0][1].owner, 'AI', 'la carta rival no cambia de dueño');
  assert.equal(result.state.board[0][1].card?.id, 'ocupada');
  assert.deepEqual(result.changes.map(change => [change.row, change.col]).sort(), [[2, 0]], 'solo la casilla (2,0) cae dentro y está libre');
  assert.deepEqual(getInfluenceCells([[0, -1], [-1, 0]], 0, 0, 'P1'), []);
  assert.deepEqual(getInfluenceCells([[1, 1]], 0, 0, 'P1'), [{ row: 1, col: 1 }]);
});

test('la IA espeja los patrones horizontalmente', () => {
  const lancero = TEST_DECK.find(item => item.id === 'lancero');
  assert.deepEqual(getInfluenceCells(lancero.influencePattern, 1, 4, 'AI'), [{ row: 1, col: 3 }, { row: 1, col: 2 }, { row: 1, col: 1 }]);
  assert.deepEqual(getInfluenceCells(lancero.influencePattern, 1, 0, 'P1'), [{ row: 1, col: 1 }, { row: 1, col: 2 }, { row: 1, col: 3 }]);
  const rodela = TEST_DECK.find(item => item.id === 'rodela');
  assert.deepEqual(getInfluenceCells(rodela.influencePattern, 1, 4, 'AI'), [{ row: 0, col: 3 }, { row: 1, col: 3 }, { row: 2, col: 3 }]);

  let state = createGame({ firstPlayer: 'AI' });
  state = play(state, 'ballestero', 1, 4).state;
  assert.deepEqual(state.board[1][3], { owner: 'AI', pawns: 1, card: null });
  assert.deepEqual(state.board[1][2], { owner: 'AI', pawns: 1, card: null });
  assert.deepEqual(state.board[1][1], empty);
  assert.equal(state.current, 'P1');
});

test('el rival puede arrebatar casillas conservando sus peones y esas casillas pueden volver a cambiar', () => {
  let state = createGame();
  assert.equal(playCard(state, 'lancero', 1, 0).error, 'NOT_ENOUGH_PAWNS', 'lancero cuesta 2 y la casilla inicial solo tiene 1 peón');
  state = play(state, 'ballestero', 1, 0).state;
  assert.deepEqual(state.board[1][1], { owner: 'P1', pawns: 1, card: null });
  assert.deepEqual(state.board[1][2], { owner: 'P1', pawns: 1, card: null });

  state = play(state, 'ballestero', 1, 4).state;
  assert.deepEqual(state.board[1][3], { owner: 'AI', pawns: 1, card: null }, 'neutral -> IA');
  assert.deepEqual(state.board[1][2], { owner: 'AI', pawns: 1, card: null }, 'casilla del jugador arrebatada, con su peón');
  assert.deepEqual(state.board[1][1], { owner: 'P1', pawns: 1, card: null }, 'fuera del alcance de la IA no cambia');

  state = play(state, 'escudero', 1, 1).state;
  assert.deepEqual(state.board[1][2], { owner: 'P1', pawns: 1, card: null }, 'el jugador recupera la casilla con el peón que tenía');
  assert.deepEqual(state.board[1][3], { owner: 'AI', pawns: 1, card: null }, 'la casilla de la IA fuera de alcance no cambia');
});


test('previewPlay anuncia los mismos cambios que playCard sin tocar el estado', () => {
  const state = deepFreeze(createGame());
  for (const move of getLegalMoves(state)) {
    const preview = previewPlay(state, move.cardId, move.row, move.col);
    const real = playCard(state, move.cardId, move.row, move.col);
    assert.equal(preview.ok, true);
    assert.deepEqual(preview.changes, real.changes, JSON.stringify(move));
  }
  assert.deepEqual(previewPlay(state, 'escudero', 1, 2), { ok: false, error: 'NOT_OWNER' });
});

test('getLegalMoves solo lista jugadas que playCard acepta y se vacía al terminar', () => {
  const state = createGame();
  const moves = getLegalMoves(state);
  assert.ok(moves.length > 0);
  assert.ok(moves.every(move => move.col === 0 && playCard(state, move.cardId, move.row, move.col).ok));
  assert.equal(moves.filter(move => state.hands.P1.find(item => item.id === move.cardId).cost > 1).length, 0, 'al inicio solo caben cartas de coste 1');
  const ended = pass(pass(state).state).state;
  assert.deepEqual(getLegalMoves(ended), []);
});

test('pasar: dos pases seguidos terminan la partida y una jugada reinicia la cuenta', () => {
  let state = createGame();
  const first = pass(state);
  assert.equal(first.ok, true);
  assert.equal(first.state.consecutivePasses, 1);
  assert.equal(first.state.status, 'playing');
  assert.equal(first.state.current, 'AI');

  const resumed = play(first.state, 'escudero', 0, 4);
  assert.equal(resumed.state.consecutivePasses, 0);
  const p1 = pass(resumed.state).state;
  assert.equal(p1.status, 'playing');
  const finished = pass(p1).state;
  assert.equal(finished.status, 'finished');
  assert.equal(finished.consecutivePasses, 2);

  assert.deepEqual(pass(finished), { ok: false, error: 'GAME_OVER' });
  assert.deepEqual(playCard(finished, 'centinela', 0, 0), { ok: false, error: 'GAME_OVER' });
  assert.equal(getPlacementError(finished, 'centinela', 0, 0), 'GAME_OVER');
  assert.equal(getWinner(state), null);
});

test('puntuación: gana la fila quien más poder suma, el empate no puntúa y cuenta solo el poder del ganador', () => {
  const board = createBoard().map(row => row.slice());
  const put = (row, col, owner, power) => { board[row][col] = { owner, pawns: 0, card: card(`c${row}${col}`, 1, power, [[0, 1]]) }; };
  put(0, 0, 'P1', 2); put(0, 1, 'P1', 3); put(0, 4, 'AI', 4);
  put(1, 0, 'P1', 3); put(1, 4, 'AI', 3);
  put(2, 4, 'AI', 5); put(2, 3, 'AI', 1); put(2, 0, 'P1', 1);
  const score = scoreBoard(board);
  assert.deepEqual(score.rows.map(row => [row.P1, row.AI, row.winner]), [[5, 4, 'P1'], [3, 3, null], [1, 6, 'AI']]);
  assert.deepEqual(score.totals, { P1: 5, AI: 6 });

  const ended = { ...createGame(), board, status: 'finished' };
  assert.equal(getWinner(ended), 'AI');
  assert.equal(getWinner({ ...ended, board: createBoard() }), 'draw');
  assert.deepEqual(scoreBoard(createBoard()).totals, { P1: 0, AI: 0 });
});

test('partida completa a mano: P1 domina dos filas y gana', () => {
  let state = createGame();
  state = play(state, 'centinela', 0, 0).state;
  state = play(state, 'escudero', 1, 4).state;
  state = play(state, 'escudero', 2, 0).state;
  state = pass(state).state;
  state = pass(state).state;
  assert.equal(state.status, 'finished');
  const score = scoreBoard(state.board);
  assert.deepEqual(score.rows.map(row => row.winner), ['P1', 'AI', 'P1']);
  assert.deepEqual(score.totals, { P1: 3, AI: 1 });
  assert.equal(getWinner(state), 'P1');
  assert.equal(otherPlayer('P1'), 'AI');
  assert.equal(otherPlayer('AI'), 'P1');
});

test('simulación: 300 partidas aleatorias respetan los invariantes del motor', () => {
  for (let game = 0; game < 300; game++) {
    const random = mulberry32(game + 1);
    let state = deepFreeze(createGame({ firstPlayer: game % 2 ? 'AI' : 'P1' }));
    let guard = 0;
    while (state.status === 'playing') {
      assert.ok(++guard < 200, 'la partida no termina');
      const moves = getLegalMoves(state);
      const mustPass = moves.length === 0 || random() < 0.08;
      const result = mustPass ? pass(state) : playCard(state, ...(() => { const m = moves[Math.floor(random() * moves.length)]; return [m.cardId, m.row, m.col]; })());
      assert.equal(result.ok, true);
      state = deepFreeze(result.state);

      let cards = 0;
      for (const row of state.board) for (const cell of row) {
        assert.ok(cell.pawns >= 0 && cell.pawns <= MAX_PAWNS);
        assert.equal(cell.owner === null, cell.pawns === 0 && cell.card === null, 'dueño nulo solo en casillas vacías sin carta');
        if (cell.card) { cards++; assert.equal(cell.pawns, 0); assert.notEqual(cell.owner, null); }
      }
      assert.equal(cards, (TEST_DECK.length - state.hands.P1.length) + (TEST_DECK.length - state.hands.AI.length));
      assert.ok(state.consecutivePasses <= 2);
    }
    assert.equal(state.consecutivePasses, 2);
    const score = scoreBoard(state.board);
    assert.ok(score.totals.P1 >= 0 && score.totals.AI >= 0);
    assert.ok(['P1', 'AI', 'draw'].includes(getWinner(state)));
  }
});
