import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applyUpdate, checkRead, checkWrite } from './fixtures/rules-engine.mjs';

const base = '../src/';
const rules = JSON.parse(await readFile(new URL(`${base}../database.rules.json`, import.meta.url), 'utf8'));
const { buildNewRoom, joinRoomTransition } = await import(new URL(`${base}online/roomModel.ts`, import.meta.url));
const { hostStartUpdate, guestStartUpdate, turnUpdate, forfeitUpdate, settlementValue, dealOpeningHand } = await import(new URL(`${base}online/matchUpdates.ts`, import.meta.url));
const { buildLobbyWire } = await import(new URL(`${base}online/lobbyModel.ts`, import.meta.url));
const { accountPlayerId } = await import(new URL(`${base}online/identity.ts`, import.meta.url));
const { initialCanonicalState } = await import(new URL(`${base}online/matchView.ts`, import.meta.url));
const { pokemonToCard, buildPokemonDeck, DECK_SIZE } = await import(new URL(`${base}game/pokemonCards.ts`, import.meta.url));
const { seededRng } = await import(new URL(`${base}game/deck.ts`, import.meta.url));
const { toCloud } = await import(new URL(`${base}game/cloudCollection.ts`, import.meta.url));
const { initialCollection } = await import(new URL(`${base}game/collection.ts`, import.meta.url));
const { makeLastMove } = await import(new URL(`${base}online/syncCodec.ts`, import.meta.url));

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemonToCard);
const NOW = 1700000000000;
const CODE = 'KNT42';
const HOST_UID = 'Xk3Lq9ZmP2aVbN7cRt5YhWd8EfG1';
const GUEST_UID = 'Qa7Wz1XsEd3CvRf5TgBy9HnUjM2K';
const HOST = accountPlayerId(HOST_UID);
const GUEST = accountPlayerId(GUEST_UID);
const hostAuth = { uid: HOST_UID };
const guestAuth = { uid: GUEST_UID };

const asFirebase = value => JSON.parse(JSON.stringify(value));
const userNode = owned => { const wire = toCloud({ ...initialCollection(), owned }); return { owned: wire.owned, meta: wire.meta, at: NOW }; };
/** Cada jugador tiene su propia colección: lo normal en una partida real (y lo que destapa las reglas que dependen de quién escribe). */
const HOST_OWNED = { 1: 2, 4: 2, 7: 2, 16: 2, 25: 1 };
const GUEST_OWNED = { 10: 1, 13: 1, 19: 1, 21: 1, 77: 2, 95: 1, 108: 1 };
const startDb = () => ({ users: { [HOST_UID]: asFirebase(userNode(HOST_OWNED)), [GUEST_UID]: asFirebase(userNode(GUEST_OWNED)) } });

/** Aplica una actualización multi-ruta ruta a ruta, como la comprueba Firebase; devuelve la base resultante o lanza con el motivo. */
function write(db, update, auth, label) {
  let current = db;
  for (const [path, value] of Object.entries(update)) {
    const result = checkWrite(rules, current, path, value === undefined ? null : asFirebase(value), auth);
    assert.ok(result.ok, `${label}: Firebase rechazaría la escritura en ${path} (${result.reason})`);
    current = result.root;
  }
  return current;
}

function fullFlow({ bet, isPublic, stakes }) {
  const deckHost = dealOpeningHand(buildPokemonDeck(catalog, seededRng(1)), seededRng(2));
  const deckGuest = dealOpeningHand(buildPokemonDeck(catalog, seededRng(3)), seededRng(4));
  let db = startDb();

  const room = buildNewRoom(HOST, 'Ash', NOW, { name: 'Sala de Ash', bet });
  db = write(db, { [`rooms/${CODE}`]: room }, hostAuth, 'reservar la sala');

  const lobby = isPublic ? buildLobbyWire(HOST, 'Ash', 'Sala de Ash', bet, NOW) : undefined;
  db = write(db, hostStartUpdate(CODE, HOST, deckHost, { ...(bet > 0 ? { stake: stakes.host } : {}), ...(lobby === undefined ? {} : { lobby }) }), hostAuth, 'el anfitrión guarda su mano');
  db = write(db, { [`rooms/${CODE}/presence/${HOST}`]: { disconnected: false, at: NOW } }, hostAuth, 'presencia del anfitrión');

  assert.ok(checkRead(rules, db, `rooms/${CODE}`, guestAuth), 'el invitado puede leer la sala');
  if (isPublic) assert.ok(checkRead(rules, db, 'lobby', guestAuth), 'el invitado puede leer el lobby');

  const transition = joinRoomTransition(asFirebase(db.rooms[CODE]), GUEST, 'Brock', NOW);
  assert.equal(transition.ok, true);
  db = write(db, { [`rooms/${CODE}/guestId`]: GUEST }, guestAuth, 'reservar el asiento de invitado (transacción solo sobre guestId)');
  db = write(db, guestStartUpdate(CODE, GUEST, deckGuest, NOW, { ...(bet > 0 ? { stake: stakes.guest } : {}), guestName: 'Brock' }), guestAuth, 'el invitado deja lista la partida');
  assert.equal(db.rooms[CODE].status, 'playing');
  assert.equal(db.rooms[CODE].guestId, GUEST);
  assert.equal(db.rooms[CODE].guestName, 'Brock');
  db = write(db, { [`rooms/${CODE}/presence/${GUEST}`]: { disconnected: false, at: NOW } }, guestAuth, 'presencia del invitado');

  const canonical = initialCanonicalState(DECK_SIZE, DECK_SIZE);
  db = write(db, turnUpdate(CODE, HOST, { ...canonical, turn: 1, current: 'AI' }, makeLastMove('P1', null), deckHost, NOW), hostAuth, 'turno del anfitrión');
  db = write(db, turnUpdate(CODE, GUEST, { ...canonical, turn: 2, current: 'P1' }, makeLastMove('AI', null), deckGuest, NOW), guestAuth, 'turno del invitado');
  db = write(db, { [`rooms/${CODE}/presence/${GUEST}`]: { disconnected: true, at: NOW } }, guestAuth, 'el invitado se marca como desconectado');
  db = write(db, forfeitUpdate(CODE, GUEST, NOW), hostAuth, 'abandono');
  if (bet > 0) db = write(db, { [`rooms/${CODE}/settlement`]: settlementValue(HOST, { 25: 1 }, NOW) }, hostAuth, 'el ganador elige las cartas');
  return db;
}

test('reglas simuladas: sala pública sin apuesta, desde crearla hasta abandonar', () => {
  fullFlow({ bet: 0, isPublic: true });
});

test('reglas simuladas: sala privada sin apuesta', () => {
  fullFlow({ bet: 0, isPublic: false });
});

test('reglas simuladas: sala con apuesta (la colección en juego de cada uno)', () => {
  fullFlow({ bet: 1, isPublic: true, stakes: { host: { 1: 2, 4: 2 }, guest: { 77: 2, 95: 1 } } });
});

test('reglas simuladas: sin sesión iniciada no se lee ni se escribe nada', () => {
  const db = startDb();
  assert.equal(checkRead(rules, db, `rooms/${CODE}`, null), false);
  assert.equal(checkRead(rules, db, 'lobby', null), false);
  assert.equal(checkWrite(rules, db, `rooms/${CODE}`, asFirebase(buildNewRoom(HOST, 'Ash', NOW)), null).ok, false);
  assert.equal(checkRead(rules, db, `users/${HOST_UID}`, hostAuth), true, 'cada uno lee lo suyo');
  assert.equal(checkRead(rules, db, `users/${HOST_UID}`, guestAuth), false, 'y no lo ajeno');
});

test('el simulador de reglas rechaza lo que Firebase rechazaría (que no sea siempre «sí»)', () => {
  const db = startDb();
  const room = asFirebase(buildNewRoom(HOST, 'Ash', NOW, { name: 'Sala' }));
  assert.equal(checkWrite(rules, db, `rooms/${CODE}`, room, hostAuth).ok, true);
  assert.equal(checkWrite(rules, db, `rooms/${CODE}`, { ...room, intruso: 1 }, hostAuth).ok, false, 'campo desconocido');
  assert.equal(checkWrite(rules, db, `rooms/${CODE}`, { ...room, status: 'otra' }, hostAuth).ok, false, 'estado inválido');
  assert.equal(checkWrite(rules, db, 'rooms/ABC', room, hostAuth).ok, false, 'código inválido');
  assert.equal(checkWrite(rules, db, `rooms/${CODE}`, { ...room, hostId: 'x' }, hostAuth).ok, false, 'id de jugador inválido');
  assert.equal(checkWrite(rules, db, `users/${HOST_UID}`, { owned: { 1: 2 }, meta: 'x' }, guestAuth).ok, false, 'no se escribe en la cuenta de otro');
  assert.equal(checkWrite(rules, db, `users/${HOST_UID}`, { owned: { 1: 100 }, meta: 'x' }, hostAuth).ok, false, 'más de 99 copias');
  const withRoom = write(db, { [`rooms/${CODE}`]: room }, hostAuth, 'sala');
  assert.equal(checkWrite(rules, withRoom, `rooms/${CODE}/stakes/${HOST}`, { 1: 2 }, hostAuth).ok, true, 'poner en juego lo que tienes');
  assert.equal(checkWrite(rules, withRoom, `rooms/${CODE}/stakes/${HOST}`, { 1: 3 }, hostAuth).ok, false, 'poner en juego más de lo que tienes');
  assert.equal(checkWrite(rules, withRoom, `rooms/${CODE}/stakes/${HOST}`, { 77: 1 }, hostAuth).ok, false, 'poner en juego lo que no tienes');
});

test('por qué unirse NO reescribe la sala entera: en una sala con apuesta las reglas rechazan al invitado que vuelve a escribir la colección del anfitrión', () => {
  const deckHost = dealOpeningHand(buildPokemonDeck(catalog, seededRng(1)), seededRng(2));
  let db = startDb();
  db = write(db, { [`rooms/${CODE}`]: buildNewRoom(HOST, 'Ash', NOW, { bet: 1 }) }, hostAuth, 'sala');
  db = write(db, hostStartUpdate(CODE, HOST, deckHost, { stake: { 1: 2, 4: 2 } }), hostAuth, 'mano y apuesta del anfitrión');
  const whole = joinRoomTransition(asFirebase(db.rooms[CODE]), GUEST, 'Brock', NOW).next;
  const result = checkWrite(rules, db, `rooms/${CODE}`, whole, guestAuth);
  assert.equal(result.ok, false, 'reescribir la sala entera con la identidad del invitado se rechaza');
  assert.match(result.reason, /permiso|stakes/, 'las reglas solo dejan crear la sala (o borrarla a su anfitrión), no reescribirla');
  assert.equal(checkWrite(rules, db, `rooms/${CODE}/guestId`, GUEST, guestAuth).ok, true, 'reservar solo el asiento sí se acepta');
});

test('reglas simuladas: un tercero no puede colarse en una sala con invitado ni cambiar ids ajenos a un formato inválido', () => {
  const db = fullFlow({ bet: 0, isPublic: false });
  const intruderAuth = { uid: 'Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2Rr1Q' };
  assert.equal(checkWrite(rules, db, `rooms/${CODE}/guestId`, 'pnoesvalido!!', intruderAuth).ok, false);
  assert.equal(checkWrite(rules, db, `rooms/${CODE}/status`, 'raro', hostAuth).ok, false);
});
