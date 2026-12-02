import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const entry = fileURLToPath(new URL('./fixtures/render-entry.tsx', import.meta.url));
const modules = fileURLToPath(new URL('../node_modules', import.meta.url));
const { build } = await import(pathToFileURL(join(modules, 'esbuild', 'lib', 'main.js')).href);
const game = file => import(new URL(`../src/${file}`, import.meta.url));
const [pokemon, collection, cloudCollection, trade, stats, profile, i18n] = await Promise.all(
  ['game/pokemonCards.ts', 'game/collection.ts', 'game/cloudCollection.ts', 'game/trade.ts', 'game/stats.ts', 'online/profile.ts', 'i18n/index.ts'].map(game),
);
const { checkWrite, checkRead } = await import('./fixtures/rules-engine.mjs');
const rules = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));
const { STARTER_COLLECTION } = await game('game/drops.ts');

const { pokemonToCard } = pokemon;
const { initialCollection, trackProgress, seenCount, parseCollection, saveCollection, loadCollection, MAX_SPENT } = collection;
const { toCloud, fromCloud, fingerprint, MAX_META_LENGTH } = cloudCollection;
const { tradeCards, suggestPayment, buyPrice } = trade;
const { EMPTY_STATS } = stats;
const { checkName, nameKey, buildProfile, rankProfiles, parseProfile, profileKey, NAME_MAX } = profile;

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8')).map(pokemonToCard);
const byId = id => catalog.find(card => card.id === String(id));
const fakeStorage = () => {
  const data = {};
  return { data, getItem: key => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = value; } };
};
const rich = () => ({ ...STARTER_COLLECTION, 13: 3, 10: 3, 19: 3, 21: 2, 72: 4, 54: 3, 11: 2, 14: 2, 66: 1, 92: 1, 98: 2, 60: 2 });
const stateWith = patch => ({ ...initialCollection(), ...patch });

let directory;
let view;
before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-perfil-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => { await rm(directory, { recursive: true, force: true }); });
afterEach(() => { i18n.setLanguage('es'); view.setLanguage('es'); });
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

test('nombre: se aceptan letras, números, guion y guion bajo (3 a 16), sin espacios, tildes ni símbolos, y se ignoran los espacios de los extremos', () => {
  for (const good of ['Ash', 'ash_ketchum', 'Misty-99', 'A_B', 'x'.repeat(NAME_MAX), '  Brock  ']) assert.equal(checkName(good).ok, true, good);
  assert.equal(checkName('  Brock  ').name, 'Brock');
  for (const bad of ['', '   ', 'ab', 'x'.repeat(NAME_MAX + 1), 'Ash Ketchum', 'Sergio.B', 'Ñandú', 'José', 'ash@correo', 'a/b', 'a$b', '<b>', '😀😀😀']) {
    const result = checkName(bad);
    assert.equal(result.ok, false, JSON.stringify(bad));
    assert.equal(typeof result.message, 'string');
  }
  assert.match(checkName('ab').message, /al menos 3/);
  assert.match(checkName('x'.repeat(17)).message, /como máximo 16/);
  assert.match(checkName('a b c').message, /sin espacios/);
  assert.match(checkName('').message, /Escribe un nombre/);
  i18n.setLanguage('en');
  assert.match(checkName('ab').message, /at least 3 characters/);
});

test('nombre: «Ash» y «ash» son el mismo (la clave del índice va en minúsculas), así que no se puede repetir cambiando mayúsculas', () => {
  assert.equal(nameKey('Ash_Ketchum'), 'ash_ketchum');
  assert.equal(nameKey('ASH'), nameKey('ash'));
  assert.match(nameKey('Misty-99'), /^[a-z0-9_-]{3,16}$/);
});

test('perfil: se publican victorias, empates, derrotas, cartas que has tenido alguna vez y euros gastados', () => {
  const guestLike = buildProfile('Ash', initialCollection());
  assert.deepEqual(guestLike, { name: 'Ash', wins: 0, draws: 0, losses: 0, dex: Object.keys(STARTER_COLLECTION).length, spent: 0 });
  const state = stateWith({ stats: { ...EMPTY_STATS, wins: 12, draws: 3, losses: 5 }, seen: ['1', '2', '3', '999'], spent: 77 });
  const built = buildProfile('Misty', state);
  assert.equal(built.wins, 12);
  assert.equal(built.draws, 3);
  assert.equal(built.losses, 5);
  assert.equal(built.spent, 77);
  assert.equal(built.dex, seenCount(state), 'la Pokédex son las anotadas más las que tienes');
  assert.notEqual(profileKey(built), profileKey({ ...built, wins: 13 }));
  assert.equal(profileKey(built), profileKey({ ...built }));
});

test('ranking: ordena por victorias y desempata por menos derrotas, más empates, más Pokédex y nombre; descarta lo que no es fiable', () => {
  const row = (uid, name, wins, draws, losses, dex = 10, spent = 0) => ({ uid, raw: { name, wins, draws, losses, dex, spent, at: 1 } });
  const ranked = rankProfiles([
    row('u1', 'Brock', 10, 0, 4),
    row('u2', 'Ash', 30, 2, 10),
    row('u3', 'Misty', 10, 0, 2),
    row('u4', 'Gary', 10, 1, 4),
    row('u5', 'Dawn', 10, 1, 4, 60),
    row('u6', 'Zed', 10, 1, 4, 60),
    row('u7', 'Cero', 0, 0, 0),
    { uid: 'bad1', raw: null },
    { uid: 'bad2', raw: { name: 'Roto', wins: -5, draws: 0, losses: 0, dex: 1, spent: 0 } },
    { uid: 'bad3', raw: { name: 'Con espacios', wins: 99, draws: 0, losses: 0, dex: 1, spent: 0 } },
    { uid: 'bad4', raw: { name: 'Falta', wins: 99 } },
    { uid: 'bad5', raw: 'texto' },
  ]);
  assert.deepEqual(ranked.map(r => r.name), ['Ash', 'Misty', 'Dawn', 'Zed', 'Gary', 'Brock', 'Cero']);
  assert.deepEqual(ranked.map(r => r.position), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(ranked[0].uid, 'u2');
  assert.deepEqual(rankProfiles([]), []);
  assert.equal(parseProfile({ name: 'Ash', wins: 1.5, draws: 0, losses: 0, dex: 1, spent: 0 }), null, 'las cifras son enteros');
});

test('Pokédex histórica: una carta que tuviste cuenta aunque la cambies, la pierdas en una apuesta o la vendas', () => {
  const start = stateWith({ owned: rich() });
  assert.equal(seenCount(start), Object.keys(rich()).length, 'sin registro, cuentan las que tienes');
  const sold = { ...start, owned: { ...start.owned } };
  delete sold.owned['66'];
  sold.owned['125'] = 1;
  const next = trackProgress(start, sold);
  assert.ok(next.seen.includes('66'), 'la vendida sigue contando');
  assert.ok(next.seen.includes('125'), 'la nueva se suma');
  assert.equal(seenCount(next), Object.keys(rich()).length + 1);
  const again = trackProgress(next, { ...next, owned: { ...next.owned, 125: 2 } });
  assert.equal(again.seen.length, next.seen.length, 'una copia más no cambia la Pokédex');
  const untouched = trackProgress(next, next);
  assert.equal(untouched, next, 'sin nada nuevo devuelve el mismo objeto');
  assert.deepEqual(next.seen, [...next.seen].sort((a, b) => Number(a) - Number(b)), 'siempre en orden de Pokédex');
  const lost = { ...next, owned: { ...STARTER_COLLECTION } };
  assert.equal(seenCount(trackProgress(next, lost)), seenCount(next), 'perder cartas no resta');
});

test('lo que cuesta cada cambio de la tienda se suma a «euros gastados» y un cambio rechazado no suma nada', () => {
  let state = stateWith({ owned: rich() });
  assert.equal(state.spent, undefined);
  const first = tradeCards(state, catalog, { buy: { 125: 1 }, pay: suggestPayment(state.owned, catalog, '125') });
  assert.equal(first.ok, true);
  assert.equal(first.state.spent, buyPrice(byId(125)), 'gastado = precio de lo comprado');
  state = first.state;
  const buy = { 66: 1, 10: 2 };
  const second = tradeCards(state, catalog, { buy, pay: suggestPayment(state.owned, catalog, buy) });
  assert.equal(second.ok, true);
  assert.equal(second.state.spent, buyPrice(byId(125)) + buyPrice(byId(66)) + buyPrice(byId(10)) * 2, 'se acumula');
  const refused = tradeCards(second.state, catalog, { buyId: '150', pay: {} });
  assert.equal(refused.ok, false);
  assert.equal(second.state.spent, buyPrice(byId(125)) + buyPrice(byId(66)) + buyPrice(byId(10)) * 2);
  const huge = tradeCards({ ...state, spent: MAX_SPENT - 1 }, catalog, { buy: { 66: 1 }, pay: suggestPayment(state.owned, catalog, { 66: 1 }) ?? {} });
  if (huge.ok) assert.ok(huge.state.spent <= MAX_SPENT, 'hay un tope');
});

test('lo anotado (cartas que has tenido y euros gastados) viaja en el navegador y en la nube, y las cuentas antiguas siguen leyéndose', () => {
  const state = stateWith({ owned: rich(), seen: ['1', '4', '7', '125', '150'], spent: 321 });
  const storage = fakeStorage();
  assert.equal(saveCollection(state, storage), true);
  const loaded = loadCollection(catalog, storage);
  assert.deepEqual(loaded.seen, ['1', '4', '7', '125', '150']);
  assert.equal(loaded.spent, 321);
  const wire = toCloud(state);
  const back = fromCloud({ owned: wire.owned, meta: wire.meta }, catalog);
  assert.deepEqual(back.seen, state.seen);
  assert.equal(back.spent, 321);
  const old = parseCollection(JSON.stringify({ v: 1, owned: rich(), pity: { uncommon: 0, rare: 0 }, online: { day: '', drops: 0 }, claimed: [] }), catalog);
  assert.equal(old.seen, undefined, 'sin registro previo no se inventa uno');
  assert.equal(old.spent, undefined);
  assert.equal(seenCount(old), Object.keys(rich()).length);
  const meta = JSON.parse(wire.meta);
  assert.equal('spent' in JSON.parse(toCloud(initialCollection()).meta), false, 'sin gasto no se guarda el campo');
  assert.ok(meta.seen && meta.spent);
});

test('lo anotado se valida al leerlo: cartas que no existen, repetidas o cifras imposibles se descartan sin invalidar la colección', () => {
  const base = { v: 1, owned: rich(), pity: { uncommon: 0, rare: 0 }, online: { day: '', drops: 0 }, claimed: [] };
  const parsed = parseCollection(JSON.stringify({ ...base, seen: ['4', '4', '999', 'x', 7, '1'], spent: 12.5 }), catalog);
  assert.deepEqual(parsed.seen, ['1', '4']);
  assert.equal(parsed.spent, undefined, 'un gasto con decimales no es fiable');
  for (const spent of [-5, 'mucho', null, Number.NaN]) assert.equal(parseCollection(JSON.stringify({ ...base, spent }), catalog).spent, undefined);
  assert.equal(parseCollection(JSON.stringify({ ...base, spent: MAX_SPENT * 10 }), catalog).spent, MAX_SPENT, 'se limita al tope');
  assert.equal(parseCollection(JSON.stringify({ ...base, seen: 'texto' }), catalog).seen, undefined);
});

test('que difieran solo las cartas anotadas no cuenta como «colección cambiada en otro dispositivo», pero sí los euros gastados', () => {
  const a = stateWith({ owned: rich() });
  const b = { ...a, seen: ['1', '2', '3'] };
  assert.equal(fingerprint(a), fingerprint(b));
  assert.notEqual(fingerprint(a), fingerprint({ ...a, spent: 5 }));
});

test('aunque se junten Pokédex completa, mazo, deudas, partidas premiadas y estadísticas, lo guardado cabe en el límite de la nube', () => {
  const all = Object.fromEntries(catalog.map(card => [card.id, 2]));
  const deck = ['1', '1', '4', '4', '7', '7', '16', '77', '95', '108', '113', '137', '38', '73', '126'];
  const cardUse = Object.fromEntries(catalog.map(card => [card.id, 999]));
  const state = {
    owned: all,
    pity: { uncommon: 5, rare: 9 },
    online: { day: '2026-11-30', drops: 3 },
    claimed: Array.from({ length: 60 }, (_, index) => `ai:${index.toString(36)}abcdefghijklmnop`),
    owes: Array.from({ length: 10 }, (_, index) => ({ code: `KNT4${index}`, at: 1700000000000 + index })),
    stats: { ...EMPTY_STATS, wins: 900, losses: 400, draws: 20, cardUse },
    deck,
    seen: catalog.map(card => card.id),
    spent: MAX_SPENT,
  };
  const wire = toCloud(state);
  assert.ok(wire.meta.length <= MAX_META_LENGTH, `meta: ${wire.meta.length} de ${MAX_META_LENGTH}`);
  const back = fromCloud({ owned: wire.owned, meta: wire.meta }, catalog);
  assert.ok(back !== null);
  assert.equal(back.seen.length, 386, 'las 386 cartas anotadas sobreviven');
  assert.equal(back.spent, MAX_SPENT);
  assert.deepEqual(back.deck, deck);
});

/* ---------- Reglas de Firebase: nombre inmutable y perfil público ---------- */

const A = { uid: 'uidA00000000000000000000000001' };
const B = { uid: 'uidB00000000000000000000000002' };
const PROFILE = { name: 'Ash', wins: 3, draws: 1, losses: 2, dex: 25, spent: 40, at: 1700000000000 };
const put = (db, path, value, auth) => checkWrite(rules, db, path, value, auth);
const must = result => { assert.equal(result.ok, true, result.reason); return result.root; };

function registered() {
  let db = null;
  db = must(put(db, 'names/ash', A.uid, A));
  db = must(put(db, `profiles/${A.uid}`, PROFILE, A));
  return db;
}

test('reglas: se reserva el nombre y luego se publica el perfil; todo en el orden que sigue la aplicación', () => {
  let db = null;
  assert.equal(put(db, `profiles/${A.uid}`, PROFILE, A).ok, false, 'sin reservar antes el nombre, no se publica el perfil');
  db = must(put(db, 'names/ash', A.uid, A));
  db = must(put(db, `profiles/${A.uid}`, PROFILE, A));
  assert.equal(db.names.ash, A.uid);
  assert.equal(db.profiles[A.uid].name, 'Ash');
  db = must(put(db, `profiles/${A.uid}`, { ...PROFILE, wins: 4, dex: 26, spent: 55 }, A));
  assert.equal(db.profiles[A.uid].wins, 4, 'las cifras se actualizan libremente');
});

test('reglas: el nombre es único (sin distinguir mayúsculas) y nadie puede quitárselo a otro ni reservarse el de otro', () => {
  const db = registered();
  assert.equal(put(db, 'names/ash', B.uid, B).ok, false, 'ya es de A');
  assert.equal(put(db, 'names/ash', A.uid, B).ok, false, 'tampoco a nombre de A');
  assert.equal(put(db, 'names/otro', A.uid, B).ok, false, 'no se reserva un nombre a nombre de otra cuenta');
  assert.equal(put(db, `profiles/${B.uid}`, { ...PROFILE, name: 'Ash' }, B).ok, false, 'B no puede publicarse como «Ash»');
  assert.equal(put(db, `profiles/${B.uid}`, { ...PROFILE, name: 'ASH' }, B).ok, false, 'ni como «ASH»');
  assert.equal(put(db, 'names/ASH', B.uid, B).ok, false, 'la clave va en minúsculas');
  const free = must(put(db, 'names/misty', B.uid, B));
  assert.equal(put(free, `profiles/${B.uid}`, { ...PROFILE, name: 'Misty' }, B).ok, true);
});

test('reglas: con el nombre elegido no se puede cambiar, ni cambiando mayúsculas, ni borrando el perfil o el nombre, ni reservando otro', () => {
  const db = registered();
  assert.equal(put(db, `profiles/${A.uid}`, { ...PROFILE, name: 'ASH' }, A).ok, false, 'ni siquiera mayúsculas');
  assert.equal(put(db, `profiles/${A.uid}`, { ...PROFILE, name: 'Ashe' }, A).ok, false);
  assert.equal(put(db, `profiles/${A.uid}/name`, 'Ashley', A).ok, false);
  assert.equal(put(db, `profiles/${A.uid}/name`, null, A).ok, false, 'no se borra el nombre');
  assert.equal(put(db, `profiles/${A.uid}`, null, A).ok, false, 'no se borra el perfil (y así no se puede volver a empezar con otro nombre)');
  assert.equal(put(db, 'names/ash', null, A).ok, false, 'no se suelta el nombre');
  assert.equal(put(db, 'names/misty', A.uid, A).ok, false, 'con perfil ya no se reserva otro nombre');
  assert.equal(put(db, `profiles/${A.uid}/name`, 'Ash', A).ok, true, 'repetir el mismo nombre sí vale (la app lo reenvía con cada actualización)');
});

test('reglas: cada jugador solo escribe su perfil, con cifras razonables y sin campos extra', () => {
  const db = registered();
  assert.equal(put(db, `profiles/${A.uid}`, { ...PROFILE, wins: 999 }, B).ok, false, 'B no toca el perfil de A');
  assert.equal(put(db, `profiles/${A.uid}`, PROFILE, null).ok, false, 'sin sesión no se escribe');
  assert.equal(put(db, 'names/zzz', null, A).ok, false);
  for (const [campo, valor] of [['wins', -1], ['wins', 'muchas'], ['draws', 1e9], ['losses', null], ['dex', '151'], ['spent', -5], ['wins', 100000001]]) {
    const result = put(db, `profiles/${A.uid}`, { ...PROFILE, [campo]: valor }, A);
    assert.equal(result.ok, false, `${campo}=${valor}`);
  }
  assert.equal(put(db, `profiles/${A.uid}`, { ...PROFILE, extra: 1 }, A).ok, false, 'sin campos desconocidos');
  const { dex: _dex, ...sinDex } = PROFILE;
  assert.equal(put(db, `profiles/${A.uid}`, sinDex, A).ok, false, 'faltan campos');
  assert.equal(put(db, `profiles/${A.uid}`, { ...PROFILE, name: 'a b' }, A).ok, false, 'nombre con espacio');
  assert.equal(put(db, `profiles/${A.uid}`, { ...PROFILE, name: 'ab' }, A).ok, false, 'nombre demasiado corto');
});

test('reglas: el ranking lo lee cualquiera con sesión y nadie sin ella; el índice por victorias está declarado', () => {
  const db = registered();
  assert.equal(checkRead(rules, db, 'profiles', A), true);
  assert.equal(checkRead(rules, db, 'profiles', B), true, 'cualquier jugador con sesión ve a los demás');
  assert.equal(checkRead(rules, db, `profiles/${A.uid}`, B), true);
  assert.equal(checkRead(rules, db, 'profiles', null), false, 'sin sesión no se ve');
  assert.equal(checkRead(rules, db, 'names/ash', B), true, 'para saber si un nombre está libre');
  assert.equal(checkRead(rules, db, 'names/ash', null), false);
  assert.equal(checkRead(rules, db, 'names', B), false, 'pero no se puede listar el índice entero');
  assert.deepEqual(rules.rules.profiles['.indexOn'], ['wins']);
  assert.equal(checkRead(rules, db, `users/${A.uid}`, B), false, 'las colecciones siguen siendo privadas');
  assert.equal(put(db, `users/${A.uid}`, { owned: { 1: 1 }, meta: '{}' }, B).ok, false);
});

test('reglas: la expresión del nombre de las reglas coincide con la de la aplicación', () => {
  const fromRules = /matches\(\/(\^\[A-Za-z0-9_-\]\{3,16\}\$)\//.exec(rules.rules.profiles.$uid.name['.validate'])[1];
  assert.equal(fromRules, profile.NAME_PATTERN.source);
  const keyRule = /matches\(\/(\^\[a-z0-9_-\]\{3,16\}\$)\//.exec(rules.rules.names.$key['.validate'])[1];
  for (const name of ['Ash', 'MISTY-99', 'a_b', 'x'.repeat(16)]) assert.ok(new RegExp(keyRule).test(nameKey(name)), name);
  assert.equal(rules.rules.profiles.$uid.wins['.validate'].includes('100000000'), true);
  assert.equal(profile.PROFILE_MAX, 100000000);
});

test('el acceso a Firebase del perfil usa las rutas que cubren las reglas y se descarga solo con sesión', async () => {
  const store = await readFile(new URL('../src/online/profileStore.ts', import.meta.url), 'utf8');
  assert.match(store, /`profiles\/\$\{uid\}`/);
  assert.match(store, /`names\/\$\{nameKey\(name\)\}`/);
  assert.match(store, /orderByChild\('wins'\), limitToLast\(limit\)/);
  assert.match(store, /current === uid \? 'ok' : 'taken'/, 'un reintento tras un fallo no confunde tu propio nombre con uno ajeno');
  const lazy = await readFile(new URL('../src/online/lazyProfile.ts', import.meta.url), 'utf8');
  assert.match(lazy, /import\('\.\/profileStore\.ts'\)/, 'Firebase se carga bajo demanda');
  assert.doesNotMatch(lazy, /^import .*firebase/m);
  const lobby = await readFile(new URL('../src/online/Lobby.tsx', import.meta.url), 'utf8');
  assert.match(lobby, /accountName !== null/, 'el lobby usa el nombre de la cuenta y no deja editarlo');
});

/* ---------- Pantallas ---------- */

const sampleRows = () => rankProfiles([
  { uid: 'u-ash', raw: { name: 'Ash', wins: 120, draws: 7, losses: 30, dex: 151, spent: 1234, at: 1 } },
  { uid: 'u-misty', raw: { name: 'Misty', wins: 80, draws: 2, losses: 20, dex: 88, spent: 456, at: 1 } },
  { uid: 'u-brock', raw: { name: 'Brock', wins: 45, draws: 0, losses: 9, dex: 40, spent: 0, at: 1 } },
  { uid: 'u-gary', raw: { name: 'Gary', wins: 12, draws: 1, losses: 3, dex: 12, spent: 25, at: 1 } },
]);

test('diálogo del nombre: avisa de que es definitivo, pide confirmarlo y no deja guardar hasta entonces', () => {
  const html = view.nameDialogView();
  const plain = text(html);
  assert.match(html, /data-name-dialog/);
  assert.match(html, /data-name-warning[^>]*role="alert"/);
  assert.match(plain, /el nombre es definitivo/);
  assert.match(plain, /no podrás cambiarlo nunca más/);
  assert.match(plain, /visible para todos los jugadores/);
  assert.match(plain, /De 3 a 16 caracteres/);
  assert.match(plain, /No se puede repetir el nombre de otro entrenador/);
  assert.match(html, /data-name-agree/);
  assert.match(plain, /Entiendo que no podré cambiarlo nunca más/);
  assert.match(html, /data-name-save[^>]*disabled=""/, 'sin nombre válido y sin confirmar, el botón está desactivado');
  assert.match(plain, /Guardar para siempre/);
  assert.match(html, /data-name-cancel/);
  view.setLanguage('en');
  const english = text(view.nameDialogView());
  assert.match(english, /the name is final/);
  assert.match(english, /never be able to change it/);
  assert.match(english, /Save forever/);
  assert.doesNotMatch(english, /definitivo|nunca más|Guardar/);
});

test('ranking: columnas (posición, nombre con foto, victorias, empates, derrotas, % de victorias y Pokédex; sin «Gastado»), medallas y tu fila marcada', () => {
  const html = view.rankingView(sampleRows(), 'u-misty', 'Misty');
  const plain = text(html);
  for (const column of ['Pos.', 'Entrenador', 'Victorias', 'Empates', 'Derrotas', '% de victorias', 'Pokédex']) assert.match(plain, new RegExp(column.replace('%', '%')), column);
  assert.doesNotMatch(plain, /Gastado/, 'el dato de euros gastados ya no se enseña');
  assert.doesNotMatch(html, /data-rank-spent/);
  const rows = [...html.matchAll(/<tr[^>]*data-rank-row="(\d+)"[^>]*>([\s\S]*?)<\/tr>/g)];
  assert.deepEqual(rows.map(row => row[1]), ['1', '2', '3', '4']);
  const first = text(rows[0][2]);
  assert.match(first, /🥇/);
  assert.match(first, /Ash/);
  assert.match(first, /120/);
  assert.match(first, /151 \/ 151/, 'Pokédex: cartas que ha tenido / total');
  assert.doesNotMatch(first, /€/, 'sin euros');
  assert.match(html, /data-rank-winrate[^>]*>76,4 %</, 'Ash: 120 de 157 partidas');
  assert.match(html, /data-rank-winrate[^>]*>78,4 %</, 'Misty: 80 de 102');
  assert.match(html, /data-rank-winrate[^>]*>83,3 %</, 'Brock: 45 de 54');
  assert.match(html, /data-rank-winrate[^>]*>75 %</, 'Gary: 12 de 16');
  assert.match(rows[0][2], /data-rank-open/, 'cada entrenador se puede abrir para ver sus KPIs');
  assert.match(text(rows[1][2]), /🥈.*Misty/);
  assert.match(text(rows[2][2]), /🥉.*Brock/);
  assert.match(text(rows[3][2]), /^\s*4\s+Gary/, 'a partir del cuarto, el número');
  assert.match(rows[1][0], /data-rank-mine="true"/, 'tu fila está marcada');
  assert.doesNotMatch(rows[0][0], /data-rank-mine/);
  assert.match(html, /data-rank-wins[^>]*>120</);
  assert.match(html, /data-rank-draws[^>]*>7</);
  assert.match(html, /data-rank-losses[^>]*>30</);
  assert.doesNotMatch(html, /data-ranking-noname/, 'con nombre no se te pide elegirlo');
});

test('ficha de un entrenador (al pulsarlo en el ranking): partidas, % de victorias, victorias, derrotas, empates y Pokédex; nunca el correo ni los euros', () => {
  const [ash] = sampleRows();
  const html = view.playerKpisView({ row: ash, total: 151, mine: false, onClose() {} });
  const plain = text(html);
  assert.match(html, /data-player-kpis/);
  assert.match(html, /role="dialog"/);
  assert.match(plain, /Ash/);
  assert.match(plain, /Puesto n\.º 1 del ranking/);
  assert.match(html, /data-player-kpi="games"[\s\S]*?>157</, 'partidas jugadas = victorias + empates + derrotas');
  assert.match(html, /data-player-kpi="winrate"[\s\S]*?>76,4 %</);
  assert.match(plain, /120 de 157/);
  assert.match(html, /data-player-kpi="wins"[\s\S]*?>120</);
  assert.match(html, /data-player-kpi="losses"[\s\S]*?>30</);
  assert.match(html, /data-player-kpi="draws"[\s\S]*?>7</);
  assert.match(html, /data-player-kpi="dex"[\s\S]*?>151 \/ 151</);
  assert.doesNotMatch(plain, /Gastado|€|@/);
  assert.doesNotMatch(plain, /\(tú\)/);
  assert.match(text(view.playerKpisView({ row: ash, total: 151, mine: true, onClose() {} })), /\(tú\)/, 'tu propia ficha lo indica');
  const none = text(view.playerKpisView({ row: { ...ash, wins: 0, draws: 0, losses: 0 }, total: 151, mine: false, onClose() {} }));
  assert.match(none, /Todavía no tiene partidas registradas/);
  assert.doesNotMatch(none, /data-player-kpi="winrate"/);
});

test('ranking: sin nombre se te invita a elegirlo, vacío lo explica, y en inglés sale todo en inglés', () => {
  const noName = view.rankingView(sampleRows(), 'u-nuevo', null);
  assert.match(noName, /data-ranking-noname/);
  assert.match(noName, /data-ranking-choose-name/);
  assert.match(text(noName), /no apareces en el ranking/);
  const empty = view.rankingView([], 'u-nuevo', 'Ash');
  assert.match(empty, /data-ranking-empty/);
  assert.match(text(empty), /Todavía no hay nadie en el ranking/);
  assert.doesNotMatch(empty, /data-ranking-table/);
  view.setLanguage('en');
  const english = text(view.rankingView(sampleRows(), 'u-misty', 'Misty'));
  for (const word of ['Pos.', 'Trainer', 'Wins', 'Draws', 'Losses', '% of wins', 'Pokédex', 'Ranking', 'Refresh']) assert.match(english, new RegExp(word), word);
  assert.doesNotMatch(english, /Entrenador|Victorias|Gastado|Spent|Actualizar|Volver/);
  assert.match(english, /Back/);
});

test('menú: invita a elegir el nombre de entrenador si no lo tienes, tiene el botón del ranking, y el nombre y el correo viven en «Mi cuenta»', () => {
  const base = { hasCollection: true, onlineConfigured: true, deckIsCustom: false, onPlayAi() {}, onPlayOnline() {}, onOpenDeckBuilder() {}, onOpenAccount() {}, account: { email: 'ash@example.com', sync: 'synced' } };
  const withoutName = view.menuAccount({ ...base, trainerName: null, onChooseName() {}, onOpenRanking() {} });
  assert.match(withoutName, /data-choose-name/);
  assert.match(text(withoutName), /Elige tu nombre de entrenador para aparecer en el ranking/);
  assert.doesNotMatch(withoutName, /ash@example\.com/, 'el correo no sale en el menú');
  assert.match(withoutName, /data-menu-account="true"/);
  assert.match(withoutName, /data-menu-ranking/);
  assert.match(text(withoutName), /Ranking Los mejores entrenadores, ordenados por victorias/);
  const named = view.menuAccount({ ...base, trainerName: 'Ash_Ketchum', onChooseName() {}, onOpenRanking() {} });
  assert.doesNotMatch(named, /data-choose-name/);
  assert.match(view.accountMenuView({ email: 'ash@example.com', trainerName: 'Ash_Ketchum', avatar: null, sync: null, friendsAlerts: 0, profile: undefined, onChangeAvatar() {}, onRemoveAvatar() {}, onManageAccount() {}, onClose() {} }), /data-account-menu-name[^>]*>[\s\S]*Ash_Ketchum/, 'con nombre, el panel de la cuenta lo enseña');
  const guest = view.menuAccount({ ...base, account: { email: null }, onOpenRanking() {} });
  assert.doesNotMatch(guest, /data-choose-name/, 'un invitado no tiene nombre que elegir');
  assert.match(guest, /data-menu-ranking/, 'pero puede abrir el ranking (le pedirá iniciar sesión)');
  assert.doesNotMatch(view.menuAccount({ ...base, trainerName: 'Ash' }), /data-menu-ranking/, 'sin cuentas disponibles no hay ranking');
});

test('la aplicación conecta nombre y ranking: perfil con la sesión, diálogo en el menú y en el ranking y nombre de la cuenta en las salas', async () => {
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /useProfile\(uid, coll\.state, coll\.status === 'ready'\)/, 'el perfil solo se publica con la colección ya leída');
  assert.match(app, /<NameDialog onChoose=\{chooseName\}/);
  assert.match(app, /profile\.chooseName\(input\)/, 'el diálogo sigue pasando por el perfil para reservar el nombre');
  assert.match(app, /screen === 'ranking'/);
  assert.match(app, /onOpenAccount\('ranking'/, 'un invitado que abre el ranking pasa por iniciar sesión y vuelve');
  assert.match(app, /accountName=\{profile\.name\}/, 'el nombre de la cuenta llega a las salas');
  const hook = await readFile(new URL('../src/hooks/useProfile.ts', import.meta.url), 'utf8');
  assert.match(hook, /Tu cuenta ya tiene nombre y no se puede cambiar/, 'la aplicación tampoco deja cambiarlo');
  assert.match(hook, /status !== 'ready' \|\| !enabled/, 'no publica hasta tener leído el perfil y la colección');
});
