import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_META_LENGTH, fingerprint, fromCloud, toCloud } from '../src/game/cloudCollection.ts';
import { initialCollection, loadCollection, parseCollection, saveCollection } from '../src/game/collection.ts';
import type { CollectionState, CollectionStorage } from '../src/game/collection.ts';
import { autoComplete, validateDeck } from '../src/game/deckbuilder.ts';
import { EMPTY_BOOK, MAX_DECKS, MAX_DECK_NAME, activeDeckCards, addDeck, canCreateDeck, cleanDeckName, deckBookFields, deckHealth, defaultDeckName, findDeck, newDeckId, parseDeckBook, removeDeck, renameDeck, setActiveDeck, setDeckCards } from '../src/game/decks.ts';
import type { DeckBook, SavedDeck } from '../src/game/decks.ts';
import { seededRng } from '../src/game/deck.ts';
import { STARTER_COLLECTION } from '../src/game/drops.ts';
import { DECK_SIZE } from '../src/game/pokemonCards.ts';
import { catalog, randomOwned } from './_util.ts';

const memory = (): CollectionStorage => {
  const data = new Map<string, string>();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
};
const known = new Set(catalog.map((card) => card.id));
const fullDeck = autoComplete([], catalog, STARTER_COLLECTION);

function fullBook(count: number): DeckBook {
  let book: DeckBook = EMPTY_BOOK;
  for (let index = 0; index < count; index++) {
    const created = addDeck(book, fullDeck);
    assert.ok(created !== null);
    book = created.book;
  }
  return book;
}

test('MAZOS: el máximo es 5, el sexto no se crea y borrar uno libera el hueco', () => {
  assert.equal(MAX_DECKS, 5);
  let book = fullBook(5);
  assert.equal(book.decks.length, 5);
  assert.equal(canCreateDeck(book), false);
  assert.equal(addDeck(book), null);
  book = removeDeck(book, '3');
  assert.equal(book.decks.length, 4);
  assert.equal(canCreateDeck(book), true);
  const again = addDeck(book);
  assert.ok(again !== null);
  assert.equal(again.id, '3', 'el id libre más pequeño se reutiliza');
  assert.equal(new Set(again.book.decks.map((deck) => deck.id)).size, 5);
});

test('MAZOS: los nombres por defecto no se repiten y el nombre se limpia', () => {
  const names = fullBook(5).decks.map((deck) => deck.name);
  assert.equal(new Set(names.map((name) => name.toLowerCase())).size, 5);
  assert.equal(defaultDeckName([{ id: '1', name: 'Mazo 1', cards: [] }]), 'Mazo 2');
  assert.equal(defaultDeckName([{ id: '1', name: 'mazo 1', cards: [] }, { id: '2', name: 'Mazo 2', cards: [] }]), 'Mazo 3');
  assert.equal(cleanDeckName('  Mi   mazo\u0007 fuerte  '), 'Mi mazo fuerte');
  assert.equal(cleanDeckName('x'.repeat(50)).length, MAX_DECK_NAME);
  assert.equal(cleanDeckName('   \n\t '), '');
  assert.equal(newDeckId([{ id: '1', name: 'a', cards: [] }, { id: '2', name: 'b', cards: [] }]), '3');
});

test('MAZOS: borrar el mazo en uso deja la partida sin mazo propio; borrar otro no lo toca', () => {
  let book = setActiveDeck(fullBook(3), '2');
  assert.equal(book.activeId, '2');
  book = removeDeck(book, '1');
  assert.equal(book.activeId, '2');
  book = removeDeck(book, '2');
  assert.equal(book.activeId, null);
  assert.equal(book.decks.length, 1);
  assert.equal(activeDeckCards(book, catalog, STARTER_COLLECTION), null);
  assert.equal(setActiveDeck(book, '99'), book, 'un id que no existe se ignora');
  assert.equal(setActiveDeck(book, '3').activeId, '3');
});

test('MAZOS: renombrar y cambiar cartas solo toca el mazo indicado y no muta el original', () => {
  const book = fullBook(2);
  const frozen = JSON.stringify(book);
  const renamed = renameDeck(book, '2', 'Fuego');
  assert.equal(findDeck(renamed, '2')?.name, 'Fuego');
  assert.equal(findDeck(renamed, '1')?.name, book.decks[0].name);
  const emptied = setDeckCards(renamed, '1', []);
  assert.equal(findDeck(emptied, '1')?.cards.length, 0);
  assert.equal(findDeck(emptied, '2')?.cards.length, DECK_SIZE);
  assert.equal(JSON.stringify(book), frozen);
});

test('MAZOS: solo se juega con el mazo en uso si está completo y es válido con lo que tienes ahora', () => {
  let book = setActiveDeck(fullBook(1), '1');
  assert.deepEqual(activeDeckCards(book, catalog, STARTER_COLLECTION), fullDeck);
  assert.equal(deckHealth(fullDeck, catalog, STARTER_COLLECTION), 'complete');
  const partial = fullDeck.slice(0, 10);
  assert.equal(deckHealth(partial, catalog, STARTER_COLLECTION), 'incomplete');
  book = setDeckCards(book, '1', partial);
  assert.equal(activeDeckCards(book, catalog, STARTER_COLLECTION), null, 'incompleto: se juega con uno aleatorio');
  const gone = { ...STARTER_COLLECTION };
  delete gone[fullDeck[0]];
  assert.equal(deckHealth(fullDeck, catalog, gone), 'invalid', 'ya no tienes una de sus cartas');
  assert.equal(activeDeckCards(setActiveDeck(setDeckCards(book, '1', fullDeck), '1'), catalog, gone), null);
});

test('MAZOS: se guardan y se cargan en el navegador y en la nube sin perder nada (20 colecciones)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = seededRng(seed);
    const owned = randomOwned(rng, 120);
    let book: DeckBook = EMPTY_BOOK;
    for (let index = 0; index < 1 + (seed % MAX_DECKS); index++) {
      const cards = index % 2 === 0 ? autoComplete([], catalog, owned) : autoComplete([], catalog, owned).slice(0, 4 + index);
      const created = addDeck(book, cards);
      assert.ok(created !== null);
      book = renameDeck(created.book, created.id, `Equipo ${index + 1} ñ`);
    }
    book = setActiveDeck(book, book.decks[0].id);
    const state: CollectionState = { ...initialCollection(), owned, decks: book.decks, activeDeck: book.activeId as string };
    const storage = memory();
    assert.equal(saveCollection(state, storage), true);
    const local = loadCollection(catalog, storage);
    assert.deepEqual(local.decks, state.decks, `navegador, semilla ${seed}`);
    assert.equal(local.activeDeck, state.activeDeck);
    const cloud = fromCloud(toCloud(state), catalog);
    assert.ok(cloud !== null);
    assert.deepEqual(cloud.decks, state.decks, `nube, semilla ${seed}`);
    assert.equal(cloud.activeDeck, state.activeDeck);
    assert.equal(fingerprint(cloud), fingerprint(state));
    assert.ok(toCloud(state).meta.length <= MAX_META_LENGTH);
  }
});

test('MAZOS: cambiar un mazo cambia la huella (para que se suba a la nube) y sin mazos no se guarda nada', () => {
  const base: CollectionState = { ...initialCollection(), owned: STARTER_COLLECTION };
  assert.deepEqual(deckBookFields(EMPTY_BOOK), {});
  assert.equal('decks' in JSON.parse(toCloud(base).meta), false);
  const book = setActiveDeck(fullBook(2), '1');
  const withDecks: CollectionState = { ...base, decks: book.decks, activeDeck: '1' };
  assert.notEqual(fingerprint(withDecks), fingerprint(base));
  assert.notEqual(fingerprint({ ...withDecks, activeDeck: '2' }), fingerprint(withDecks));
  assert.notEqual(fingerprint({ ...withDecks, decks: renameDeck(book, '1', 'Otro').decks }), fingerprint(withDecks));
});

test('MAZOS: el mazo único de antes se convierte en «Mazo 1», el que se usa, tanto en el navegador como en la nube', () => {
  const legacy = JSON.stringify({ v: 1, owned: STARTER_COLLECTION, pity: { uncommon: 0, rare: 0 }, online: { day: '2026-01-01', drops: 0 }, claimed: [], deck: fullDeck });
  const local = parseCollection(legacy, catalog);
  assert.ok(local !== null);
  assert.equal(local.decks?.length, 1);
  assert.equal(local.decks?.[0].name, 'Mazo 1');
  assert.deepEqual(local.decks?.[0].cards, fullDeck);
  assert.equal(local.activeDeck, local.decks?.[0].id);
  const meta = JSON.stringify({ pity: { uncommon: 0, rare: 0 }, online: { day: '2026-01-01', drops: 0 }, claimed: [], deck: fullDeck });
  const cloud = fromCloud({ owned: STARTER_COLLECTION, meta }, catalog);
  assert.ok(cloud !== null);
  assert.deepEqual(cloud.decks, local.decks);
  assert.equal(cloud.activeDeck, local.activeDeck);
  const both = JSON.stringify({ v: 1, owned: STARTER_COLLECTION, pity: { uncommon: 0, rare: 0 }, online: { day: '2026-01-01', drops: 0 }, claimed: [], deck: fullDeck, decks: [{ id: 'a', name: 'Nuevo', cards: [] }], activeDeck: 'a' });
  const parsed = parseCollection(both, catalog);
  assert.deepEqual(parsed?.decks?.map((deck) => deck.name), ['Nuevo'], 'si ya hay mazos nuevos, el antiguo se ignora');
});

test('MAZOS: datos manipulados o rotos se limpian sin lanzar errores', () => {
  const card = fullDeck[0];
  const messy: unknown = [
    { id: '1', name: '  Bueno  ', cards: [card, card] },
    { id: '1', name: 'Id repetido', cards: [] },
    { id: 'con espacios', name: 'Id malo', cards: [] },
    { id: '2', name: 'Carta inexistente', cards: ['99999'] },
    { id: '3', name: 'Demasiadas', cards: Array.from({ length: DECK_SIZE + 1 }, () => card) },
    { id: '4', name: 7, cards: [card] },
    'no soy un mazo',
    null,
    { id: '5', name: 'Cinco', cards: [] },
    { id: '6', name: 'Seis', cards: [] },
    { id: '7', name: 'Siete', cards: [] },
    { id: '8', name: 'Ocho', cards: [] },
    { id: '9', name: 'Nueve', cards: [] },
  ];
  const book = parseDeckBook(messy, 'zzz', undefined, known);
  assert.ok(book.decks.length <= MAX_DECKS);
  assert.equal(book.decks[0].name, 'Bueno');
  assert.deepEqual(book.decks.map((deck) => deck.id), ['1', '4', '5', '6', '7']);
  assert.equal(book.decks[1].name, 'Mazo 1', 'un nombre que no es texto recibe uno por defecto');
  assert.equal(book.activeId, null, 'el mazo en uso tiene que existir');
  assert.equal(parseDeckBook(messy, '5', undefined, known).activeId, '5');
  assert.deepEqual(parseDeckBook('basura', 1, 7, known), EMPTY_BOOK);
  assert.deepEqual(parseDeckBook(undefined, undefined, ['25'], known), EMPTY_BOOK, 'un mazo antiguo de otro tamaño no se aprovecha');
  for (const raw of ['{', '[]', '"x"', 'null', JSON.stringify({ v: 1, owned: {}, pity: {}, online: {}, decks: 'x' })]) assert.doesNotThrow(() => parseCollection(raw, catalog));
});

test('MAZOS: cinco mazos completos con nombre largo caben de sobra en lo que acepta la nube', () => {
  const rng = seededRng(7);
  const owned = randomOwned(rng, 200);
  let book: DeckBook = EMPTY_BOOK;
  for (let index = 0; index < MAX_DECKS; index++) {
    const created = addDeck(book, autoComplete([], catalog, owned));
    assert.ok(created !== null);
    book = renameDeck(created.book, created.id, 'ñ'.repeat(MAX_DECK_NAME));
  }
  const state: CollectionState = { ...initialCollection(), owned, decks: book.decks, activeDeck: '1' };
  const meta = toCloud(state).meta;
  assert.ok(meta.length < 2500, `los mazos ocupan demasiado: ${meta.length}`);
  assert.ok(meta.length <= MAX_META_LENGTH);
  const loaded = fromCloud(toCloud(state), catalog);
  assert.equal(loaded?.decks?.length, MAX_DECKS);
  for (const deck of (loaded?.decks ?? []) as readonly SavedDeck[]) assert.deepEqual(validateDeck(deck.cards, catalog, owned), []);
});
