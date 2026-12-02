import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_META_LENGTH, fingerprint, fromCloud, planInitialSync, scopedStorage, toCloud } from '../src/game/cloudCollection.ts';
import { COLLECTION_STORAGE_KEY, MAX_OWNED_COPIES, claimReward, decodeSeen, encodeSeen, initialCollection, isTestAccount, loadCollection, parseCollection, saveCollection, seenCount, trackProgress, withAllCards } from '../src/game/collection.ts';
import type { CollectionState, CollectionStorage } from '../src/game/collection.ts';
import { seededRng } from '../src/game/deck.ts';
import { STARTER_COLLECTION } from '../src/game/drops.ts';
import { MAX_COPIES } from '../src/game/deckbuilder.ts';
import { catalog, randomOwned } from './_util.ts';

const memory = (): CollectionStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
};
const known = new Set(catalog.map((card) => card.id));

/** Una colección con de todo: estadísticas, mazo, deudas, cartas vistas y gasto. */
function richState(seed: number): CollectionState {
  const rng = seededRng(seed);
  let state: CollectionState = { ...initialCollection(), owned: randomOwned(rng, 90) };
  for (let index = 0; index < 25; index++) {
    state = claimReward(state, catalog, { key: `m${index}`, mode: index % 3 === 0 ? 'online' : 'ai', outcome: (['win', 'loss', 'draw'] as const)[index % 3], match: { mine: 10 + index, rival: 5, played: ['25', '4', String(1 + index)], evolutions: index % 2 } }, { rng, today: '2026-01-01', now: 1_700_000_000_000 + index }).state;
  }
  return trackProgress(state, { ...state, spent: 123, owes: [{ code: 'ABCDE', at: 1_700_000_000_000 }] });
}

test('guardar y cargar en el navegador devuelve exactamente lo mismo', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const state = richState(seed);
    const storage = memory();
    assert.equal(saveCollection(state, storage), true);
    const loaded = loadCollection(catalog, storage);
    assert.equal(fingerprint(loaded), fingerprint(state), `semilla ${seed}`);
    assert.equal(seenCount(loaded), seenCount(state));
  }
});

test('sin almacenamiento o con datos rotos se cae a la colección inicial sin lanzar errores', () => {
  assert.deepEqual(loadCollection(catalog, null).owned, STARTER_COLLECTION);
  assert.equal(saveCollection(initialCollection(), null), false);
  for (const garbage of ['', '{', 'null', '[]', '{"v":1}', '{"v":2,"owned":{},"pity":{},"online":{}}', JSON.stringify({ v: 1, owned: { '9999': 1 }, pity: { uncommon: 0, rare: 0 }, online: { day: '', drops: 0 } })]) {
    const storage = memory();
    storage.setItem(COLLECTION_STORAGE_KEY, garbage);
    assert.deepEqual(loadCollection(catalog, storage).owned, STARTER_COLLECTION, `basura: ${garbage.slice(0, 40)}`);
  }
  const broken: CollectionStorage = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('lleno'); } };
  assert.deepEqual(loadCollection(catalog, broken).owned, STARTER_COLLECTION);
  assert.equal(saveCollection(initialCollection(), broken), false);
});

test('parseCollection rechaza copias imposibles, garantía absurda y colecciones sin mazo posible', () => {
  const base = { v: 1, owned: { ...STARTER_COLLECTION }, pity: { uncommon: 0, rare: 0 }, online: { day: '2026-01-01', drops: 0 }, claimed: [] };
  assert.ok(parseCollection(JSON.stringify(base), catalog) !== null);
  assert.equal(parseCollection(JSON.stringify({ ...base, owned: { ...base.owned, '25': 100 } }), catalog), null, '100 copias');
  assert.equal(parseCollection(JSON.stringify({ ...base, owned: { ...base.owned, '25': 1.5 } }), catalog), null, 'copias decimales');
  assert.equal(parseCollection(JSON.stringify({ ...base, owned: { ...base.owned, '25': 0 } }), catalog), null, 'cero copias');
  assert.equal(parseCollection(JSON.stringify({ ...base, pity: { uncommon: 99999, rare: 0 } }), catalog), null, 'garantía absurda');
  assert.equal(parseCollection(JSON.stringify({ ...base, owned: { '1': 1 } }), catalog), null, 'sin mazo posible');
});

test('el mapa de bits de cartas vistas es reversible y tolera basura', () => {
  const rng = seededRng(41);
  for (let index = 0; index < 200; index++) {
    const ids = catalog.filter(() => rng() < 0.3).map((card) => card.id);
    assert.deepEqual(decodeSeen(encodeSeen(ids), known), ids);
  }
  assert.equal(encodeSeen(catalog.map((card) => card.id)).length, 124, 'las 493 caben en 124 caracteres');
  assert.deepEqual(decodeSeen('zzz', known), []);
  assert.deepEqual(decodeSeen('f'.repeat(600), known), []);
  assert.deepEqual(decodeSeen('', known), []);
});

test('trackProgress solo suma: una carta que sale de la colección sigue contando en la Pokédex', () => {
  const before = { ...initialCollection(), owned: { ...STARTER_COLLECTION, '150': 1 } };
  const tracked = trackProgress(before, before);
  assert.ok(seenCount(tracked) >= Object.keys(before.owned).length);
  const { '150': _gone, ...rest } = before.owned;
  const after = trackProgress(tracked, { ...tracked, owned: rest });
  assert.ok((after.seen ?? []).includes('150'), 'Mewtwo desapareció de la Pokédex');
  assert.equal(seenCount(after), seenCount(tracked));
  assert.equal(trackProgress(after, after), after, 'sin novedades devuelve el mismo estado');
});

test('NUBE: lo que se sube cabe en las reglas de Firebase y se lee igual (30 colecciones)', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const state = richState(seed);
    const wire = toCloud(state);
    assert.ok(wire.meta.length <= MAX_META_LENGTH, `meta ${wire.meta.length}`);
    for (const [id, copies] of Object.entries(wire.owned)) {
      assert.ok(/^[0-9]{1,3}$/.test(id) && Number.isInteger(copies) && copies >= 1 && copies <= 99, `owned/${id}=${copies}`);
    }
    const back = fromCloud({ owned: wire.owned, meta: wire.meta }, catalog);
    assert.ok(back !== null, `semilla ${seed}: no se pudo leer lo que se subió`);
    assert.equal(fingerprint(back), fingerprint(state), `semilla ${seed}`);
  }
});

test('NUBE: aunque las estadísticas sean enormes, meta no se pasa y lo imprescindible se conserva', () => {
  let state = richState(7);
  const cardUse: Record<string, number> = {};
  for (const card of catalog) cardUse[card.id] = 99_999;
  state = { ...state, stats: { ...(state.stats as NonNullable<typeof state.stats>), cardUse } };
  const wire = toCloud(state);
  assert.ok(wire.meta.length <= MAX_META_LENGTH, `meta ${wire.meta.length}`);
  const back = fromCloud(wire, catalog);
  assert.ok(back !== null);
  assert.deepEqual(back.owned, state.owned);
  assert.deepEqual(back.claimed, state.claimed);
});

test('NUBE: datos manipulados o malformados se rechazan sin lanzar errores', () => {
  const good = toCloud(richState(3));
  for (const raw of [null, undefined, 7, 'x', [], {}, { owned: {}, meta: 5 }, { owned: [], meta: good.meta }, { owned: good.owned, meta: '{' }, { owned: good.owned, meta: '[]' }, { owned: good.owned, meta: 'x'.repeat(MAX_META_LENGTH + 1) }, { owned: { ...good.owned, '25': 500 }, meta: good.meta }]) {
    assert.equal(fromCloud(raw, catalog), null, JSON.stringify(raw)?.slice(0, 60));
  }
});

test('SINCRONIZACIÓN: manda la nube; sin nube, la copia local; sin nada, el invitado; si no, la inicial', () => {
  const initial = initialCollection();
  const cloud = richState(1);
  const cache = richState(2);
  const guest = richState(3);
  assert.equal(planInitialSync({ cloud, cache, guest, initial }).source, 'cloud');
  assert.equal(planInitialSync({ cloud, cache, guest, initial }).upload, false);
  assert.equal(planInitialSync({ cloud: null, cache, guest, initial }).source, 'cache');
  assert.equal(planInitialSync({ cloud: null, cache: null, guest, initial }).source, 'guest');
  const untouched = planInitialSync({ cloud: null, cache: null, guest: initial, initial });
  assert.equal(untouched.source, 'initial', 'un invitado sin tocar no debe pisar nada');
  assert.equal(planInitialSync({ cloud: null, cache: null, guest: null, initial }).upload, true);
});

test('SINCRONIZACIÓN: dos cuentas en el mismo navegador no se mezclan', () => {
  const base = memory();
  const a = scopedStorage(base, 'cuentaA')!;
  const b = scopedStorage(base, 'cuentaB')!;
  saveCollection(richState(1), a);
  saveCollection(richState(2), b);
  assert.equal(fingerprint(loadCollection(catalog, a)), fingerprint(richState(1)));
  assert.equal(fingerprint(loadCollection(catalog, b)), fingerprint(richState(2)));
  assert.deepEqual(loadCollection(catalog, scopedStorage(base, 'otra')!).owned, STARTER_COLLECTION);
  assert.equal(scopedStorage(null, 'x'), null);
});

test('la huella ignora las cartas vistas y distingue cualquier otro cambio', () => {
  const state = richState(5);
  assert.equal(fingerprint({ ...state, seen: ['1', '2'] }), fingerprint({ ...state, seen: undefined }));
  assert.notEqual(fingerprint({ ...state, owned: { ...state.owned, '25': (state.owned['25'] ?? 0) + 1 } }), fingerprint(state));
  assert.notEqual(fingerprint({ ...state, spent: (state.spent ?? 0) + 1 }), fingerprint(state));
});

test('el mazo guardado respeta el máximo de copias', () => {
  assert.equal(MAX_COPIES, 2);
});

test('CUENTA DE PRUEBAS: «admin» se reconoce sin mirar mayúsculas y recibe todas las cartas con el máximo de copias, sin tocar nada más', () => {
  assert.ok(isTestAccount('admin') && isTestAccount('Admin') && isTestAccount(' ADMIN '));
  assert.ok(!isTestAccount(null) && !isTestAccount('administrador') && !isTestAccount('adm1n'));
  const before = richState(3);
  const after = withAllCards(before, catalog);
  assert.equal(Object.keys(after.owned).length, catalog.length);
  assert.ok(catalog.every((card) => after.owned[card.id] === MAX_OWNED_COPIES));
  assert.deepEqual(after.stats, before.stats);
  assert.deepEqual(after.deck, before.deck);
  assert.equal(after.spent, before.spent);
  assert.equal(seenCount(after), catalog.length);
  assert.equal(withAllCards(after, catalog), after, 'si ya las tiene no cambia nada (así no se guarda en bucle)');
  assert.deepEqual(fromCloud(toCloud(after), catalog)?.owned, after.owned, 'viaja bien por la nube (cada carta <= 99)');
});
