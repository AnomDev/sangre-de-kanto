import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fingerprint, fromCloud, toCloud } from '../src/game/cloudCollection.ts';
import { CloudSync } from '../src/game/cloudSync.ts';
import type { CloudBackend } from '../src/game/cloudSync.ts';
import { claimReward, initialCollection, loadCollection, parseCollection, saveCollection } from '../src/game/collection.ts';
import type { CollectionState } from '../src/game/collection.ts';
import { seededRng } from '../src/game/deck.ts';
import { autoComplete } from '../src/game/deckbuilder.ts';
import { STARTER_COLLECTION } from '../src/game/drops.ts';
import { recordMatch } from '../src/game/stats.ts';
import { catalog, randomOwned } from './_util.ts';

/*
 * MIGRACIÓN. Los jugadores de versiones anteriores tienen guardada su colección (en el navegador y en la nube) con menos campos de los que hay ahora. Aquí se fija que
 * al abrir la 1.0.0 no se pierde nada de lo suyo y que lo nuevo (dinero, euros gastados, hora del sobre, cartas vistas) es solo añadido: si falta, se lee como vacío.
 */

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), data };
};

const DECK = autoComplete([], catalog, STARTER_COLLECTION);
const STATS = recordMatch(undefined, { mine: 20, rival: 10, played: ['25', '4'], evolutions: 1, at: 1_700_000_000_000, mode: 'ai', outcome: 'win' });
const OWES = [{ code: 'ABCDE', at: 1_700_000_000_000 }];
const PITY = { uncommon: 3, rare: 7 };
const ONLINE = { day: '2025-01-02', drops: 2 };
const CLAIMED = ['ai:abc123', 'online:XYZ12'];
const OWNED = { ...STARTER_COLLECTION, '150': 1, '6': 2 };

/** La colección en el formato de las primeras versiones: solo lo imprescindible. */
const first = { v: 1, owned: STARTER_COLLECTION, pity: { uncommon: 0, rare: 0 }, online: { day: '', drops: 0 } };
/** Una versión intermedia: con premios recordados, deudas, estadísticas, el mazo único de entonces y las cartas vistas como lista. */
const middle = { v: 1, owned: OWNED, pity: PITY, online: ONLINE, claimed: CLAIMED, owes: OWES, stats: STATS, deck: DECK, seen: ['1', '2', '25', '150'] };

test('MIGRACIÓN (navegador): el formato de las primeras versiones se abre tal cual, sin campos nuevos', () => {
  const state = parseCollection(JSON.stringify(first), catalog);
  assert.ok(state !== null);
  assert.deepEqual(state.owned, STARTER_COLLECTION);
  assert.deepEqual(state.pity, { uncommon: 0, rare: 0 });
  assert.deepEqual(state.claimed, [], 'sin premios recordados');
  for (const added of ['coins', 'spent', 'packAt', 'seen', 'decks', 'activeDeck', 'owes', 'stats'] as const) assert.equal(state[added], undefined, `${added} no existe todavía`);
});

test('MIGRACIÓN (navegador): una versión intermedia conserva cartas, garantía, deudas, estadísticas y cartas vistas, y su mazo único pasa a ser «Mazo 1»', () => {
  const state = parseCollection(JSON.stringify(middle), catalog);
  assert.ok(state !== null);
  assert.deepEqual(state.owned, OWNED);
  assert.deepEqual(state.pity, PITY);
  assert.deepEqual(state.online, ONLINE);
  assert.deepEqual(state.claimed, CLAIMED);
  assert.deepEqual(state.owes, OWES);
  assert.deepEqual(state.stats, STATS);
  assert.deepEqual(state.seen, ['1', '2', '25', '150'], 'las cartas vistas guardadas como lista se leen igual');
  assert.equal(state.decks?.length, 1);
  assert.deepEqual(state.decks?.[0].cards, DECK, 'el mazo único de entonces no pierde ninguna carta');
  assert.equal(state.activeDeck, state.decks?.[0].id, 'y sigue siendo el que se usa');
  assert.equal(state.coins, undefined);
});

test('MIGRACIÓN (navegador): lo antiguo se vuelve a guardar en el formato nuevo y se lee igual (sin perder nada)', () => {
  const old = parseCollection(JSON.stringify(middle), catalog) as CollectionState;
  const storage = memory();
  assert.equal(saveCollection(old, storage), true);
  const again = loadCollection(catalog, storage);
  assert.deepEqual(again, old);
  assert.equal(saveCollection(again, storage), true);
  assert.deepEqual(loadCollection(catalog, storage), old, 'guardar y abrir una y otra vez no desgasta nada');
});

test('MIGRACIÓN (navegador): jugar tras actualizar suma dinero sin tocar lo que ya tenías', () => {
  const old = parseCollection(JSON.stringify(middle), catalog) as CollectionState;
  const result = claimReward(old, catalog, { key: 'ai:nueva', mode: 'ai', outcome: 'win', match: { mine: 24, rival: 8, played: ['25'], evolutions: 0, turns: 18 } }, { today: '2026-01-01', now: 1_800_000_000_000, rng: seededRng(5) });
  const next = result.state;
  for (const [id, copies] of Object.entries(old.owned)) assert.ok((next.owned[id] ?? 0) >= copies, `no se pierde ninguna copia de ${id}`);
  assert.deepEqual(next.owes, old.owes);
  assert.deepEqual(next.decks, old.decks);
  assert.deepEqual(next.seen, old.seen);
  assert.deepEqual(next.claimed, [...old.claimed, 'ai:nueva']);
  assert.equal(next.stats?.wins, (old.stats?.wins ?? 0) + 1, 'la partida se suma a las estadísticas de antes');
  const storage = memory();
  saveCollection(next, storage);
  assert.deepEqual(loadCollection(catalog, storage), next);
});

test('MIGRACIÓN: los campos nuevos (dinero, euros gastados, hora del sobre, cartas vistas) son solo añadidos: quitarlos devuelve el estado de antes (30 colecciones)', () => {
  const rng = seededRng(41);
  for (let index = 0; index < 30; index++) {
    const owned = randomOwned(rng, 40 + index * 3);
    const base: CollectionState = { ...initialCollection(), owned, pity: PITY, claimed: CLAIMED, stats: STATS, owes: OWES };
    const modern: CollectionState = { ...base, coins: 120 + index, spent: 15 + index, packAt: 1_700_000_000_000 + index, seen: ['1', '25', '150'] };
    const storage = memory();
    saveCollection(modern, storage);
    assert.deepEqual(loadCollection(catalog, storage), modern, `colección ${index}: ida y vuelta`);
    const stored = JSON.parse(storage.getItem(Object.keys(Object.fromEntries(storage.data))[0]) as string) as Record<string, unknown>;
    for (const added of ['coins', 'spent', 'packAt', 'seen']) delete stored[added];
    const back = parseCollection(JSON.stringify(stored), catalog) as CollectionState;
    assert.deepEqual(back, base, `colección ${index}: sin lo nuevo es exactamente la de antes`);
  }
});

// ------------------------------------------------------------------------------------------------------------------ nube

/** Lo que había en `users/{uid}` antes de que existieran el dinero, los euros gastados, las cartas vistas o los mazos múltiples. */
const oldCloud = { owned: OWNED, meta: JSON.stringify({ pity: PITY, online: ONLINE, claimed: CLAIMED, owes: OWES, stats: STATS, deck: DECK }), at: 1_700_000_000_000 };

test('MIGRACIÓN (nube): una cuenta guardada con el formato anterior se lee entera', () => {
  const state = fromCloud(oldCloud, catalog);
  assert.ok(state !== null);
  assert.deepEqual(state.owned, OWNED);
  assert.deepEqual(state.pity, PITY);
  assert.deepEqual(state.claimed, CLAIMED);
  assert.deepEqual(state.owes, OWES);
  assert.deepEqual(state.stats, STATS);
  assert.deepEqual(state.decks?.[0].cards, DECK);
  assert.equal(state.coins, undefined);
  assert.equal(state.packAt, undefined, 'una cuenta que nunca abrió un sobre sigue pudiendo abrir el primero');
  const wire = toCloud(state);
  assert.deepEqual(wire.owned, OWNED, 'al volver a guardarla no se pierde ninguna carta');
  assert.equal(fingerprint(fromCloud({ ...wire, at: 2 }, catalog) as CollectionState), fingerprint(state), 'y se lee igual');
  assert.ok(wire.meta.length < 12000);
});

test('MIGRACIÓN (nube): al conectar con una cuenta antigua se adopta lo que hay y NO se escribe nada (no se pisa con otra cosa)', async () => {
  let stored: unknown = oldCloud;
  let writes = 0;
  const notices: string[] = [];
  let latest: CollectionState = initialCollection();
  const backend: CloudBackend = {
    read: async () => stored,
    write: async (_uid, state) => {
      writes++;
      stored = { ...toCloud(state), at: 2 };
    },
    watch: () => () => undefined,
  };
  const link = new CloudSync({ uid: 'u', catalog, backend, cache: null, guest: null, getLatest: () => latest, onAdopt: (next) => { latest = next; }, onStatus: () => undefined, onNotice: (text) => notices.push(text), onReady: () => undefined });
  await link.start();
  assert.equal(writes, 0, 'no se sube nada: ya estaba en la nube');
  assert.deepEqual(notices, [], 'ni se avisa de nada');
  assert.deepEqual(latest.owned, OWNED);
  assert.deepEqual(latest.stats, STATS);
  assert.deepEqual(latest.owes, OWES);

  const result = claimReward(latest, catalog, { key: 'ai:tras-actualizar', mode: 'ai', outcome: 'win', match: { mine: 22, rival: 9, played: ['25'], evolutions: 0, turns: 16 } }, { today: '2026-01-01', now: 1_800_000_000_000, rng: seededRng(8) });
  latest = result.state;
  await link.flush();
  assert.equal(writes, 1, 'el primer cambio nuevo sí se guarda');
  const saved = fromCloud(stored, catalog) as CollectionState;
  for (const [id, copies] of Object.entries(OWNED)) assert.ok((saved.owned[id] ?? 0) >= copies, `en la nube no falta ${id}`);
  assert.deepEqual(saved.owes, OWES);
  assert.deepEqual(saved.claimed.slice(0, CLAIMED.length), CLAIMED);
});

// ------------------------------------------------------------------------------------------------------------------ cuenta ilegible

function connect(raw: unknown) {
  let stored: unknown = raw;
  let writes = 0;
  const notices: string[] = [];
  const statuses: string[] = [];
  let ready = 0;
  let latest: CollectionState = { ...initialCollection(), owned: { ...STARTER_COLLECTION, '1': 3 } };
  let listener: ((value: unknown) => void) | null = null;
  const backend: CloudBackend = {
    read: async () => stored,
    write: async (_uid, state) => {
      writes++;
      stored = { ...toCloud(state), at: 9 };
    },
    watch: (_uid, onData) => {
      listener = onData;
      return () => undefined;
    },
  };
  const link = new CloudSync({ uid: 'u', catalog, backend, cache: null, guest: null, getLatest: () => latest, onAdopt: (next) => { latest = next; }, onStatus: (status) => statuses.push(status), onNotice: (text) => notices.push(text), onReady: () => { ready++; } });
  return { link, notices, statuses, writes: () => writes, stored: () => stored, setStored: (value: unknown) => { stored = value; }, latest: () => latest, ready: () => ready, remote: (value: unknown) => listener?.(value) };
}

const unreadableCases: readonly (readonly [string, Record<string, unknown>])[] = [
  ['una carta que esta versión no conoce (datos de una versión más nueva)', { ...oldCloud, owned: { ...OWNED, '9999': 1 } }],
  ['una carta con más copias de las posibles', { ...oldCloud, owned: { ...OWNED, '25': 100 } }],
  ['unos datos que no son JSON', { ...oldCloud, meta: '{esto no es json' }],
  ['una garantía imposible', { ...oldCloud, meta: JSON.stringify({ pity: { uncommon: -5, rare: 0 }, online: ONLINE }) }],
];

test('CUENTA ILEGIBLE: si la cuenta existe pero no se puede leer, NO se escribe nada en ella y se sigue jugando con la copia local', async () => {
  for (const [label, raw] of unreadableCases) {
    const before = JSON.stringify(raw);
    const h = connect(raw);
    await h.link.start();
    assert.equal(fromCloud(raw, catalog), null, `${label}: es de verdad ilegible`);
    assert.equal(h.writes(), 0, `${label}: no escribe`);
    assert.equal(JSON.stringify(h.stored()), before, `${label}: la cuenta queda intacta`);
    assert.equal(h.ready(), 1, `${label}: el juego queda listo para jugar`);
    assert.equal(h.latest().owned['1'], 3, `${label}: sigue con la copia local, no con la inicial`);
    assert.equal(h.statuses.at(-1), 'error', `${label}: se marca el problema`);
    assert.equal(h.notices.length, 1);
    assert.match(h.notices[0], /no se ha cambiado nada/i, label);
    assert.ok(!/restablec/i.test(h.notices[0]), 'ya no dice que se restablece');
    assert.equal(h.link.accountUnreadable, true);

    assert.equal(await h.link.flush(), false, `${label}: guardar un cambio nuevo tampoco escribe`);
    await assert.rejects(h.link.exclusive(async () => 1), /lectura previa/, `${label}: ni se puede hacer una operación exclusiva (sobres)`);
    assert.equal(h.writes(), 0, `${label}: tras intentarlo, sigue sin escribir`);
    assert.equal(JSON.stringify(h.stored()), before, `${label}: y la cuenta sigue intacta`);
    h.link.stop();
  }
});

test('CUENTA ILEGIBLE: cuando se arregla, la cuenta se recupera sola en el siguiente intento y manda lo que hay en la nube', async () => {
  const h = connect({ ...oldCloud, owned: { ...OWNED, '9999': 1 } });
  await h.link.start();
  assert.equal(h.link.accountUnreadable, true);
  h.setStored(oldCloud);
  assert.equal(await h.link.flush(), true, 'ahora sí hay lectura y se guarda');
  assert.equal(h.link.accountUnreadable, false);
  assert.deepEqual(h.latest().owned, OWNED, 'manda la cuenta arreglada, no la copia local');
  assert.equal(h.notices.length, 2, 'avisa de que se ha cargado la de la cuenta');
  h.link.stop();
});

test('CUENTA ILEGIBLE: una cuenta nueva (sin nada en la nube) sigue subiendo la colección, y los cambios de otro dispositivo ilegibles se ignoran', async () => {
  const fresh = connect(null);
  await fresh.link.start();
  assert.equal(fresh.link.accountUnreadable, false, 'una cuenta vacía no es una cuenta ilegible');
  assert.equal(fresh.writes(), 1, 'se sube la colección para que exista');
  fresh.link.stop();

  const h = connect(oldCloud);
  await h.link.start();
  const adopted = h.latest();
  h.remote({ ...oldCloud, owned: { ...OWNED, '9999': 1 } });
  assert.equal(h.latest(), adopted, 'un cambio ilegible desde fuera no se adopta');
  assert.equal(h.writes(), 0);
  h.link.stop();
});
