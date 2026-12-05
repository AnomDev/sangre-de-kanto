import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DECK_STORAGE_KEY, MAX_COPIES, addCard, autoComplete, canAdd, canFieldDeck, clearSavedDeck, copiesOf, copyId, curveOf, isDeckComplete, loadSavedDeck, materializeDeck, removeCard, saveDeck, validateDeck } from '../src/game/deckbuilder.ts';
import type { DeckStorage } from '../src/game/deckbuilder.ts';
import { seededRng } from '../src/game/deck.ts';
import { STARTER_COLLECTION } from '../src/game/drops.ts';
import { DECK_COMPOSITION, DECK_SIZE, buildPokemonDeck, pokedexId } from '../src/game/pokemonCards.ts';
import { catalog, randomOwned } from './_util.ts';

const memory = (): DeckStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value), removeItem: (key) => void data.delete(key) };
};

test('la composición es 7 + 5 + 3 = 15 y el máximo son 2 copias', () => {
  assert.deepEqual(DECK_COMPOSITION, { 1: 7, 2: 5, 3: 3 });
  assert.equal(DECK_SIZE, 15);
  assert.equal(MAX_COPIES, 2);
});

test('autoComplete arma siempre un mazo válido con cualquier colección que lo permita (300 colecciones)', () => {
  const rng = seededRng(61);
  for (let index = 0; index < 300; index++) {
    const owned = randomOwned(rng, Math.floor(rng() * 200));
    assert.ok(canFieldDeck(owned, catalog));
    const deck = autoComplete([], catalog, owned);
    assert.equal(deck.length, DECK_SIZE, `colección ${index}`);
    assert.deepEqual(validateDeck(deck, catalog, owned), [], `colección ${index}`);
    for (const id of new Set(deck)) assert.ok(copiesOf(deck, id) <= Math.min(MAX_COPIES, owned[id] ?? 0), `copias de ${id}`);
    assert.deepEqual(curveOf(deck, catalog), DECK_COMPOSITION);
  }
});

test('autoComplete respeta lo que ya hay y no repite si hay alternativas', () => {
  const rng = seededRng(62);
  const owned = randomOwned(rng, 150);
  const start = ['25', '25', '4'].filter((id) => (owned[id] ?? 0) > 0);
  const deck = autoComplete(start, catalog, owned);
  for (const id of start) assert.ok(copiesOf(deck, id) >= copiesOf(start, id));
  assert.equal(deck.length, DECK_SIZE);
  const distinct = new Set(deck).size;
  assert.ok(distinct >= 11, `solo ${distinct} cartas distintas con una colección grande`);
});

test('autoComplete es determinista, rellena cualquier cantidad de huecos (de 1 a 15, quitando cartas al azar) y prefiere cartas fuertes sin romper el mazo (200 colecciones)', () => {
  const rng = seededRng(63);
  for (let index = 0; index < 200; index++) {
    const owned = randomOwned(rng, Math.floor(rng() * 250));
    const full = autoComplete([], catalog, owned);
    assert.deepEqual(autoComplete([], catalog, owned), full, 'mismo resultado con los mismos datos');
    assert.deepEqual(validateDeck(full, catalog, owned), [], `colección ${index}`);
    for (let missing = 1; missing <= DECK_SIZE; missing++) {
      const keep = [...full];
      for (let removed = 0; removed < missing; removed++) keep.splice(Math.floor(rng() * keep.length), 1);
      const partial = keep;
      const filled = autoComplete(partial, catalog, owned);
      assert.equal(filled.length, DECK_SIZE);
      assert.deepEqual(validateDeck(filled, catalog, owned), [], `colección ${index}, faltan ${missing}`);
      for (const id of partial) assert.ok(copiesOf(filled, id) >= copiesOf(partial, id));
    }
    assert.deepEqual(autoComplete(full, catalog, owned), full, 'un mazo completo no cambia');
  }
});

test('autoComplete puede repetir cartas si compensa y no mete más de un handicap legendario', () => {
  const rich = Object.fromEntries(catalog.map((card) => [card.id, 5]));
  const deck = autoComplete([], catalog, rich);
  assert.deepEqual(validateDeck(deck, catalog, rich), []);
  const risky = deck.filter((id) => ['BACKLASH', 'CLEAR_SKY', 'PHOENIX_PACT', 'RESET'].includes(catalog.find((card) => card.id === id)!.ability?.type ?? ''));
  assert.ok(risky.length <= 1, `demasiados handicaps: ${risky.join(',')}`);
  const avg = (ids: readonly string[]): number => ids.reduce((sum, id) => sum + catalog.find((card) => card.id === id)!.power, 0) / ids.length;
  assert.ok(avg(deck) > avg(catalog.map((card) => card.id)), 'el mazo sugerido supera la media de la Pokédex en poder');
});

test('canAdd explica cada bloqueo con su motivo', () => {
  const pikachu = catalog.find((card) => card.id === '25')!;
  const mewtwo = catalog.find((card) => card.id === '150')!;
  const owned = { ...STARTER_COLLECTION, '25': 5 };
  assert.deepEqual(canAdd([], pikachu, catalog, owned), { ok: true });
  const twice = canAdd(['25', '25'], pikachu, catalog, owned);
  assert.ok(!twice.ok && twice.reason === 'MAX_COPIES');
  const unowned = canAdd([], mewtwo, catalog, owned);
  assert.ok(!unowned.ok && unowned.reason === 'NOT_OWNED');
  const stranger = canAdd([], { ...pikachu, id: '9999' }, catalog, owned);
  assert.ok(!stranger.ok && stranger.reason === 'UNKNOWN_CARD');
  const cost1 = catalog.filter((card) => card.cost === 1).slice(0, 7).map((card) => card.id);
  const nextCost1 = catalog.find((card) => card.cost === 1 && !cost1.includes(card.id))!;
  const full = canAdd(cost1, nextCost1, catalog);
  assert.ok(!full.ok && full.reason === 'COST_FULL');
  const deck = autoComplete([], catalog);
  const extra = canAdd(deck, catalog.find((card) => !deck.includes(card.id))!, catalog);
  assert.ok(!extra.ok && (extra.reason === 'DECK_FULL' || extra.reason === 'COST_FULL'));
  for (const result of [twice, unowned, stranger, full, extra]) if (!result.ok) assert.ok(result.message.length > 8 && !/\{\w+\}/.test(result.message));
});

test('addCard y removeCard no modifican el mazo original y se comportan como dice su contrato', () => {
  const pikachu = catalog.find((card) => card.id === '25')!;
  const start: readonly string[] = Object.freeze(['25']) as readonly string[];
  const two = addCard(start, pikachu, catalog);
  assert.deepEqual(two, ['25', '25']);
  assert.equal(addCard(two, pikachu, catalog), two, 'no pasa de 2 copias');
  assert.deepEqual(removeCard(two, '25'), ['25']);
  assert.equal(removeCard(two, '4'), two);
  assert.deepEqual(start, ['25']);
});

test('validateDeck encuentra todos los problemas de un mazo roto', () => {
  assert.ok(validateDeck([], catalog).length > 0);
  assert.ok(validateDeck(['25', '25', '25'], catalog).length > 0);
  assert.ok(validateDeck(['9999'], catalog).length > 0);
  const good = autoComplete([], catalog);
  assert.equal(isDeckComplete(good, catalog), true);
  assert.equal(isDeckComplete(good.slice(1), catalog), false);
  assert.equal(isDeckComplete([...good, '25'], catalog), false);
});

test('materializeDeck da 15 cartas con ids únicos y la segunda copia lleva #2', () => {
  const rng = seededRng(63);
  for (let index = 0; index < 100; index++) {
    const selection = autoComplete([], catalog, randomOwned(rng, 20));
    const cards = materializeDeck(selection, catalog);
    assert.equal(cards.length, DECK_SIZE);
    assert.equal(new Set(cards.map((card) => card.id)).size, DECK_SIZE, 'ids repetidos');
    for (const card of cards) assert.ok(pokedexId(card) !== null);
  }
  assert.equal(copyId('25', 1), '25');
  assert.equal(copyId('25', 2), '25#2');
  assert.throws(() => materializeDeck(['25'], catalog));
});

test('el mazo guardado: se guarda válido, se recupera igual y se descarta si deja de serlo', () => {
  const storage = memory();
  const deck = autoComplete([], catalog);
  assert.equal(saveDeck(deck, catalog, storage), true);
  assert.deepEqual(loadSavedDeck(catalog, storage), deck);
  assert.equal(saveDeck(deck.slice(1), catalog, storage), false, 'no guarda un mazo incompleto');
  const owned: Record<string, number> = {};
  for (const id of deck) owned[id] = 2;
  assert.deepEqual(loadSavedDeck(catalog, storage, owned), deck);
  const missing = { ...owned };
  delete missing[deck[0]];
  assert.equal(loadSavedDeck(catalog, storage, missing), null, 'una carta que ya no tienes invalida el mazo');
  clearSavedDeck(storage);
  assert.equal(loadSavedDeck(catalog, storage), null);
  assert.equal(saveDeck(deck, catalog, null), false);
});

test('mazo guardado corrupto, de otra versión o con almacenamiento roto: se ignora sin errores', () => {
  const storage = memory();
  for (const garbage of ['', '{', 'null', '[]', '{"v":2,"ids":[]}', '{"v":1,"ids":"x"}', '{"v":1,"ids":[1,2,3]}', JSON.stringify({ v: 1, ids: Array(DECK_SIZE).fill('25') })]) {
    storage.data.set(DECK_STORAGE_KEY, garbage);
    assert.equal(loadSavedDeck(catalog, storage), null, garbage.slice(0, 40));
  }
  const broken: DeckStorage = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { throw new Error('x'); } };
  assert.equal(loadSavedDeck(catalog, broken), null);
  assert.equal(saveDeck(autoComplete([], catalog), catalog, broken), false);
  assert.doesNotThrow(() => clearSavedDeck(broken));
});

test('el mazo aleatorio del juego (buildPokemonDeck) también cumple la composición, con y sin pesos', () => {
  const rng = seededRng(64);
  for (let index = 0; index < 100; index++) {
    const deck = buildPokemonDeck(catalog, rng);
    assert.equal(deck.length, DECK_SIZE);
    assert.equal(new Set(deck.map((card) => card.id)).size, DECK_SIZE, 'repetidas');
    const curve: Record<number, number> = {};
    for (const card of deck) curve[card.cost] = (curve[card.cost] ?? 0) + 1;
    assert.deepEqual(curve, DECK_COMPOSITION);
  }
});
