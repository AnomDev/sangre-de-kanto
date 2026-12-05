import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fingerprint, fromCloud, toCloud } from '../src/game/cloudCollection.ts';
import { CloudSync } from '../src/game/cloudSync.ts';
import type { CloudBackend } from '../src/game/cloudSync.ts';
import { MAX_OWNED_COPIES, initialCollection, loadCollection, saveCollection } from '../src/game/collection.ts';
import type { CollectionState, CollectionStorage } from '../src/game/collection.ts';
import { seededRng } from '../src/game/deck.ts';
import { PACK_CONFIG, canOpenPack, formatClock, formatRemaining, packRemainingMs, rollPack } from '../src/game/packs.ts';
import { catalog } from './_util.ts';

const HOUR = 60 * 60 * 1000;

test('SOBRE: cada 8 horas del servidor, y no se acumulan aunque pase mucho tiempo', () => {
  assert.equal(PACK_CONFIG.intervalMs, 8 * HOUR);
  assert.equal(PACK_CONFIG.size, 5);
  assert.equal(canOpenPack(undefined, 0), true, 'el primero está listo desde el principio');
  const opened = 1_000_000;
  assert.equal(canOpenPack(opened, opened), false);
  assert.equal(canOpenPack(opened, opened + 8 * HOUR - 1), false, 'falta un milisegundo');
  assert.equal(canOpenPack(opened, opened + 8 * HOUR), true);
  assert.equal(packRemainingMs(opened, opened + 8 * HOUR - 5 * 60000), 5 * 60000);
  assert.equal(packRemainingMs(opened, opened + 100 * HOUR), 0, 'a las 100 horas sigue habiendo un único sobre listo');
  assert.equal(packRemainingMs(10 * 8 * HOUR, 0), 8 * HOUR, 'una hora guardada en el futuro nunca hace esperar más de un intervalo');
});

test('SOBRE: la cuenta atrás y la hora de España se escriben bien', () => {
  assert.equal(formatRemaining(3 * HOUR + 12 * 60000), '3 h 12 min');
  assert.equal(formatRemaining(45 * 60000), '45 min');
  assert.equal(formatRemaining(1), '1 min', 'si falta algo, nunca dice 0 min');
  assert.equal(formatRemaining(0), '0 min');
  assert.equal(formatClock(Date.UTC(2026, 0, 15, 12, 0)), '13:00', 'invierno: UTC+1');
  assert.equal(formatClock(Date.UTC(2026, 6, 15, 12, 0)), '14:00', 'verano: UTC+2');
});

test('SOBRE: da 5 cartas, las suma sin pasarse de 99 y anota la hora, sin tocar el resto', () => {
  const before = initialCollection();
  const frozen = JSON.stringify(before);
  for (let seed = 1; seed <= 40; seed++) {
    const { state, cards } = rollPack(before, catalog, 123_456, seededRng(seed));
    assert.equal(cards.length, 5);
    assert.equal(state.packAt, 123_456);
    assert.deepEqual(state.pity, before.pity);
    assert.deepEqual(state.claimed, before.claimed);
    const seenInPack: Record<string, number> = {};
    cards.forEach((entry, index) => {
      assert.ok(catalog.some((card) => card.id === entry.card.id), 'carta fuera de la Pokédex');
      const already = (before.owned[entry.card.id] ?? 0) + (seenInPack[entry.card.id] ?? 0);
      seenInPack[entry.card.id] = (seenInPack[entry.card.id] ?? 0) + 1;
      assert.equal(entry.isNew, already === 0, `${entry.card.name}: isNew`);
      assert.equal(entry.copies, already + 1);
      assert.equal(entry.last, index === 4);
    });
    const total = (owned: Readonly<Record<string, number>>): number => Object.values(owned).reduce((sum, copies) => sum + copies, 0);
    assert.equal(total(state.owned), total(before.owned) + 5);
  }
  assert.equal(JSON.stringify(before), frozen, 'el estado de entrada se ha modificado');
});

test('SOBRE: una carta que ya está a 99 copias no pasa de 99', () => {
  const owned: Record<string, number> = {};
  for (const card of catalog) owned[card.id] = MAX_OWNED_COPIES;
  const full: CollectionState = { ...initialCollection(), owned };
  const { state, cards } = rollPack(full, catalog, 1, seededRng(3));
  assert.equal(cards.length, 5);
  assert.ok(cards.every((entry) => !entry.isNew && entry.copies === MAX_OWNED_COPIES));
  assert.deepEqual(state.owned, owned);
});

test('SOBRE: la última carta es algo más a menudo de coste alto que las demás, sin que sea lo normal', () => {
  const rng = seededRng(2026);
  const base = initialCollection();
  let first = 0;
  let last = 0;
  const packs = 3000;
  for (let index = 0; index < packs; index++) {
    const { cards } = rollPack(base, catalog, 1, rng);
    if (cards[0].card.cost >= 3) first++;
    if (cards[4].card.cost >= 3) last++;
  }
  assert.ok(last > first * 1.5, `la última salió de coste 3 ${last} veces y la primera ${first}`);
  assert.ok(last < packs * 0.2, `la última de coste 3 no debe ser lo normal: ${last} de ${packs}`);
});

test('SOBRE: packAt viaja por la nube (nodo propio, fuera de meta) y por el navegador, y datos raros se ignoran', () => {
  const state: CollectionState = { ...initialCollection(), packAt: 1_700_000_000_000 };
  const wire = toCloud(state);
  assert.equal(wire.packAt, 1_700_000_000_000);
  assert.ok(!wire.meta.includes('packAt'), 'no debe ir dentro de meta');
  assert.equal(fromCloud(wire, catalog)?.packAt, 1_700_000_000_000);
  assert.equal(toCloud(initialCollection()).packAt, undefined);
  for (const bad of [-5, 0, 1.5, 'x', null, 1e20]) assert.equal(fromCloud({ ...wire, packAt: bad }, catalog)?.packAt, undefined, `packAt ${String(bad)}`);
  assert.equal(fingerprint(state), fingerprint(initialCollection()), 'la hora del sobre no cuenta como cambio de la colección');
  const memory = new Map<string, string>();
  const storage: CollectionStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) };
  assert.equal(saveCollection(state, storage), true);
  assert.equal(loadCollection(catalog, storage).packAt, 1_700_000_000_000);
});

function harness(initialRaw: unknown) {
  let stored = initialRaw;
  let latest: CollectionState = initialCollection();
  const listeners: ((raw: unknown) => void)[] = [];
  const notices: string[] = [];
  const backend: CloudBackend = {
    read: async () => stored,
    write: async (_uid, state) => {
      stored = { ...toCloud(state), at: 1 };
      for (const listener of listeners) listener(stored);
    },
    watch: (_uid, onData) => {
      listeners.push(onData);
      return () => undefined;
    },
  };
  const link = new CloudSync({ uid: 'u', catalog, backend, cache: null, guest: null, getLatest: () => latest, onAdopt: (next) => { latest = next; }, onStatus: () => undefined, onNotice: (text) => notices.push(text), onReady: () => undefined });
  return { link, notices, emit: (raw: unknown) => listeners.forEach((listener) => listener(raw)), latest: () => latest };
}

test('SOBRE: una operación exclusiva va en su turno, y sus propios avisos no parecen cambios de otro dispositivo', async () => {
  const h = harness({ ...toCloud(initialCollection()), at: 1 });
  await h.link.start();
  const order: string[] = [];
  const card = Object.keys(h.latest().owned)[0];
  const exclusive = h.link.exclusive(async () => {
    order.push('inicio');
    await Promise.resolve();
    h.emit({ ...toCloud({ ...h.latest(), owned: { ...h.latest().owned, [card]: 9 } }), at: 2 });
    order.push('fin');
    return 7;
  });
  const flushed = h.link.flush().then(() => order.push('flush'));
  assert.equal(await exclusive, 7);
  await flushed;
  assert.deepEqual(order, ['inicio', 'fin', 'flush']);
  assert.deepEqual(h.notices, [], 'no debe avisar de que cambió en otro dispositivo');
  assert.notEqual(h.latest().owned[card], 9, 'tampoco debe adoptar su propio eco');
});

test('SOBRE: una operación exclusiva que falla rechaza, y la siguiente funciona', async () => {
  const h = harness({ ...toCloud(initialCollection()), at: 1 });
  await h.link.start();
  await assert.rejects(h.link.exclusive(async () => { throw new Error('boom'); }), /boom/);
  assert.equal(await h.link.exclusive(async () => 5), 5);
});

test('SOBRE: si otro dispositivo abre el sobre, la hora se recoge sin avisar; si cambian las cartas, sí se avisa', async () => {
  const h = harness({ ...toCloud(initialCollection()), at: 1 });
  await h.link.start();
  h.emit({ ...toCloud(h.latest()), packAt: 1_700_000_000_000, at: 2 });
  assert.equal(h.latest().packAt, 1_700_000_000_000);
  assert.deepEqual(h.notices, []);
  const card = Object.keys(h.latest().owned)[0];
  h.emit({ ...toCloud({ ...h.latest(), owned: { ...h.latest().owned, [card]: 9 } }), at: 3 });
  assert.equal(h.latest().owned[card], 9);
  assert.equal(h.notices.length, 1);
});

test('SOBRE: la cuenta admin no espera nunca, y sin esa marca el reloj sigue mandando', () => {
  const opened = 1_700_000_000_000;
  assert.equal(canOpenPack(opened, opened, true), true, 'justo después de abrir uno');
  assert.equal(canOpenPack(opened, opened - 5 * HOUR, true), true, 'aunque el reloj vaya hacia atrás');
  assert.equal(canOpenPack(opened, opened, false), false);
  assert.equal(canOpenPack(opened, opened + 8 * HOUR - 1), false, 'por omisión nadie se salta la espera');
});
