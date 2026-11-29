import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applyUpdate, checkWrite } from './fixtures/rules-engine.mjs';

const base = '../src/game/';
const { pokemonToCard } = await import(new URL(`${base}pokemonCards.ts`, import.meta.url));
const collectionModule = await import(new URL(`${base}collection.ts`, import.meta.url));
const deckbuilder = await import(new URL(`${base}deckbuilder.ts`, import.meta.url));
const { rollDrop, STARTER_COLLECTION } = await import(new URL(`${base}drops.ts`, import.meta.url));
const { toCloud, fromCloud } = await import(new URL(`${base}cloudCollection.ts`, import.meta.url));
const { seededRng } = await import(new URL(`${base}deck.ts`, import.meta.url));
const { firebaseValue } = await import('./fixtures/fake-cloud.mjs');
const rules = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));

const { MAX_OWNED_COPIES, initialCollection, claimReward, parseCollection, saveCollection } = collectionModule;
const { MAX_COPIES, canAdd, addCard, validateDeck, materializeDeck, autoComplete, copyLimit, copiesOf, canFieldDeck } = deckbuilder;

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemonToCard);
const byId = id => catalog.find(card => card.id === String(id));
const memory = () => { const data = {}; return { data, getItem: key => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = value; } }; };

/** Una colección con muchas copias de varias cartas, como la de quien lleva mucho jugando. */
const rich = { ...STARTER_COLLECTION, 1: 7, 4: 3, 25: 12, 13: 5, 150: 40 };

test('la colección guarda y recupera cualquier número de copias, hasta el tope técnico', () => {
  assert.equal(MAX_OWNED_COPIES, 99);
  const storage = memory();
  const state = { ...initialCollection(), owned: rich };
  assert.equal(saveCollection(state, storage), true);
  const back = parseCollection(storage.data[collectionModule.COLLECTION_STORAGE_KEY], catalog);
  assert.deepEqual(back.owned, rich, 'las 7, 12 y 40 copias sobreviven al guardado');
  const full = { ...initialCollection(), owned: { ...rich, 25: MAX_OWNED_COPIES } };
  saveCollection(full, storage);
  assert.equal(parseCollection(storage.data[collectionModule.COLLECTION_STORAGE_KEY], catalog).owned[25], 99);
  const over = JSON.stringify({ v: 1, owned: { ...rich, 25: 100 }, pity: { uncommon: 0, rare: 0 }, online: { day: '', drops: 0 }, claimed: [] });
  assert.equal(parseCollection(over, catalog), null, 'más del tope técnico se rechaza como dato corrupto');
});

test('la colección con muchas copias viaja intacta a la nube de la cuenta y vuelve', () => {
  const state = { ...initialCollection(), owned: rich };
  const back = fromCloud(firebaseValue(toCloud(state)), catalog);
  assert.deepEqual(back.owned, rich);
});

test('los premios dan copias sin límite de 2: con el tiempo se acumulan más de dos de la misma carta', () => {
  const rng = seededRng(11);
  let state = initialCollection();
  for (let win = 0; win < 300; win++) state = claimReward(state, catalog, { key: `w${win}`, mode: 'ai', outcome: 'win' }, { rng, today: '2026-01-01' }).state;
  const most = Math.max(...Object.values(state.owned));
  assert.ok(most > MAX_COPIES, `la carta con más copias tiene ${most}`);
  assert.ok(Object.values(state.owned).filter(copies => copies > MAX_COPIES).length >= 5, 'varias cartas pasan de 2 copias');
  assert.ok(Object.values(state.owned).every(copies => copies <= MAX_OWNED_COPIES));
  const stored = memory();
  saveCollection(state, stored);
  assert.deepEqual(parseCollection(stored.data[collectionModule.COLLECTION_STORAGE_KEY], catalog).owned, state.owned, 'y esa colección se guarda y se vuelve a leer');
});

test('rollDrop sigue pudiendo dar una carta de la que ya tienes más de dos copias (no filtra las repetidas)', () => {
  const owned = Object.fromEntries(catalog.map(card => [card.id, 5]));
  const rolled = rollDrop(catalog, owned, { uncommon: 0, rare: 0 }, seededRng(3));
  assert.ok(rolled !== null && owned[rolled.card.id] === 5);
});

test('al llegar al tope técnico de 99 un premio no lo sobrepasa (la colección seguiría pudiendo leerse)', () => {
  const owned = Object.fromEntries(catalog.map(card => [card.id, MAX_OWNED_COPIES]));
  const state = { ...initialCollection(), owned };
  const result = claimReward(state, catalog, { key: 'tope', mode: 'ai', outcome: 'win' }, { rng: seededRng(1), today: '2026-01-01' });
  assert.equal(result.reward.kind, 'card');
  assert.equal(result.reward.drop.copies, MAX_OWNED_COPIES);
  assert.ok(Object.values(result.state.owned).every(copies => copies <= MAX_OWNED_COPIES));
  const stored = memory();
  saveCollection(result.state, stored);
  assert.notEqual(parseCollection(stored.data[collectionModule.COLLECTION_STORAGE_KEY], catalog), null, 'sigue siendo una colección válida');
});

test('el mazo, en cambio, nunca lleva más de 2 copias aunque tengas muchas', () => {
  assert.equal(MAX_COPIES, 2);
  assert.equal(copyLimit('25', rich), 2, 'tienes 12 Pikachu y caben 2');
  assert.equal(copyLimit('1', rich), 2);
  assert.equal(copyLimit('150', rich), 2);
  assert.equal(copyLimit('21', rich), 1, 'con una sola copia, solo cabe una');
  let deck = [];
  deck = addCard(deck, byId(25), catalog, rich);
  deck = addCard(deck, byId(25), catalog, rich);
  const third = canAdd(deck, byId(25), catalog, rich);
  assert.equal(third.ok, false);
  assert.equal(third.reason, 'MAX_COPIES');
  assert.match(third.message, /Solo puedes llevar 2 copias de Pikachu/);
  assert.equal(addCard(deck, byId(25), catalog, rich), deck, 'la tercera no entra');
  assert.equal(copiesOf(deck, '25'), 2);
});

test('un mazo con tres copias no es válido aunque las tengas, y el mazo aleatorio nunca las repite de más', () => {
  const ids = ['25', '25', '25', ...catalog.filter(card => card.cost === 1 && !['25'].includes(card.id)).slice(0, 4).map(card => card.id)];
  const problems = validateDeck(ids, catalog, rich);
  assert.ok(problems.some(problem => /Pikachu lleva más de 2 copias/.test(problem)), problems.join(' | '));
  const owned = Object.fromEntries(catalog.map(card => [card.id, 9]));
  for (let seed = 1; seed <= 25; seed++) {
    const auto = autoComplete([], catalog, seededRng(seed), owned);
    assert.equal(auto.length, 15);
    assert.ok(auto.every(id => copiesOf(auto, id) <= MAX_COPIES), 'con 9 copias de todo, el aleatorio sigue respetando las 2');
    assert.deepEqual(validateDeck(auto, catalog, owned), []);
    assert.equal(new Set(materializeDeck(auto, catalog, owned).map(card => card.id)).size, 15, 'las copias se distinguen por id (#2)');
  }
});

test('con muchas copias en la colección el mazo se puede armar igual y la curva 7/5/3 no cambia', () => {
  assert.equal(canFieldDeck(rich, catalog), true);
  const poorButRepeated = { ...Object.fromEntries(Object.entries(STARTER_COLLECTION).map(([id]) => [id, 50])) };
  assert.equal(canFieldDeck(poorButRepeated, catalog), true, 'tener 50 copias de las mismas cartas no aporta cartas distintas, pero las iniciales ya bastan');
  const onlyTwoKinds = { 25: 99, 4: 99 };
  assert.equal(canFieldDeck(onlyTwoKinds, catalog), false, 'las copias de más no sustituyen a las cartas distintas que pide el mazo');
});

test('las reglas de Firebase aceptan hasta 99 copias en la cuenta y las apuestas con más de 2 copias', async () => {
  const uid = 'Xk3Lq9ZmP2aVbN7cRt5YhWd8EfG1';
  const node = owned => { const wire = toCloud({ ...initialCollection(), owned }); return JSON.parse(JSON.stringify({ owned: wire.owned, meta: wire.meta, at: 1 })); };
  const auth = { uid };
  assert.equal(checkWrite(rules, {}, `users/${uid}`, node(rich), auth).ok, true, 'rica en copias');
  assert.equal(checkWrite(rules, {}, `users/${uid}`, node({ ...rich, 25: 99 }), auth).ok, true, '99 copias');
  assert.equal(checkWrite(rules, {}, `users/${uid}`, node({ ...rich, 25: 100 }), auth).ok, false, '100 copias no');
  const db = applyUpdate({}, { [`users/${uid}`]: node(rich) });
  const room = { status: 'waiting', hostId: 'p' + uid.toLowerCase().replace(/[^a-z0-9]/g, ''), gameState: { started: false }, updatedAt: 1 };
  const withRoom = checkWrite(rules, db, 'rooms/KNT42', room, auth);
  assert.equal(withRoom.ok, true);
  assert.equal(checkWrite(rules, withRoom.root, `rooms/KNT42/stakes/${room.hostId}`, { 25: 12, 1: 7 }, auth).ok, true, 'poner en juego 12 Pikachu y 7 Bulbasaur, que se tienen');
  assert.equal(checkWrite(rules, withRoom.root, `rooms/KNT42/stakes/${room.hostId}`, { 25: 13 }, auth).ok, false, 'pero no más de las que se tienen');
});
