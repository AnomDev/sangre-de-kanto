import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const roomCode = await import(new URL('../src/online/roomCode.ts', import.meta.url));
const identity = await import(new URL('../src/online/identity.ts', import.meta.url));
const rules = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));
const { ROOM_CODE_ALPHABET, generateRoomCode } = roomCode;
const room = rules.rules.rooms.$code;

test('las reglas de Firebase no permiten leer ni escribir fuera de rooms, lobby y users y no dejan listar las salas', () => {
  assert.equal(rules.rules['.read'], false);
  assert.equal(rules.rules['.write'], false);
  assert.equal(rules.rules.rooms['.read'], undefined, 'sin lectura en rooms: no se puede listar');
  assert.equal(room['.read'], 'auth != null', 'para leer una sala hay que haber iniciado sesión');
  assert.equal(room['.write'], 'auth != null');
  assert.equal(room.$other['.validate'], false, 'sin campos desconocidos');
});

test('la expresión de los códigos de las reglas coincide con el alfabeto y la longitud de los códigos generados', () => {
  const source = /matches\(\/(\^\[[^\]]+\]\{5\}\$)\//.exec(room['.validate'])[1];
  const regex = new RegExp(source);
  for (let index = 0; index < 200; index++) assert.ok(regex.test(generateRoomCode()));
  for (const symbol of ROOM_CODE_ALPHABET) assert.ok(regex.test(symbol.repeat(5)), symbol);
  for (const bad of ['', 'KNT4', 'KNT422', 'knt42', 'KNT40', 'KNT4O', 'KNT41', 'KNT4I', 'KNT4L']) assert.equal(regex.test(bad), false, bad);
});

test('la expresión de los ids de jugador de las reglas acepta los ids generados', () => {
  const source = /matches\(\/(\^p\[a-z0-9\]\{12,40\}\$)\//.exec(room.hostId['.validate'])[1];
  const regex = new RegExp(source);
  for (let index = 0; index < 100; index++) assert.ok(regex.test(identity.createPlayerId()));
  for (const path of [room.guestId['.validate'], room.privateHands.$playerId['.validate'], room.presence.$playerId['.validate']]) assert.ok(path.includes(source));
  for (const bad of ['', 'p', '../x', 'Pabcdefabcdef', 'p'.padEnd(60, 'a')]) assert.equal(regex.test(bad), false, bad);
});

test('el límite de nombre de las reglas cubre 20 caracteres Unicode (hasta 40 unidades UTF-16, p. ej. emojis)', () => {
  const limit = Number(/length <= (\d+)/.exec(room.hostName['.validate'])[1]);
  assert.equal(limit, Number(/length <= (\d+)/.exec(room.guestName['.validate'])[1]));
  assert.ok(identity.sanitizeName('😀'.repeat(60)).length <= limit, 'un nombre de emojis saneado cabe en el límite de las reglas');
  assert.ok(identity.sanitizeName('x'.repeat(60)).length <= limit);
});

test('las reglas conocen todos los nodos que escribe el código y ningún otro', async () => {
  const written = new Set();
  for (const file of ['matchUpdates.ts', 'roomModel.ts', 'rooms.ts']) {
    const text = await readFile(new URL(`../src/online/${file}`, import.meta.url), 'utf8');
    for (const match of text.matchAll(/(?:\$\{roomRoot\(code\)\}|`rooms\/\$\{code\}|`\$\{roomRoot\(code\)\})\/(\w+)/g)) written.add(match[1]);
  }
  const known = new Set(Object.keys(room).filter(key => !key.startsWith('.') && key !== '$other'));
  for (const node of written) assert.ok(known.has(node), `el nodo ${node} no está en las reglas`);
  for (const node of ['status', 'hostId', 'guestId', 'updatedAt', 'gameState', 'publicState', 'privateHands', 'presence']) assert.ok(known.has(node), node);
});
