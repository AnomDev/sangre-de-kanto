import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const emotes = await import(new URL('../src/online/emotes.ts', import.meta.url));
const updates = await import(new URL('../src/online/matchUpdates.ts', import.meta.url));
const identity = await import(new URL('../src/online/identity.ts', import.meta.url));
const rules = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));
const { EMOTES, EMOTE_COOLDOWN_MS, emoteById, parseEmote, createEmoteReceiver } = emotes;
const rule = rules.rules.rooms.$code.emotes.$playerId;

const entry = fileURLToPath(new URL('./fixtures/render-entry.tsx', import.meta.url));
const modules = fileURLToPath(new URL('../node_modules', import.meta.url));
const { build } = await import(pathToFileURL(join(modules, 'esbuild', 'lib', 'main.js')).href);

let directory;
let view;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-emotes-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => { await rm(directory, { recursive: true, force: true }); });

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('la lista de mensajes rápidos: ids únicos, sin huecos y con el aviso de bloqueo', () => {
  const ids = EMOTES.map(emote => emote.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const emote of EMOTES) {
    assert.match(emote.id, /^[a-z]+$/);
    assert.ok(emote.glyph.length > 0 && emote.label.length > 0 && emote.showMs > 0);
    assert.equal(emoteById(emote.id), emote);
  }
  assert.equal(emoteById('inventado'), null);
  const stuck = emoteById('stuck');
  assert.ok(stuck, 'existe el mensaje de bloqueo');
  assert.match(stuck.label, /bloquead/i);
  assert.ok(stuck.showMs > Math.max(...EMOTES.filter(emote => emote.id !== 'stuck').map(emote => emote.showMs)), 'el aviso de bloqueo se queda más tiempo a la vista');
});

test('las reglas de Firebase aceptan exactamente los ids de la lista', () => {
  const source = /matches\(\/(\^\([^)]+\)\$)\//.exec(rule.id['.validate'])[1];
  const regex = new RegExp(source);
  for (const emote of EMOTES) assert.ok(regex.test(emote.id), `las reglas rechazan ${emote.id}`);
  const allowed = source.slice(2, -2).split('|');
  assert.deepEqual([...allowed].sort(), EMOTES.map(emote => emote.id).sort(), 'ninguna regla de más ni de menos');
  for (const bad of ['', 'LAUGH', 'laugh ', 'hi|no', '<script>', 'x'.repeat(200)]) assert.equal(regex.test(bad), false, bad);
});

test('las reglas exigen hora del servidor, no dejan campos extra y limitan el ritmo por debajo del enfriamiento del cliente', () => {
  assert.match(rule.at['.validate'], /newData\.val\(\) === now/);
  assert.equal(rule.$other['.validate'], false);
  assert.match(rule['.validate'], /hasChildren\(\['id', 'at'\]\)/);
  const minimum = Number(/>= data\.val\(\) \+ (\d+)/.exec(rule.at['.validate'])[1]);
  assert.ok(minimum <= EMOTE_COOLDOWN_MS, 'si el servidor pidiera más espera que el cliente, un envío legítimo se rechazaría');
  assert.ok(minimum >= 500, 'y el límite del servidor sigue frenando el spam');
  assert.ok(rule['.validate'].includes(/matches\(\/(\^p\[a-z0-9\]\{12,40\}\$)\//.exec(rules.rules.rooms.$code.hostId['.validate'])[1]));
});

test('la ruta del emote cuelga de la sala y de cada jugador, y el id de jugador cumple las reglas', () => {
  const id = identity.createPlayerId();
  assert.equal(updates.emotePath('KNT42', id), `rooms/KNT42/emotes/${id}`);
  assert.notEqual(updates.emotePath('KNT42', 'pa'.padEnd(20, 'a')), updates.emotePath('KNT42', 'pb'.padEnd(20, 'b')));
});

test('parseEmote: lee un emote válido y descarta lo que no lo es', () => {
  assert.deepEqual(parseEmote({ id: 'laugh', at: 1000 }), { emote: emoteById('laugh'), at: 1000 });
  for (const bad of [null, undefined, 'laugh', 42, {}, { id: 'laugh' }, { at: 1 }, { id: 'nope', at: 1 }, { id: 7, at: 1 }, { id: 'laugh', at: '1' }, { id: 'laugh', at: NaN }, { id: 'laugh', at: Infinity }]) {
    assert.equal(parseEmote(bad), null, JSON.stringify(bad));
  }
});

test('el receptor ignora lo que ya había al entrar y enseña solo los mensajes nuevos, una vez cada uno', () => {
  const receive = createEmoteReceiver();
  const sad = parseEmote({ id: 'sad', at: 100 });
  assert.equal(receive(sad), null, 'lo que el rival dijo antes de que entraras no se enseña');
  assert.equal(receive(sad), null, 'una relectura (reconexión) tampoco');
  assert.equal(receive(parseEmote({ id: 'sad', at: 90 })), null, 'ni uno más antiguo');
  assert.equal(receive(parseEmote({ id: 'laugh', at: 200 })), emoteById('laugh'));
  assert.equal(receive(parseEmote({ id: 'laugh', at: 200 })), null, 'el mismo mensaje no se repite');
  assert.equal(receive(parseEmote({ id: 'laugh', at: 300 })), emoteById('laugh'), 'el mismo emote otra vez, con otra hora, sí');
  assert.equal(receive(null), null);
});

test('el receptor sin mensajes previos enseña el primero que llegue', () => {
  const receive = createEmoteReceiver();
  assert.equal(receive(null), null);
  assert.equal(receive(parseEmote({ id: 'stuck', at: 5 })), emoteById('stuck'));
});

test('dos jugadores: lo que envía uno lo ve el otro, y nadie ve su propio mensaje como recibido', () => {
  const database = new Map();
  const listeners = new Map();
  const write = (path, value) => { database.set(path, value); for (const listener of listeners.get(path) ?? []) listener(parseEmote(value)); };
  const listen = (path, listener) => { listeners.set(path, [...(listeners.get(path) ?? []), listener]); listener(parseEmote(database.get(path))); };
  const host = identity.createPlayerId();
  const guest = identity.createPlayerId();
  const seenByHost = [];
  const seenByGuest = [];
  const hostReceives = createEmoteReceiver();
  const guestReceives = createEmoteReceiver();
  listen(updates.emotePath('KNT42', guest), signal => { const emote = hostReceives(signal); if (emote) seenByHost.push(emote.id); });
  listen(updates.emotePath('KNT42', host), signal => { const emote = guestReceives(signal); if (emote) seenByGuest.push(emote.id); });
  write(updates.emotePath('KNT42', host), { id: 'hi', at: 1000 });
  write(updates.emotePath('KNT42', guest), { id: 'stuck', at: 2500 });
  write(updates.emotePath('KNT42', host), { id: 'hi', at: 4000 });
  assert.deepEqual(seenByGuest, ['hi', 'hi']);
  assert.deepEqual(seenByHost, ['stuck']);
});

test('la barra: sin mensajes solo muestra el botón y el panel está cerrado', () => {
  const html = view.emoteBarView(null, null);
  assert.match(html, /data-emote-toggle/);
  assert.match(html, /aria-expanded="false"/);
  assert.doesNotMatch(html, /data-emote-panel/);
  assert.doesNotMatch(html, /data-emote-incoming/);
  assert.doesNotMatch(html, /data-emote-sent/);
});

test('la barra: el mensaje del rival lleva su nombre; el de bloqueo sale en rojo', () => {
  const normal = view.emoteBarView('laugh', null);
  assert.match(normal, /data-emote-incoming="laugh"/);
  assert.match(text(normal), /Ash: Jajaja/);
  assert.doesNotMatch(normal, /border-red-400/);
  const stuck = view.emoteBarView('stuck', null);
  assert.match(stuck, /data-emote-incoming="stuck"/);
  assert.match(text(stuck), /Ash: Se me ha bloqueado la partida/);
  assert.match(stuck, /border-red-400/);
});

test('la barra: enseña lo que yo envié y avisa si no se pudo enviar', () => {
  assert.match(view.emoteBarView(null, 'nice'), /data-emote-sent/);
  const failed = view.emoteBarView(null, null, { failed: true });
  assert.match(failed, /role="alert"/);
  assert.match(text(failed), /No se pudo enviar/);
});
