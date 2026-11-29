import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const codec = await import(new URL('../src/online/syncCodec.ts', import.meta.url));
const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));

const { encodeCard, decodeCard, encodeCell, decodeCell, encodePublicState, decodePublicState, encodePrivateHand, decodePrivateHand, makeLastMove } = codec;
const { createMatch, getLegalMoves, playCard, pass } = engine;
const { pokemonToCard, buildPokemonDeck } = pokemon;

const collection = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemonToCard);

/** Lo que haría Firebase: pasar por JSON (sin undefined) y comprobar que no queda ni null, ni arrays vacíos ni objetos vacíos. */
function throughFirebase(value) {
  const copy = JSON.parse(JSON.stringify(value));
  const visit = (node, path) => {
    assert.notEqual(node, null, `null en ${path}`);
    if (Array.isArray(node)) { assert.ok(node.length > 0, `array vacío en ${path}`); node.forEach((item, index) => visit(item, `${path}[${index}]`)); return; }
    if (typeof node === 'object') { assert.ok(Object.keys(node).length > 0, `objeto vacío en ${path}`); for (const [key, item] of Object.entries(node)) visit(item, `${path}.${key}`); }
  };
  visit(copy, 'raíz');
  return copy;
}

/** Quita lo que no cambia el significado: un bonus de 0 equivale a no tenerlo. */
const normalize = board => board.map(row => row.map(cell => { const { bonus, ...rest } = cell; return bonus ? cell : rest; }));

function playSome(game, turns, rng) {
  let state = game;
  let lastPlay = null;
  for (let turn = 0; turn < turns && state.status === 'playing'; turn++) {
    const moves = getLegalMoves(state);
    if (moves.length === 0) { state = pass(state).state; lastPlay = null; continue; }
    const move = moves[Math.floor(rng() * moves.length)];
    const player = state.current;
    const name = state.hands[player].find(card => card.id === move.cardId).name;
    const result = playCard(state, move.cardId, move.row, move.col);
    lastPlay = { player, name, move, powerChanges: result.powerChanges };
    state = result.state;
  }
  return { state, lastPlay };
}

test('una carta Pokémon sobrevive a Firebase: mismos campos, y la ilustración se reconstruye desde el id', () => {
  for (const card of collection) {
    const back = decodeCard(throughFirebase(encodeCard(card)));
    assert.deepEqual(back, card, card.name);
  }
});

test('la segunda copia de un mazo (25#2) y las cartas básicas con descripción también viajan bien', () => {
  const copy = { ...collection.find(card => card.id === '25'), id: '25#2' };
  assert.deepEqual(decodeCard(throughFirebase(encodeCard(copy))), copy);
  const basic = engine.createMatch().hands.P1[0];
  assert.deepEqual(decodeCard(throughFirebase(encodeCard(basic))), basic);
});

test('una casilla (vacía, con peones, con carta y bonus) hace el viaje completo y las vacías no desaparecen', () => {
  const card = collection[24];
  const cells = [
    { owner: null, pawns: 0, card: null },
    { owner: 'P1', pawns: 2, card: null },
    { owner: 'AI', pawns: 3, card: null },
    { owner: 'AI', pawns: 0, card, bonus: -2 },
    { owner: 'P1', pawns: 0, card },
  ];
  for (const cell of cells) assert.deepEqual(decodeCell(throughFirebase(encodeCell(cell))), cell);
  assert.deepEqual(encodeCell(cells[0]), { p: 0 }, 'una casilla neutral vacía sigue teniendo un campo');
});

test('el estado público de varias partidas aleatorias se reconstruye idéntico al del motor', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const rng = seededRng(seed);
    const game = createMatch({ decks: { P1: buildPokemonDeck(collection, rng), AI: buildPokemonDeck(collection, rng) }, rng });
    const { state, lastPlay } = playSome(game, 6 + seed * 2, rng);
    const last = lastPlay === null ? null : makeLastMove(lastPlay.player, { cardName: lastPlay.name, row: lastPlay.move.row, col: lastPlay.move.col }, lastPlay.powerChanges);
    const decoded = decodePublicState(throughFirebase(encodePublicState(state, last)));
    assert.ok(decoded !== null, `semilla ${seed}`);
    assert.deepEqual(normalize(decoded.board), normalize(state.board), `tablero, semilla ${seed}`);
    assert.equal(decoded.current, state.current);
    assert.equal(decoded.status, state.status);
    assert.equal(decoded.turn, state.turn);
    assert.equal(decoded.consecutivePasses, state.consecutivePasses);
    assert.deepEqual(decoded.handCounts, { P1: state.hands.P1.length, AI: state.hands.AI.length });
    assert.deepEqual(decoded.deckCounts, { P1: state.decks.P1.length, AI: state.decks.AI.length });
    assert.deepEqual(decoded.last, last);
  }
});

test('privacidad: el estado público no contiene ninguna carta de mano ni de mazo, solo cuántas hay', () => {
  const rng = seededRng(3);
  const game = createMatch({ decks: { P1: buildPokemonDeck(collection, rng), AI: buildPokemonDeck(collection, rng) }, rng });
  const text = JSON.stringify(encodePublicState(game, null));
  for (const card of [...game.hands.P1, ...game.hands.AI, ...game.decks.P1, ...game.decks.AI]) assert.equal(text.includes(`"n":"${card.name}"`), false, card.name);
  assert.deepEqual(JSON.parse(text).hands, { P1: game.hands.P1.length, P2: game.hands.AI.length });
});

test('la mano privada guarda mano y mazo, se reconstruye igual y una lista vacía se omite', () => {
  const rng = seededRng(5);
  const game = createMatch({ decks: { P1: buildPokemonDeck(collection, rng), AI: buildPokemonDeck(collection, rng) }, rng });
  const raw = throughFirebase(encodePrivateHand(game.hands.P1, game.decks.P1));
  assert.deepEqual(decodePrivateHand(raw), { hand: [...game.hands.P1], deck: [...game.decks.P1] });
  assert.deepEqual(encodePrivateHand([], []), {});
  assert.deepEqual(decodePrivateHand(undefined), { hand: [], deck: [] });
  assert.deepEqual(decodePrivateHand({ hand: raw.hand }), { hand: [...game.hands.P1], deck: [] });
});

test('Firebase puede devolver una lista como objeto con claves numéricas: también se entiende', () => {
  const [first, second] = collection;
  const asObject = { hand: { 0: encodeCard(first), 1: encodeCard(second) } };
  assert.deepEqual(decodePrivateHand(asObject).hand, [first, second]);
});

test('entradas hostiles: cartas manipuladas se rechazan', () => {
  const good = encodeCard(collection[24]);
  const bad = [
    null, 'x', 5, [], {},
    { ...good, id: '../../x' }, { ...good, id: '' }, { ...good, n: '' }, { ...good, n: 'x'.repeat(200) },
    { ...good, c: 0 }, { ...good, c: 4 }, { ...good, c: 1.5 }, { ...good, p: -1 }, { ...good, p: 999 }, { ...good, p: '3' },
    { ...good, a: '' }, { ...good, a: '0,0' }, { ...good, a: '9,9' }, { ...good, a: '1,1;1,1' }, { ...good, a: 'x' }, { ...good, a: Array.from({ length: 30 }, (_, i) => `${i % 5 - 2},${Math.floor(i / 5) - 2}`).join(';') },
    { ...good, t: 'Fuego<script>' }, { ...good, ab: 'EXPLOTAR', v: 1 }, { ...good, ab: 'BUFF_ALLIES' }, { ...good, ab: 'BUFF_ALLIES', v: 0 }, { ...good, d: 'x'.repeat(500) },
  ];
  for (const item of bad) assert.equal(decodeCard(item), null, JSON.stringify(item));
  assert.equal(decodeCard({ ...good, imageUrl: 'https://evil.example/x.png' }).imageUrl, 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png', 'una URL ajena se ignora');
});

test('entradas hostiles: casillas y manos con datos imposibles se rechazan', () => {
  const card = encodeCard(collection[0]);
  for (const cell of [null, {}, { p: -1 }, { p: 4 }, { p: 1 }, { p: 0, o: 'AI' }, { p: 0, o: 'P3' }, { p: 0, b: 1 }, { p: 0, c: card }, { p: 1, o: 'P1', c: card }, { p: 0, o: 'P1', c: card, b: 0 }, { p: 0, o: 'P1', c: { ...card, c: 9 } }]) {
    assert.equal(decodeCell(cell), null, JSON.stringify(cell));
  }
  assert.equal(decodePrivateHand({ hand: [card, card] }), null, 'cartas repetidas');
  assert.equal(decodePrivateHand({ hand: [card], deck: [card] }), null, 'la misma carta en mano y mazo');
  assert.equal(decodePrivateHand({ hand: [{ ...card, c: 0 }] }), null);
  assert.equal(decodePrivateHand({ hand: 'x' }), null);
  assert.equal(decodePrivateHand({ hand: Array.from({ length: 40 }, (_, i) => ({ ...card, id: String(i + 1) })) }), null, 'demasiadas cartas');
});

test('entradas hostiles: un estado público roto devuelve null en vez de lanzar', () => {
  const game = createMatch();
  const good = throughFirebase(encodePublicState(game, null));
  assert.ok(decodePublicState(good) !== null);
  const mutations = [
    s => { s.v = 2; }, s => { s.current = 'AI'; }, s => { s.status = 'raro'; }, s => { s.turn = -1; }, s => { s.passes = 9; },
    s => { delete s.board; }, s => { s.board = [s.board[0]]; }, s => { s.board[1].pop(); }, s => { s.board[0][0] = null; },
    s => { s.hands = { P1: 1 }; }, s => { s.decks.P2 = 'x'; }, s => { s.last = { s: 'P1', k: 'play' }; },
    s => { s.last = { s: 'P1', k: 'play', n: 'x', r: 7, c: 0 }; }, s => { s.last = { s: 'P3', k: 'pass' }; },
    s => { s.last = { s: 'P1', k: 'pass', fx: [{ k: 'bomba', r: 0, c: 0, d: 1, n: 'x' }] }; },
  ];
  for (const [index, mutate] of mutations.entries()) {
    const copy = JSON.parse(JSON.stringify(good));
    mutate(copy);
    assert.equal(decodePublicState(copy), null, `mutación ${index}`);
  }
  for (const junk of [null, undefined, 3, 'x', [], {}]) assert.equal(decodePublicState(junk), null);
});

test('la última jugada: una jugada con efectos y un pase se conservan y las claves de Firebase quedan sin vacíos', () => {
  const play = { seat: 'P2', kind: 'play', cardName: 'Gastly', row: 1, col: 3, effects: [{ kind: 'destroy', row: 1, col: 2, delta: -3, name: 'Rattata' }, { kind: 'buff', row: 0, col: 3, delta: 2, name: 'Pidgey' }] };
  const passMove = makeLastMove('P1', null);
  assert.deepEqual(passMove, { seat: 'P1', kind: 'pass', effects: [] });
  const game = createMatch();
  for (const move of [play, passMove]) assert.deepEqual(decodePublicState(throughFirebase(encodePublicState(game, move))).last, move);
});

test('terminar la partida con dos pases se refleja en el estado público', () => {
  const game = createMatch();
  const first = pass(game);
  const finished = pass(first.state).state;
  const decoded = decodePublicState(throughFirebase(encodePublicState(finished, makeLastMove('AI', null))));
  assert.equal(decoded.status, 'finished');
  assert.equal(decoded.consecutivePasses, 2);
  assert.equal(decoded.last.seat, 'P2');
});
