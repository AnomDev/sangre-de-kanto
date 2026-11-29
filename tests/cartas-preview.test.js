import { test } from 'node:test';
import assert from 'node:assert/strict';

const { createGame, createMatch, playCard, pass } = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const { CARD_LIBRARY } = await import(new URL('../src/game/cards.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));
const { getValidCells, getTacticalPreview, posKey } = await import(new URL('../src/game/preview.ts', import.meta.url));

const byId = id => CARD_LIBRARY.find(item => item.id === id);
const keys = set => [...set].sort();
const kinds = preview => Object.fromEntries([...preview.effects].map(([key, effect]) => [key, effect.kind + ':' + effect.pawnsAfter]));

function setup(cells = []) {
  const state = createGame({ hands: { P1: CARD_LIBRARY, AI: CARD_LIBRARY } });
  const board = state.board.map(row => row.slice());
  for (const [row, col, cell] of cells) board[row][col] = cell;
  return { ...state, board };
}

test('casillas válidas: vacías, del jugador en turno y con peones >= coste', () => {
  const state = setup([[1, 0, { owner: 'P1', pawns: 2, card: null }], [2, 0, { owner: 'P1', pawns: 3, card: null }]]);
  assert.deepEqual(keys(getValidCells(state, 'c03')), ['0,0', '1,0', '2,0'], 'coste 1: toda la columna 0');
  assert.deepEqual(keys(getValidCells(state, 'c06')), ['1,0', '2,0'], 'coste 2: solo con 2 o más peones');
  assert.deepEqual(keys(getValidCells(state, 'c10')), ['2,0'], 'coste 3: solo con 3 peones');
  assert.deepEqual(keys(getValidCells(state, 'no-existe')), []);

  const occupied = setup([[0, 0, { owner: 'P1', pawns: 0, card: byId('c03') }]]);
  assert.equal(getValidCells(occupied, 'c03').has('0,0'), false, 'casilla con carta');
  const rival = pass(setup()).state;
  assert.deepEqual(keys(getValidCells(rival, 'c03')), ['0,4', '1,4', '2,4'], 'turno de la IA: su columna');
  assert.deepEqual(keys(getValidCells(pass(pass(setup()).state).state, 'c03')), [], 'partida terminada');
});

test('previsualización: clasifica conquista, refuerzo, robo y casillas sin efecto', () => {
  const state = setup([
    [1, 0, { owner: 'P1', pawns: 2, card: null }],
    [0, 1, { owner: 'P1', pawns: 2, card: null }],
    [1, 1, { owner: 'AI', pawns: 2, card: null }],
    [2, 1, { owner: 'P1', pawns: 3, card: null }],
  ]);
  const caballero = getTacticalPreview(state, 'c06', 1, 0);
  assert.deepEqual(caballero.target, { row: 1, col: 0 });
  assert.deepEqual(kinds(caballero), { '0,0': 'reinforce:2', '2,0': 'reinforce:2', '1,1': 'steal:2' }, 'cruz: arriba y abajo propias, frente robado; atrás fuera del tablero');

  const soldado = getTacticalPreview(setup([[0, 1, { owner: 'P1', pawns: 3, card: null }], [2, 0, { owner: 'P1', pawns: 1, card: null }]]), 'c01', 1, 0);
  assert.deepEqual(kinds(soldado), { '0,0': 'reinforce:2', '2,0': 'reinforce:2', '1,1': 'conquer:1' });

  const lanzas = getTacticalPreview(setup([[0, 2, { owner: 'P1', pawns: 3, card: null }]]), 'c05', 0, 0);
  assert.deepEqual(kinds(lanzas), { '0,1': 'conquer:1', '0,2': 'none:3' }, 'una casilla al máximo de peones no cambia');

  const bloqueada = setup([[0, 1, { owner: 'AI', pawns: 0, card: byId('c03') }]]);
  assert.deepEqual(kinds(getTacticalPreview(bloqueada, 'c03', 0, 0)), { '0,1': 'none:0' }, 'una casilla con carta nunca cambia');
});

test('la previsualización coincide con lo que realmente pasa al jugar y no modifica el estado', () => {
  let abilityEffects = 0;
  for (let seed = 1; seed <= 40; seed++) {
    let state = createMatch({ rng: seededRng(seed) });
    const rnd = seededRng(seed + 99);
    for (let step = 0; step < 6 && state.status === 'playing'; step++) {
      for (const card of state.hands[state.current]) {
        for (const key of getValidCells(state, card.id)) {
          const [row, col] = key.split(',').map(Number);
          const preview = getTacticalPreview(state, card.id, row, col);
          const real = playCard(state, card.id, row, col);
          assert.equal(preview !== null, real.ok);
          const mine = state.current;
          for (const change of real.changes) {
            const effect = preview.effects.get(posKey(change.row, change.col));
            assert.ok(effect && effect.kind !== 'none', 'cambio no anunciado en ' + posKey(change.row, change.col));
            assert.equal(effect.pawnsAfter, real.state.board[change.row][change.col].pawns);
            assert.equal(real.state.board[change.row][change.col].owner, mine);
            const expected = change.before.owner === null ? 'conquer' : change.before.owner === mine ? 'reinforce' : 'steal';
            assert.equal(effect.kind, expected);
          }
          const influence = [...preview.effects].filter(([, effect]) => ['conquer', 'reinforce', 'steal'].includes(effect.kind)).length;
          assert.equal(influence, real.changes.length, 'ni más ni menos cambios de influencia que los reales');
          const power = [...preview.effects].filter(([, effect]) => ['buff', 'debuff', 'destroy'].includes(effect.kind));
          assert.equal(power.length, real.powerChanges.length, 'ni más ni menos efectos de habilidad que los reales');
          for (const change of real.powerChanges) {
            const effect = preview.effects.get(posKey(change.row, change.col));
            assert.equal(effect.kind, change.kind);
            assert.equal(effect.powerDelta, change.delta);
            assert.equal(effect.powerAfter, change.after);
            abilityEffects++;
          }
        }
      }
      const moves = [...state.hands[state.current]].flatMap(card => [...getValidCells(state, card.id)].map(key => [card.id, ...key.split(',').map(Number)]));
      const before = JSON.stringify(state);
      const pick = moves.length ? moves[Math.floor(rnd() * moves.length)] : null;
      state = pick ? playCard(state, ...pick).state : pass(state).state;
      assert.notEqual(JSON.stringify(state), before);
    }
  }
  assert.equal(getTacticalPreview(createGame(), 'c01', 1, 2), null, 'jugada ilegal');
  assert.ok(abilityEffects > 0, 'la simulación llegó a previsualizar habilidades: ' + abilityEffects);
});

test('la previsualización distingue buff, debuff y destrucción con el poder resultante', () => {
  const placed = (owner, c) => ({ owner, pawns: 0, card: c });
  const mk = (id, power, ability) => ({ id, name: id, cost: 1, power, influencePattern: [[0, 1], [0, 2], [1, 0]], ...(ability ? { ability } : {}) });
  const mage = mk('mago', 2, { type: 'DEBUFF_ENEMIES', value: 2 });
  const bard = mk('bardo', 1, { type: 'BUFF_ALLIES', value: 2 });
  const base = createGame({ hands: { P1: [mage, bard], AI: [] } });
  const board = base.board.map(row => row.slice());
  board[0][1] = placed('AI', mk('r-fuerte', 5));
  board[0][2] = placed('AI', mk('r-debil', 2));
  board[1][0] = placed('P1', mk('amiga', 3));
  const state = { ...base, board };

  const debuff = getTacticalPreview(state, 'mago', 0, 0);
  assert.deepEqual(kinds(debuff), { '0,1': 'debuff:0', '0,2': 'destroy:1', '1,0': 'none:0' });
  assert.deepEqual([debuff.effects.get('0,1').powerDelta, debuff.effects.get('0,1').powerAfter], [-2, 3]);
  assert.deepEqual([debuff.effects.get('0,2').powerDelta, debuff.effects.get('0,2').powerAfter], [-2, 0]);
  assert.equal(debuff.effects.get('1,0').kind, 'none', 'una carta propia en el patrón de un debuff no cambia');

  const buff = getTacticalPreview(state, 'bardo', 0, 0);
  assert.equal(buff.effects.get('1,0').kind, 'buff');
  assert.deepEqual([buff.effects.get('1,0').powerDelta, buff.effects.get('1,0').powerAfter], [2, 5]);
  assert.equal(buff.effects.get('0,1').kind, 'none', 'una carta rival en el patrón de un buff no cambia');
});

test('en el turno de la IA el patrón se espeja también en la previsualización', () => {
  const state = pass(setup()).state;
  const preview = getTacticalPreview(state, 'c05', 1, 4);
  assert.deepEqual(kinds(preview), { '1,3': 'conquer:1', '1,2': 'conquer:1' });
});
