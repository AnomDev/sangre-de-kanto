import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const builder = await import(new URL('../src/game/deckbuilder.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));
const { createMatch, playCard, pass, getLegalMoves } = await import(new URL('../src/game/gameEngine.ts', import.meta.url));

const { pokemonToCard, pokedexId, DECK_COMPOSITION, DECK_SIZE } = pokemon;
const { MAX_COPIES, canAdd, addCard, removeCard, copiesOf, curveOf, validateDeck, isDeckComplete, materializeDeck, autoComplete, loadSavedDeck, saveDeck, clearSavedDeck, copyId, DECK_STORAGE_KEY } = builder;

const collection = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemonToCard);
const ofCost = cost => collection.filter(card => card.cost === cost);
const fakeStorage = (initial = {}) => {
  const data = { ...initial };
  return { data, getItem: key => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = value; }, removeItem: key => { delete data[key]; } };
};

/** Mazo válido con copias dobles: la primera carta de cada coste y la segunda de los costes 1 y 2 van por duplicado. */
function validSelection() {
  const ids = [];
  const shape = { 1: [2, 2, 1, 1, 1], 2: [2, 2, 1], 3: [2, 1] };
  for (const [cost, copies] of Object.entries(shape)) copies.forEach((count, index) => { for (let copy = 0; copy < count; copy++) ids.push(ofCost(Number(cost))[index].id); });
  return ids;
}

test('el máximo es de 2 copias iguales: la tercera se rechaza con su motivo y no cambia el mazo', () => {
  assert.equal(MAX_COPIES, 2);
  const [pikachu] = ofCost(1);
  let selection = [];
  assert.equal(canAdd(selection, pikachu, collection).ok, true);
  selection = addCard(selection, pikachu, collection);
  selection = addCard(selection, pikachu, collection);
  assert.deepEqual(selection, [pikachu.id, pikachu.id]);
  const third = canAdd(selection, pikachu, collection);
  assert.equal(third.ok, false);
  assert.equal(third.reason, 'MAX_COPIES');
  assert.match(third.message, /2 copias/);
  assert.equal(addCard(selection, pikachu, collection), selection, 'devuelve el mismo mazo, sin cambios');
  assert.equal(copiesOf(selection, pikachu.id), 2);
});

test('quitar una copia deja la otra y quitar de un mazo que no la lleva no hace nada', () => {
  const [one, two] = ofCost(1);
  const selection = [one.id, two.id, one.id];
  const less = removeCard(selection, one.id);
  assert.equal(less.length, 2);
  assert.equal(copiesOf(less, one.id), 1);
  assert.equal(copiesOf(less, two.id), 1);
  assert.equal(removeCard(selection, ofCost(2)[0].id), selection);
  assert.deepEqual(removeCard([], one.id), []);
});

test('la curva 7/5/3 también limita: no se añade una carta de un coste ya completo ni se pasa de 15', () => {
  let selection = [];
  const ones = ofCost(1);
  for (let index = 0; index < 4; index++) for (let copy = 0; copy < 2; copy++) selection = addCard(selection, ones[index], collection);
  assert.equal(curveOf(selection, collection)[1], 7, '8 intentos, 7 entran');
  const blocked = canAdd(selection, ones[5], collection);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'COST_FULL');
  assert.equal(canAdd(selection, ofCost(2)[0], collection).ok, true);
  const unknown = canAdd([], { id: '999', name: 'Missingno', cost: 1 }, collection);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.reason, 'UNKNOWN_CARD');
});

test('validateDeck detecta cartas desconocidas, copias de más y curva rota; un mazo bien armado no tiene problemas', () => {
  const selection = validSelection();
  assert.equal(selection.length, DECK_SIZE);
  assert.deepEqual(validateDeck(selection, collection), []);
  assert.equal(isDeckComplete(selection, collection), true);
  assert.ok(selection.some(id => copiesOf(selection, id) === MAX_COPIES), 'el mazo de prueba lleva copias dobles');

  assert.ok(validateDeck([...selection, selection[0]], collection).length > 0, 'una carta de más');
  const tooMany = [selection[0], selection[0], selection[0], ...selection.slice(3)];
  assert.ok(validateDeck(tooMany, collection).some(text => /más de 2 copias/.test(text)));
  assert.ok(validateDeck(selection.slice(1), collection).some(text => /Faltan 1 cartas de coste/.test(text)));
  assert.ok(validateDeck([...selection.slice(1), '999'], collection).some(text => /no están en la colección/.test(text)));
  assert.ok(validateDeck([], collection).length === 3);
});

test('materializeDeck rechaza los mazos no válidos y numera las copias para que el motor las distinga', () => {
  assert.throws(() => materializeDeck([], collection), /Mazo no válido/);
  assert.throws(() => materializeDeck([ofCost(1)[0].id, ofCost(1)[0].id, ofCost(1)[0].id], collection), /Mazo no válido/);

  const selection = validSelection();
  const deck = materializeDeck(selection, collection);
  assert.equal(deck.length, DECK_SIZE);
  assert.equal(new Set(deck.map(card => card.id)).size, DECK_SIZE, 'ids únicos: el motor no admite cartas repetidas');
  const doubled = selection.find(id => copiesOf(selection, id) === 2);
  const copies = deck.filter(card => pokedexId(card) === Number(doubled));
  assert.equal(copies.length, 2);
  assert.deepEqual(copies.map(card => card.id), [doubled, copyId(doubled, 2)]);
  assert.equal(copyId(doubled, 2), `${doubled}#2`);
  assert.equal(copies[0].name, copies[1].name);
  assert.deepEqual(copies[0].influencePattern, copies[1].influencePattern);
  assert.equal(copies[0].power, copies[1].power);
  assert.equal(pokedexId(copies[1]), Number(doubled), 'la imagen sigue siendo la del Pokémon');
  assert.deepEqual(DECK_COMPOSITION, { 1: 7, 2: 5, 3: 3 });
  assert.deepEqual(curveOf(selection, collection), { 1: 7, 2: 5, 3: 3 });
});

test('una partida con un mazo con copias dobles se juega entera: las dos copias pueden estar en la mano y se juegan por separado', () => {
  const deck = materializeDeck(validSelection(), collection);
  const rival = materializeDeck(autoComplete([], collection, seededRng(5)), collection);
  let seenBoth = false;
  for (let seed = 1; seed <= 60; seed++) {
    let state = createMatch({ rng: seededRng(seed), decks: { P1: deck, AI: rival } });
    const doubled = deck.filter(card => card.id.includes('#')).map(card => card.id.split('#')[0]);
    for (const base of doubled) {
      const inHand = state.hands.P1.filter(card => card.id === base || card.id === `${base}#2`);
      if (inHand.length === 2) {
        seenBoth = true;
        const first = getLegalMoves(state).find(move => move.cardId === inHand[0].id);
        if (first) {
          const played = playCard(state, first.cardId, first.row, first.col);
          assert.equal(played.ok, true);
          assert.equal(played.state.hands.P1.filter(card => card.id === inHand[1].id).length, 1, 'jugar una copia deja la otra en la mano');
        }
      }
    }
    for (let turn = 0; turn < 80 && state.status === 'playing'; turn++) {
      const moves = getLegalMoves(state);
      const next = moves.length === 0 ? null : moves[(seed + turn) % moves.length];
      const result = next === null ? pass(state) : playCard(state, next.cardId, next.row, next.col);
      assert.equal(result.ok, true);
      state = result.state;
    }
    assert.equal(state.status, 'finished');
  }
  assert.ok(seenBoth, 'en alguna partida salen las dos copias en la mano inicial');
});

test('autoComplete respeta la curva y el máximo de copias, conserva lo elegido y prefiere cartas distintas', () => {
  const start = [ofCost(1)[0].id, ofCost(1)[0].id, ofCost(3)[0].id];
  for (let seed = 1; seed <= 40; seed++) {
    const full = autoComplete(start, collection, seededRng(seed));
    assert.deepEqual(validateDeck(full, collection), [], `semilla ${seed}`);
    assert.equal(full.length, DECK_SIZE);
    assert.equal(copiesOf(full, ofCost(1)[0].id), 2, 'no pasa de 2 copias');
    assert.ok(start.every(id => full.includes(id)), 'conserva las cartas elegidas');
    assert.equal(new Set(full).size, DECK_SIZE - 1, 'solo repite lo que ya estaba repetido');
  }
  const same = autoComplete([], collection, seededRng(9));
  assert.deepEqual(autoComplete([], collection, seededRng(9)), same, 'reproducible con semilla');
  assert.equal(autoComplete(validSelection(), collection).length, DECK_SIZE, 'un mazo completo no cambia');
  assert.deepEqual(autoComplete(validSelection(), collection), validSelection());
});

test('con colecciones pequeñas autoComplete repite hasta 2 copias en vez de romper la curva, y se detiene si no hay más', () => {
  const small = [...ofCost(1).slice(0, 4), ...ofCost(2).slice(0, 3), ...ofCost(3).slice(0, 2)];
  const full = autoComplete([], small, seededRng(3));
  assert.deepEqual(validateDeck(full, small), [], 'con 4, 3 y 2 cartas por coste se puede llegar a 8, 6 y 4 con copias dobles');
  assert.ok(Object.values(Object.fromEntries([...new Set(full)].map(id => [id, copiesOf(full, id)]))).every(count => count <= MAX_COPIES));
  const tiny = [...ofCost(1).slice(0, 2), ...ofCost(2).slice(0, 2), ...ofCost(3).slice(0, 1)];
  const partial = autoComplete([], tiny, seededRng(3));
  assert.ok(partial.length < DECK_SIZE);
  assert.ok(validateDeck(partial, tiny).length > 0);
});

test('guardar y cargar el mazo: ida y vuelta, y se descarta lo manipulado, incompleto, con copias de más o de otra colección', () => {
  const storage = fakeStorage();
  const selection = validSelection();
  assert.equal(loadSavedDeck(collection, storage), null, 'sin nada guardado');
  assert.equal(saveDeck(selection, collection, storage), true);
  assert.deepEqual(loadSavedDeck(collection, storage), selection);

  assert.equal(saveDeck(selection.slice(1), collection, fakeStorage()), false, 'no guarda mazos incompletos');
  const unsaved = fakeStorage();
  assert.equal(saveDeck([selection[0], selection[0], selection[0], ...selection.slice(3)], collection, unsaved), false, 'ni con 3 copias');
  assert.deepEqual(unsaved.data, {});

  const bad = [
    'no es json',
    JSON.stringify({ v: 2, ids: selection }),
    JSON.stringify({ v: 1, ids: selection.slice(1) }),
    JSON.stringify({ v: 1, ids: [selection[0], selection[0], selection[0], ...selection.slice(3)] }),
    JSON.stringify({ v: 1, ids: [...selection.slice(1), '999'] }),
    JSON.stringify({ v: 1, ids: [...selection.slice(1), 5] }),
    JSON.stringify({ v: 1, ids: 'abc' }),
    JSON.stringify(null),
    JSON.stringify([1, 2, 3]),
  ];
  for (const raw of bad) assert.equal(loadSavedDeck(collection, fakeStorage({ [DECK_STORAGE_KEY]: raw })), null, raw);

  assert.equal(loadSavedDeck(collection, null), null);
  assert.equal(saveDeck(selection, collection, null), false);
  const broken = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('lleno'); }, removeItem: () => { throw new Error('bloqueado'); } };
  assert.equal(loadSavedDeck(collection, broken), null);
  assert.equal(saveDeck(selection, collection, broken), false);
  assert.doesNotThrow(() => clearSavedDeck(broken));

  clearSavedDeck(storage);
  assert.equal(loadSavedDeck(collection, storage), null);
  assert.deepEqual(storage.data, {});
});

test('pokedexId entiende las copias numeradas y sigue rechazando ids que no son de la Pokédex', () => {
  assert.equal(pokedexId({ id: '25' }), 25);
  assert.equal(pokedexId({ id: '25#2' }), 25);
  assert.equal(pokedexId({ id: '151#2' }), 151);
  assert.equal(pokedexId({ id: 'c15' }), null);
  assert.equal(pokedexId({ id: '25#' }), null);
  assert.equal(pokedexId({ id: '#2' }), null);
  assert.equal(pokedexId({ id: '1234' }), null);
});
