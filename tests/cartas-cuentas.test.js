import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const drops = await import(new URL('../src/game/drops.ts', import.meta.url));
const collection = await import(new URL('../src/game/collection.ts', import.meta.url));
const cloudCollection = await import(new URL('../src/game/cloudCollection.ts', import.meta.url));
const cloudSync = await import(new URL('../src/game/cloudSync.ts', import.meta.url));
const wire = await import(new URL('../src/game/wire.ts', import.meta.url));
const bets = await import(new URL('../src/game/bets.ts', import.meta.url));
const lobby = await import(new URL('../src/online/lobbyModel.ts', import.meta.url));
const identity = await import(new URL('../src/online/identity.ts', import.meta.url));
const authErrors = await import(new URL('../src/online/authErrors.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));
const { createFakeCloud, firebaseValue } = await import('./fixtures/fake-cloud.mjs');
const rules = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));

const { pokemonToCard } = pokemon;
const { STARTER_COLLECTION } = drops;
const { initialCollection, claimReward, saveCollection, loadCollection, COLLECTION_STORAGE_KEY } = collection;
const { toCloud, fromCloud, fingerprint, planInitialSync, scopedStorage, MAX_META_LENGTH } = cloudCollection;
const { CloudSync } = cloudSync;
const { asRecord } = wire;
const { registerOwe } = bets;
const { accountPlayerId, setAccountId, getPlayerId, PLAYER_ID_KEY } = identity;
const { validateCredentials, describeAuthError, MIN_PASSWORD_LENGTH } = authErrors;

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8')).map(pokemonToCard);
const fakeStorage = () => {
  const data = {};
  return { data, getItem: key => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = value; } };
};
const UID = 'Xk3Lq9ZmP2aVbN7cRt5YhWd8EfG1';
const total = owned => Object.values(owned).reduce((sum, count) => sum + count, 0);
/** Una colección con muchas cartas (más de la mitad de los ids 0..150 rellenos: en Firebase llega como array). */
const bigCollection = () => {
  let state = initialCollection();
  const rng = seededRng(5);
  for (let win = 0; win < 400; win++) state = claimReward(state, catalog, { key: `big${win}`, mode: 'ai', outcome: 'win' }, { rng, today: '2026-01-01' }).state;
  return state;
};
const wait = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

function harness(options = {}) {
  const log = { adopted: [], statuses: [], notices: [], ready: 0 };
  const cache = options.cache === undefined ? fakeStorage() : options.cache;
  const guest = options.guest === undefined ? fakeStorage() : options.guest;
  let latest = options.latest ?? initialCollection();
  const cloud = options.cloud ?? createFakeCloud(toCloud);
  const sync = new CloudSync({
    uid: UID, catalog, backend: cloud.backend, cache, guest,
    getLatest: () => latest,
    onAdopt: state => { latest = state; log.adopted.push(state); },
    onStatus: status => log.statuses.push(status),
    onNotice: text => log.notices.push(text),
    onReady: () => { log.ready++; },
    ...(options.limit === undefined ? {} : { limit: options.limit }),
  });
  /** Hace un cambio como lo hace el hook: lo adopta y manda a guardar. */
  const commit = next => { latest = next; return sync.flush(); };
  return { sync, cloud, log, cache, guest, commit, get latest() { return latest; } };
}

test('mensajes de acceso: el formulario se comprueba antes de llamar a Firebase', () => {
  assert.equal(validateCredentials('ash@correo.com', 'secreto', 'login'), null);
  assert.equal(validateCredentials('  ash@correo.com ', 'secreto', 'register'), null, 'el correo se recorta');
  assert.match(validateCredentials('', 'x', 'login'), /Escribe tu correo/);
  for (const bad of ['ash', 'ash@', '@correo.com', 'ash@correo', 'a sh@correo.com', 'ash@correo.c']) assert.match(validateCredentials(bad, 'secreto', 'login'), /no parece válido/, bad);
  assert.match(validateCredentials('ash@correo.com', '', 'login'), /Escribe tu contraseña/);
  assert.equal(MIN_PASSWORD_LENGTH, 6);
  assert.match(validateCredentials('ash@correo.com', '12345', 'register'), /al menos 6 caracteres/);
  assert.equal(validateCredentials('ash@correo.com', '12345', 'login'), null, 'al iniciar sesión no se exige longitud: la decide la cuenta');
  assert.match(validateCredentials('ash@correo.com', 'x'.repeat(201), 'login'), /demasiado larga/);
  assert.match(validateCredentials(`${'a'.repeat(120)}@correo.com`, 'secreto', 'login'), /no parece válido/);
});

test('errores de Firebase Auth: cada código habitual tiene su mensaje en español y los desconocidos no rompen', () => {
  const code = value => ({ code: value });
  assert.match(describeAuthError(code('auth/invalid-credential')), /Correo o contraseña incorrectos/);
  assert.equal(describeAuthError(code('auth/wrong-password')), describeAuthError(code('auth/user-not-found')), 'no se distingue entre correo inexistente y contraseña mala');
  assert.match(describeAuthError(code('auth/email-already-in-use')), /Ya existe una cuenta/);
  assert.match(describeAuthError(code('auth/weak-password')), /demasiado débil/);
  assert.match(describeAuthError(code('auth/too-many-requests')), /Demasiados intentos/);
  assert.match(describeAuthError(code('auth/network-request-failed')), /No hay conexión/);
  assert.match(describeAuthError(code('auth/operation-not-allowed')), /Authentication > Método de acceso/);
  assert.match(describeAuthError(code('auth/invalid-email')), /correo/);
  assert.match(describeAuthError(code('auth/user-disabled')), /desactivada/);
  assert.match(describeAuthError(code('auth/invalid-api-key')), /VITE_FIREBASE_API_KEY/);
  assert.match(describeAuthError(code('auth/algo-nuevo')), /No se pudo completar la operación/);
  assert.match(describeAuthError(new Error('boom')), /boom/);
  for (const junk of [null, undefined, 5, 'texto', {}]) assert.match(describeAuthError(junk), /No se pudo completar/);
});

test('id de jugador de una cuenta: estable, válido para las reglas y sin pisar el de invitado', () => {
  const pattern = /^p[a-z0-9]{12,40}$/;
  const id = accountPlayerId(UID);
  assert.match(id, pattern);
  assert.equal(id, `p${UID.toLowerCase()}`);
  assert.equal(accountPlayerId(UID), id, 'siempre el mismo');
  assert.notEqual(accountPlayerId('Xk3Lq9ZmP2aVbN7cRt5YhWd8EfG2'), id);
  assert.match(accountPlayerId('A'.repeat(60)), pattern, 'se acota a 40 caracteres');
  assert.equal(accountPlayerId('abc'), null, 'un uid demasiado corto no vale');
  assert.equal(accountPlayerId('!!!!'), null);
  const storage = fakeStorage();
  const guestId = getPlayerId(storage);
  assert.match(guestId, pattern);
  setAccountId(UID);
  try {
    assert.equal(getPlayerId(storage), id, 'con sesión iniciada manda la cuenta');
    assert.equal(getPlayerId(null), id);
    assert.equal(storage.data[PLAYER_ID_KEY], guestId, 'y el id de invitado queda guardado, intacto');
  } finally {
    setAccountId(null);
  }
  assert.equal(getPlayerId(storage), guestId, 'al cerrar sesión se vuelve al de invitado');
  setAccountId('abc');
  assert.equal(getPlayerId(storage), guestId, 'un uid inservible no deja un id roto');
  setAccountId(null);
});

test('Firebase devuelve arrays para claves numéricas densas: asRecord los vuelve a objeto sin los huecos', () => {
  assert.deepEqual(asRecord({ 1: 2, 7: 1 }), { 1: 2, 7: 1 });
  assert.deepEqual(asRecord([null, 2, null, 1]), { 1: 2, 3: 1 });
  assert.deepEqual(asRecord([]), {});
  assert.equal(asRecord(null), null);
  assert.equal(asRecord(5), null);
  assert.equal(asRecord('x'), null);
  assert.ok(Array.isArray(firebaseValue({ 1: 1, 2: 1, 3: 1 })), 'la simulación reproduce la rareza: 3 de 4 posiciones rellenas es un array');
  assert.ok(!Array.isArray(firebaseValue({ 1: 1, 100: 1 })), 'y con pocas claves sigue siendo objeto');
});

test('una colección grande llega de Firebase como array y se lee igual (era un fallo de verdad en las apuestas y ahora en la nube)', () => {
  const state = bigCollection();
  const wireData = toCloud(state);
  const raw = firebaseValue({ owned: wireData.owned, meta: wireData.meta });
  assert.ok(Array.isArray(raw.owned), 'con tantas cartas, Firebase devuelve owned como array');
  const back = fromCloud(raw, catalog);
  assert.ok(back !== null, 'una colección densa no se descarta');
  assert.deepEqual(back.owned, state.owned);
  assert.equal(fingerprint(back), fingerprint(state));
  const room = { status: 'playing', hostId: 'pabcdefabcdef1', bet: 5, stakes: { pabcdefabcdef1: firebaseValue(state.owned) } };
  assert.ok(Array.isArray(room.stakes.pabcdefabcdef1));
  assert.deepEqual(lobby.parseBetInfo(room).stakes.pabcdefabcdef1, state.owned, 'lo apostado también se lee aunque llegue como array');
});

test('formato en la nube: la colección entera ida y vuelta, con las deudas y la garantía', () => {
  let state = claimReward(initialCollection(), catalog, { key: 'a1', mode: 'online', outcome: 'win' }, { rng: seededRng(2), today: '2026-05-05' }).state;
  state = registerOwe(state, 'KNT42', 1234);
  const data = toCloud(state);
  assert.deepEqual(Object.keys(data).sort(), ['meta', 'owned']);
  assert.equal(typeof data.meta, 'string');
  assert.ok(data.meta.length < MAX_META_LENGTH);
  assert.deepEqual(data.owned, state.owned);
  assert.deepEqual(fromCloud(JSON.parse(JSON.stringify(data)), catalog), state);
  const noDebts = toCloud(initialCollection());
  assert.equal(JSON.parse(noDebts.meta).owes, undefined, 'sin deudas no se escribe el campo');
  assert.equal(fingerprint(state), fingerprint(fromCloud(data, catalog)));
  assert.notEqual(fingerprint(state), fingerprint(initialCollection()));
});

test('lo que llega de la nube se valida: manipulado, roto o con otra forma no vale', () => {
  const good = toCloud(initialCollection());
  assert.ok(fromCloud(good, catalog));
  for (const raw of [null, undefined, 5, 'x', [], {}, { owned: good.owned }, { meta: good.meta }, { owned: good.owned, meta: 5 }, { owned: good.owned, meta: 'no es json' }, { owned: good.owned, meta: '[]' }, { owned: good.owned, meta: `{"pity":${'9'.repeat(MAX_META_LENGTH)}}` }]) {
    assert.equal(fromCloud(raw, catalog), null, JSON.stringify(raw)?.slice(0, 60));
  }
  assert.equal(fromCloud({ owned: { 999: 1 }, meta: good.meta }, catalog), null, 'una carta que no existe');
  assert.equal(fromCloud({ owned: { 25: 1.5 }, meta: good.meta }, catalog), null, 'una cantidad rara');
  assert.equal(fromCloud({ owned: { 25: 100 }, meta: good.meta }, catalog), null, 'más del máximo');
  assert.equal(fromCloud({ owned: { 25: 1 }, meta: good.meta }, catalog), null, 'sin cartas para armar un mazo');
  const meta = JSON.parse(good.meta);
  assert.equal(fromCloud({ owned: good.owned, meta: JSON.stringify({ ...meta, pity: { uncommon: -1, rare: 0 } }) }, catalog), null);
  assert.equal(fromCloud({ owned: good.owned, meta: JSON.stringify({ ...meta, pity: undefined }) }, catalog), null);
});

test('huella: igual para la misma colección escrita en distinto orden y distinta si cambia algo', () => {
  const a = initialCollection();
  const reversed = { ...a, owned: Object.fromEntries(Object.entries(a.owned).reverse()) };
  assert.equal(fingerprint(a), fingerprint(reversed));
  assert.notEqual(fingerprint(a), fingerprint({ ...a, owned: { ...a.owned, 25: 2 } }));
  assert.notEqual(fingerprint(a), fingerprint({ ...a, pity: { uncommon: 1, rare: 0 } }));
  assert.notEqual(fingerprint(a), fingerprint(registerOwe(a, 'AAAAA', 1)));
});

test('al conectar manda la nube; si es una cuenta nueva, la copia de este navegador, luego la de invitado (solo si la tocaste) y por último la inicial', () => {
  const initial = initialCollection();
  const cloud = { ...initial, owned: { ...initial.owned, 25: 2, 150: 1 } };
  const cache = { ...initial, owned: { ...initial.owned, 7: 2 } };
  const guest = { ...initial, owned: { ...initial.owned, 4: 2, 10: 3 } };
  assert.deepEqual(planInitialSync({ cloud, cache, guest, initial }), { state: cloud, source: 'cloud', upload: false });
  assert.deepEqual(planInitialSync({ cloud: null, cache, guest, initial }), { state: cache, source: 'cache', upload: true });
  assert.deepEqual(planInitialSync({ cloud: null, cache: null, guest, initial }), { state: guest, source: 'guest', upload: true });
  assert.deepEqual(planInitialSync({ cloud: null, cache: null, guest: initial, initial }), { state: initial, source: 'initial', upload: true }, 'una colección de invitado sin tocar no cuenta');
  assert.deepEqual(planInitialSync({ cloud: null, cache: null, guest: null, initial }), { state: initial, source: 'initial', upload: true });
});

test('la copia local de cada cuenta va aparte: dos cuentas en el mismo navegador no se mezclan y el invitado conserva la suya', () => {
  const base = fakeStorage();
  const a = scopedStorage(base, 'cuentaA');
  const b = scopedStorage(base, 'cuentaB');
  const stateA = { ...initialCollection(), owned: { ...initialCollection().owned, 25: 2 } };
  assert.equal(saveCollection(stateA, a), true);
  assert.equal(saveCollection(initialCollection(), base), true);
  assert.deepEqual(loadCollection(catalog, a), stateA);
  assert.deepEqual(loadCollection(catalog, b), initialCollection(), 'la cuenta B no ve la colección de la A');
  assert.deepEqual(loadCollection(catalog, base), initialCollection(), 'ni el invitado');
  assert.ok(Object.keys(base.data).includes(`${COLLECTION_STORAGE_KEY}:cuentaA`));
  assert.ok(Object.keys(base.data).includes(COLLECTION_STORAGE_KEY));
  assert.equal(scopedStorage(null, 'x'), null);
});

test('sincronización: cuenta con datos en la nube adopta esos datos y no sube nada', async () => {
  const cloudState = { ...initialCollection(), owned: { ...initialCollection().owned, 25: 2, 143: 1 } };
  const cloud = createFakeCloud(toCloud, { owned: toCloud(cloudState).owned, meta: toCloud(cloudState).meta });
  const h = harness({ cloud });
  await h.sync.start();
  assert.equal(h.log.ready, 1);
  assert.deepEqual(h.latest.owned, cloudState.owned);
  assert.equal(h.cloud.writes.length, 0, 'lo que ya está en la nube no se vuelve a subir');
  assert.deepEqual(h.log.notices, []);
  assert.equal(h.cloud.listeners.size, 1, 'queda escuchando');
  h.sync.stop();
  assert.equal(h.cloud.listeners.size, 0, 'al parar deja de escuchar');
});

test('sincronización: una cuenta nueva sube la colección que tenía en el navegador y lo avisa', async () => {
  const guest = fakeStorage();
  const touched = { ...initialCollection(), owned: { ...initialCollection().owned, 4: 2, 10: 3, 150: 1 } };
  saveCollection(touched, guest);
  const h = harness({ guest });
  await h.sync.start();
  assert.deepEqual(h.latest.owned, touched.owned);
  assert.equal(h.cloud.writes.length, 1);
  assert.deepEqual(h.cloud.writes[0].owned, touched.owned);
  assert.equal(h.cloud.writes[0].uid, UID);
  assert.match(h.log.notices[0], /Se ha subido a tu cuenta la colección que tenías en este navegador/);
  assert.equal(h.log.statuses.at(-1), 'synced');
});

test('sincronización: una cuenta nueva sin nada que migrar sube la colección inicial', async () => {
  const h = harness();
  await h.sync.start();
  assert.deepEqual(h.latest.owned, STARTER_COLLECTION);
  assert.equal(h.cloud.writes.length, 1);
  assert.deepEqual(h.log.notices, []);
  assert.deepEqual(h.log.statuses, ['saving', 'synced']);
});

test('sincronización: con datos propios de este navegador y una cuenta vacía se sube la copia de la cuenta, no la de invitado', async () => {
  const cache = fakeStorage();
  const guest = fakeStorage();
  const mine = { ...initialCollection(), owned: { ...initialCollection().owned, 7: 2 } };
  saveCollection(mine, cache);
  saveCollection({ ...initialCollection(), owned: { ...initialCollection().owned, 150: 1 } }, guest);
  const h = harness({ cache, guest, latest: mine });
  await h.sync.start();
  assert.deepEqual(h.cloud.writes[0].owned, mine.owned);
  assert.deepEqual(h.log.notices, [], 'no se avisa de migrar la de invitado');
});

test('sincronización: cada cambio se guarda en orden, de uno en uno y siempre con lo más reciente', async () => {
  const h = harness();
  h.cloud.writeDelay = 15;
  await h.sync.start();
  const before = h.cloud.writes.length;
  const rng = seededRng(9);
  let state = h.latest;
  const results = [];
  for (let step = 0; step < 6; step++) {
    state = claimReward(state, catalog, { key: `s${step}`, mode: 'ai', outcome: 'win' }, { rng, today: '2026-01-01' }).state;
    results.push(h.commit(state));
  }
  assert.deepEqual(await Promise.all(results), [true, true, true, true, true, true]);
  assert.equal(h.cloud.maxParallel, 1, 'nunca dos escrituras a la vez');
  assert.equal(h.cloud.writes.length - before, 6);
  assert.deepEqual(h.cloud.writes.at(-1).owned, state.owned, 'la última escritura es la colección actual');
  const sizes = h.cloud.writes.slice(before).map(write => total(write.owned));
  assert.deepEqual(sizes, [...sizes].sort((a, b) => a - b), 'el estado nunca retrocede');
  assert.equal(h.log.statuses.at(-1), 'synced');
  assert.equal(h.log.statuses.filter(status => status === 'synced').length, 2, 'solo pasa a «guardado» cuando se vacía la cola (la subida inicial y esta ráfaga)');
});

test('sincronización: si falla guardar se avisa, y el siguiente intento sube todo lo acumulado', async () => {
  const h = harness();
  await h.sync.start();
  h.cloud.failWrites = 2;
  const rng = seededRng(4);
  let state = claimReward(h.latest, catalog, { key: 'f1', mode: 'ai', outcome: 'win' }, { rng, today: '2026-01-01' }).state;
  assert.equal(await h.commit(state), false);
  assert.equal(h.log.statuses.at(-1), 'error');
  state = claimReward(state, catalog, { key: 'f2', mode: 'ai', outcome: 'win' }, { rng, today: '2026-01-01' }).state;
  assert.equal(await h.commit(state), false);
  assert.equal(h.log.statuses.at(-1), 'error');
  assert.equal(await h.sync.flush(), true, 'al volver la conexión se guarda');
  assert.equal(h.log.statuses.at(-1), 'synced');
  assert.deepEqual(h.cloud.writes.at(-1).owned, state.owned, 'y sube las dos victorias, no solo la última');
});

test('sincronización: sin conexión al abrir se juega con la copia local, se avisa, y al volver se guarda', async () => {
  const cache = fakeStorage();
  const mine = { ...initialCollection(), owned: { ...initialCollection().owned, 7: 2 } };
  saveCollection(mine, cache);
  const cloud = createFakeCloud(toCloud);
  cloud.failReads = true;
  const h = harness({ cloud, cache, latest: mine });
  await h.sync.start();
  assert.equal(h.log.ready, 1, 'el juego no se queda esperando');
  assert.deepEqual(h.latest.owned, mine.owned, 'se conserva la copia local');
  assert.equal(h.log.statuses.at(-1), 'error');
  assert.match(h.log.notices[0], /No se pudo conectar con tu cuenta/);
  assert.equal(cloud.listeners.size, 0, 'sin lectura no se queda escuchando una nube que no conoce');
  cloud.failReads = false;
  assert.equal(await h.sync.flush(), true);
  assert.deepEqual(cloud.writes.at(-1).owned, mine.owned);
});

test('sincronización: si Firebase rechaza la lectura por las reglas, el aviso dice que faltan publicar las reglas nuevas', async () => {
  const cloud = createFakeCloud(toCloud);
  cloud.backend.read = async () => { throw Object.assign(new Error('Permission denied'), { code: 'PERMISSION_DENIED' }); };
  const h = harness({ cloud });
  await h.sync.start();
  assert.equal(h.log.ready, 1);
  assert.equal(h.log.statuses.at(-1), 'error');
  assert.match(h.log.notices[0], /reglas nuevas.*database\.rules\.json/);
  assert.equal(cloudSync.isPermissionDenied(Object.assign(new Error('x'), { code: 'PERMISSION_DENIED' })), true);
  assert.equal(cloudSync.isPermissionDenied(new Error('Permission denied')), true);
  assert.equal(cloudSync.isPermissionDenied(new Error('Failed to fetch')), false);
  assert.equal(cloudSync.isPermissionDenied(null), false);
});

test('sincronización: si al abrir falla la lectura NO se escribe nada en la nube (no se pisa la colección real) y al volver la conexión manda la nube', async () => {
  const real = { ...initialCollection(), owned: { ...initialCollection().owned, 25: 2, 143: 1, 150: 1, 149: 2 } };
  const realWire = toCloud(real);
  const cloud = createFakeCloud(toCloud, { owned: realWire.owned, meta: realWire.meta });
  const original = JSON.stringify(cloud.raw);
  cloud.failReads = true;
  const h = harness({ cloud });
  await h.sync.start();
  assert.equal(h.log.statuses.at(-1), 'error');
  let state = h.latest;
  const rng = seededRng(12);
  for (let step = 0; step < 3; step++) {
    state = claimReward(state, catalog, { key: `offline${step}`, mode: 'ai', outcome: 'win' }, { rng, today: '2026-01-01' }).state;
    assert.equal(await h.commit(state), false, 'sin haber leído la nube no se guarda');
  }
  assert.equal(cloud.writes.length, 0, 'ni una sola escritura');
  assert.equal(JSON.stringify(cloud.raw), original, 'la colección real de la cuenta sigue intacta');
  cloud.failReads = false;
  assert.equal(await h.sync.flush(), true);
  assert.deepEqual(h.latest.owned, real.owned, 'al volver la conexión manda la nube');
  assert.match(h.log.notices.at(-1), /lo que conseguiste sin conexión no se pudo guardar/);
  assert.deepEqual(cloud.writes.at(-1).owned, real.owned, 'y lo que se escribe es la colección real, no la local');
  assert.equal(cloud.listeners.size, 1, 'y se queda escuchando');
});

test('sincronización: si la cuenta estaba vacía, lo conseguido sin conexión se sube al volver', async () => {
  const cloud = createFakeCloud(toCloud);
  cloud.failReads = true;
  const h = harness({ cloud });
  await h.sync.start();
  const state = claimReward(h.latest, catalog, { key: 'solo', mode: 'ai', outcome: 'win' }, { rng: seededRng(2), today: '2026-01-01' }).state;
  assert.equal(await h.commit(state), false);
  assert.equal(cloud.writes.length, 0);
  cloud.failReads = false;
  assert.equal(await h.sync.flush(), true);
  assert.deepEqual(cloud.writes.at(-1).owned, state.owned, 'con la cuenta vacía no hay nada que proteger: se sube lo local');
  assert.equal(h.log.notices.some(text => /no se pudo guardar/.test(text)), false);
});

test('sincronización: dos guardados a la vez sin lectura previa leen la nube una sola vez', async () => {
  const cloud = createFakeCloud(toCloud);
  cloud.failReads = true;
  const h = harness({ cloud });
  await h.sync.start();
  assert.equal(cloud.reads, 1);
  cloud.failReads = false;
  const results = await Promise.all([h.sync.flush(), h.sync.flush(), h.sync.flush()]);
  assert.deepEqual(results, [true, true, true]);
  assert.equal(cloud.reads, 2, 'una lectura fallida y una sola buena, aunque se pidieran tres guardados');
  assert.equal(cloud.maxParallel, 1);
});

test('sincronización: una lectura que no responde no deja el juego colgado (plazo)', async () => {
  const cloud = createFakeCloud(toCloud);
  cloud.hangRead = true;
  const limit = promise => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('plazo')), 30))]);
  const h = harness({ cloud, limit });
  const started = Date.now();
  await h.sync.start();
  assert.ok(Date.now() - started < 1000);
  assert.equal(h.log.ready, 1);
  assert.equal(h.log.statuses.at(-1), 'error');
});

test('sincronización: un cambio hecho en otro dispositivo se recoge, y los propios ecos se ignoran', async () => {
  const h = harness();
  await h.sync.start();
  const adoptedAfterStart = h.log.adopted.length;
  let state = claimReward(h.latest, catalog, { key: 'echo', mode: 'ai', outcome: 'win' }, { rng: seededRng(1), today: '2026-01-01' }).state;
  await h.commit(state);
  await wait(5);
  assert.equal(h.log.adopted.length, adoptedAfterStart, 'el eco de mi propia escritura no se vuelve a adoptar');
  h.cloud.setRaw(h.cloud.raw);
  await wait(5);
  assert.equal(h.log.adopted.length, adoptedAfterStart, 'una confirmación idéntica que llega después (sin nada pendiente) tampoco cuenta como un cambio');
  const other = { ...state, owned: { ...state.owned, 143: 1 } };
  const otherWire = toCloud(other);
  h.cloud.setRaw({ owned: otherWire.owned, meta: otherWire.meta });
  await wait(5);
  assert.equal(h.log.adopted.length, adoptedAfterStart + 1);
  assert.equal(h.latest.owned[143], 1);
  assert.match(h.log.notices.at(-1), /actualizado desde otro dispositivo/);
  h.cloud.setRaw(null);
  await wait(5);
  assert.equal(h.latest.owned[143], 1, 'si la nube se vacía no se pierde lo que tengo');
  h.cloud.setRaw({ owned: { 999: 1 }, meta: 'roto' });
  await wait(5);
  assert.equal(h.latest.owned[143], 1, 'y un dato roto de la nube no pisa la colección');
});

test('sincronización: mientras hay una escritura pendiente no se adopta lo que llegue de la nube', async () => {
  const h = harness();
  await h.sync.start();
  h.cloud.writeDelay = 30;
  const mine = claimReward(h.latest, catalog, { key: 'pend', mode: 'ai', outcome: 'win' }, { rng: seededRng(8), today: '2026-01-01' }).state;
  const writing = h.commit(mine);
  const stale = toCloud({ ...initialCollection() });
  const adoptedBefore = h.log.adopted.length;
  h.cloud.listeners.forEach(listener => listener({ owned: stale.owned, meta: stale.meta }));
  assert.equal(h.log.adopted.length, adoptedBefore, 'no pisa lo que estoy guardando');
  assert.equal(await writing, true);
  assert.deepEqual(h.latest.owned, mine.owned);
});

test('sincronización: con una colección enorme que Firebase devuelve como array no se pierde nada al leerla ni al volver a guardarla', async () => {
  const big = bigCollection();
  const wireData = toCloud(big);
  const cloud = createFakeCloud(toCloud, { owned: wireData.owned, meta: wireData.meta });
  const h = harness({ cloud });
  await h.sync.start();
  assert.deepEqual(h.latest.owned, big.owned, 'se lee entera aunque llegue como array');
  assert.equal(cloud.writes.length, 0, 'y no se interpreta como «cuenta vacía» (eso la sobrescribiría con la colección inicial)');
  const next = claimReward(h.latest, catalog, { key: 'bigcommit', mode: 'ai', outcome: 'win' }, { rng: seededRng(3), today: '2026-01-01' }).state;
  await h.commit(next);
  assert.equal(total(cloud.writes.at(-1).owned), total(big.owned) + 1);
});

test('sincronización: parar antes de que termine la lectura no adopta nada ni deja escuchas', async () => {
  const h = harness();
  const starting = h.sync.start();
  h.sync.stop();
  await starting;
  assert.equal(h.log.adopted.length, 0);
  assert.equal(h.cloud.listeners.size, 0);
  assert.equal(h.log.ready, 0, 'no avisa de «lista» a una pantalla que ya no está');
});

test('reglas de Firebase: cada cuenta solo toca lo suyo, todo exige sesión y no se puede apostar más de lo guardado', () => {
  const users = rules.rules.users.$uid;
  const room = rules.rules.rooms.$code;
  assert.equal(rules.rules['.read'], false);
  assert.equal(rules.rules['.write'], false);
  assert.equal(users['.read'], 'auth != null && auth.uid === $uid', 'solo el dueño lee su colección');
  assert.equal(users['.write'], 'auth != null && auth.uid === $uid', 'solo el dueño la escribe');
  assert.equal(users.$other['.validate'], false, 'sin campos desconocidos en la cuenta');
  assert.match(users['.validate'], /'owned'.*'meta'|'meta'.*'owned'/);
  const cardId = new RegExp(/matches\(\/(\^\[0-9\]\{1,3\}\$)\//.exec(users.owned.$cardId['.validate'])[1]);
  for (const id of ['1', '25', '151']) assert.ok(cardId.test(id), id);
  for (const id of ['', '1000', 'abc', '../x']) assert.equal(cardId.test(id), false, id);
  assert.match(users.owned.$cardId['.validate'], /<= 99/, 'el mismo máximo de copias que el código');
  assert.equal(Number(/length <= (\d+)/.exec(users.meta['.validate'])[1]), MAX_META_LENGTH, 'el límite de meta de las reglas es el del código');
  for (const guarded of [rules.rules.lobby['.read'], room['.read']]) assert.equal(guarded, 'auth != null');
  for (const guarded of [rules.rules.lobby.$code['.write'], room['.write'], rules.rules.hands.$code.$playerId['.read'], rules.rules.hands.$code.$playerId['.write']]) assert.match(guarded, /^auth != null && /, 'todo lo que se escribe exige sesión y algo más');
  const stake = room.stakes.$playerId.$cardId['.validate'];
  assert.match(stake, /root\.child\('users'\)\.child\(auth\.uid\)\.child\('owned'\)\.child\(\$cardId\)\.val\(\)/, 'lo apostado se compara con lo guardado en la cuenta de quien escribe');
  assert.match(stake, /newData\.val\(\) <= root/);
  assert.equal(Object.keys(rules.rules).filter(key => !key.startsWith('.')).sort().join(), 'avatars,friendRequests,friends,hands,inviteReplies,invites,lobby,names,presence,profiles,rooms,users', 'solo estos doce nodos: los seis del juego (names y profiles son el índice de nombres y el perfil público del ranking) y los de fotos, amigos, solicitudes, invitaciones, respuestas y presencia');
});

test('el nodo de la cuenta que escribe el código cumple las reglas: forma, rango de ids y tamaño', () => {
  const state = bigCollection();
  const data = toCloud(state);
  const users = rules.rules.users.$uid;
  const cardId = new RegExp(/matches\(\/(\^\[0-9\]\{1,3\}\$)\//.exec(users.owned.$cardId['.validate'])[1]);
  for (const [id, count] of Object.entries(data.owned)) {
    assert.ok(cardId.test(id), id);
    assert.ok(Number.isInteger(count) && count >= 1 && count <= 99, `${id}: ${count}`);
  }
  assert.ok(data.meta.length <= MAX_META_LENGTH);
  const worst = { ...state, claimed: Array.from({ length: 30 }, (_, index) => `online:KNT${String(index).padStart(2, '0')}`), owes: Array.from({ length: 10 }, (_, index) => ({ code: `AB${String(index).padStart(3, '0')}`, at: 1_700_000_000_000 + index })) };
  assert.ok(toCloud(worst).meta.length < MAX_META_LENGTH / 2, 'el caso peor (30 partidas premiadas y 10 deudas) cabe sobradamente');
});
