import { test } from 'node:test';
import assert from 'node:assert/strict';

const codes = await import(new URL('../src/online/roomCode.ts', import.meta.url));
const model = await import(new URL('../src/online/roomModel.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));

const { generateRoomCode, normalizeRoomCode, isValidRoomCode, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } = codes;
const { buildNewRoom, createRoomWith, RoomCreateError } = model;

test('el alfabeto no tiene símbolos confusos ni repetidos y el código tiene 5 caracteres', () => {
  assert.equal(ROOM_CODE_LENGTH, 5);
  assert.equal(new Set(ROOM_CODE_ALPHABET).size, ROOM_CODE_ALPHABET.length);
  assert.doesNotMatch(ROOM_CODE_ALPHABET, /[01OIL]/);
  for (let index = 0; index < 300; index++) {
    const code = generateRoomCode();
    assert.equal(code.length, 5);
    assert.ok(isValidRoomCode(code), code);
  }
});

test('con un generador fijo el código es reproducible y los extremos del alfabeto son alcanzables', () => {
  assert.equal(generateRoomCode(() => 0), 'AAAAA');
  assert.equal(generateRoomCode(() => 0.999999), '99999');
  const rng = seededRng(7);
  assert.equal(generateRoomCode(seededRng(7)), generateRoomCode(seededRng(7)));
  assert.ok(isValidRoomCode(generateRoomCode(rng)));
});

test('los códigos generados con crypto se reparten (no salen todos iguales)', () => {
  const seen = new Set(Array.from({ length: 200 }, () => generateRoomCode()));
  assert.ok(seen.size > 190);
});

test('normalizar quita espacios y guiones y pasa a mayúsculas; validar rechaza lo que no es un código', () => {
  assert.equal(normalizeRoomCode(' knt-42 '), 'KNT42');
  assert.equal(normalizeRoomCode('k n t 4 2'), 'KNT42');
  assert.ok(isValidRoomCode('KNT42'));
  for (const bad of ['', 'KNT4', 'KNT422', 'knt42', 'KNT4O', 'KNT 42', 'KNT/2', '../..', 'KNT4.', 'KN$42']) assert.equal(isValidRoomCode(bad), false, bad);
});

test('una sala nueva espera rival: status waiting, anfitrión, sin invitado y estado de partida vacío', () => {
  const room = buildNewRoom('pabc', 'Ash', 123);
  assert.deepEqual(room, { status: 'waiting', hostId: 'pabc', hostName: 'Ash', guestId: null, gameState: { started: false }, updatedAt: 123 });
});

test('sin nombre de entrenador no se escribe el campo (Firebase rechaza undefined) y el nombre se sanea', () => {
  const room = buildNewRoom('pabc', '   ', 1);
  assert.equal('hostName' in room, false);
  assert.ok(Object.values(room).every(value => value !== undefined));
  assert.equal(buildNewRoom('pabc', '<Ash>', 1).hostName, 'Ash');
  const marker = { '.sv': 'timestamp' };
  assert.equal(buildNewRoom('pabc', '', marker).updatedAt, marker);
});

test('crear la sala reserva el primer código libre y devuelve código y datos', async () => {
  const claims = [];
  const claim = async (code, room) => { claims.push([code, room]); return true; };
  const result = await createRoomWith(claim, 'pabc', 'Misty', 5, { random: () => 0 });
  assert.equal(result.code, 'AAAAA');
  assert.equal(claims.length, 1);
  assert.equal(claims[0][0], 'AAAAA');
  assert.deepEqual(result.room, buildNewRoom('pabc', 'Misty', 5));
});

test('si el código ya existe se prueba otro distinto hasta encontrar uno libre', async () => {
  const taken = new Set();
  const tried = [];
  const rng = seededRng(42);
  const claim = async code => { tried.push(code); if (tried.length < 4) { taken.add(code); return false; } return !taken.has(code); };
  const result = await createRoomWith(claim, 'pabc', '', 0, { random: rng });
  assert.equal(tried.length, 4);
  assert.equal(result.code, tried[3]);
  assert.equal(new Set(tried).size, 4, 'cada intento usa un código nuevo');
});

test('si todos los intentos chocan se lanza RoomCreateError y no se sigue indefinidamente', async () => {
  let calls = 0;
  await assert.rejects(createRoomWith(async () => { calls++; return false; }, 'pabc', '', 0, { random: () => 0, maxAttempts: 3 }), RoomCreateError);
  assert.equal(calls, 3);
});

test('un fallo de red al reservar se propaga tal cual', async () => {
  await assert.rejects(createRoomWith(async () => { throw new Error('sin conexión'); }, 'pabc', '', 0), /sin conexión/);
});

const { parseRoom, joinRoomTransition, joinRoomWith, JoinRoomError, JOIN_ERROR_MESSAGES } = model;

const waitingRoom = (extra = {}) => ({ status: 'waiting', hostId: 'phost', hostName: 'Ash', gameState: { started: false }, updatedAt: 1, ...extra });

/**
 * Base de datos simulada con lo que necesita unirse a una sala: leer la sala y reservar el asiento (transacción solo sobre `guestId`). `reads` y `claims`
 * cuentan las llamadas; `staleRead` hace que `read` devuelva siempre la sala como estaba al empezar (dos invitados que leen a la vez).
 */
function fakeDb(initial = {}, { staleRead = false } = {}) {
  const rooms = { ...initial };
  const snapshot = JSON.parse(JSON.stringify(initial));
  const log = { reads: 0, claims: [], writes: 0 };
  const port = {
    read: async code => { log.reads++; return (staleRead ? snapshot[code] : rooms[code]) ?? null; },
    claimSeat: async (code, guestId) => {
      log.claims.push([code, guestId]);
      const room = rooms[code];
      if (room === undefined) return false;
      if (room.guestId === undefined || room.guestId === null) { rooms[code] = { ...room, guestId }; return true; }
      return room.guestId === guestId;
    },
  };
  return { rooms, port, log };
}

test('parseRoom normaliza lo que guarda Firebase: campos ausentes son null y descarta salas corruptas', () => {
  assert.deepEqual(parseRoom(waitingRoom()), { status: 'waiting', hostId: 'phost', hostName: 'Ash', guestId: null, guestName: '' });
  assert.equal(parseRoom(waitingRoom({ guestId: 'pguest', guestName: ' Misty ' })).guestId, 'pguest');
  assert.equal(parseRoom(waitingRoom({ guestId: 'pguest', guestName: ' Misty ' })).guestName, 'Misty');
  for (const bad of [null, undefined, 5, 'x', [], {}, { status: 'waiting' }, { status: 'raro', hostId: 'p' }, { status: 'waiting', hostId: '' }]) assert.equal(parseRoom(bad), null);
});

test('entrar en una sala en espera asigna guestId, pasa a playing y conserva el resto de campos', () => {
  const transition = joinRoomTransition(waitingRoom(), 'pguest', 'Misty', 99);
  assert.equal(transition.ok, true);
  assert.equal(transition.rejoin, false);
  assert.deepEqual(transition.next, { status: 'playing', hostId: 'phost', hostName: 'Ash', guestId: 'pguest', guestName: 'Misty', gameState: { started: false }, updatedAt: 99 });
  assert.equal('guestName' in joinRoomTransition(waitingRoom(), 'pguest', '  ', 99).next, false);
});

test('motivos de rechazo: sala inexistente, propia, completa o que ya no está en espera', () => {
  const reason = (current, id = 'pguest') => joinRoomTransition(current, id, '', 1).reason;
  assert.equal(reason(null), 'NOT_FOUND');
  assert.equal(reason({ basura: true }), 'NOT_FOUND');
  assert.equal(reason(waitingRoom(), 'phost'), 'OWN_ROOM');
  assert.equal(reason(waitingRoom({ status: 'playing', guestId: 'otro' })), 'ROOM_FULL');
  assert.equal(reason(waitingRoom({ status: 'finished' })), 'NOT_WAITING');
  assert.equal(reason(waitingRoom({ status: 'playing' })), 'NOT_WAITING');
});

test('el invitado que ya estaba dentro puede volver a entrar (recarga) sin cambiar la sala', () => {
  const playing = waitingRoom({ status: 'playing', guestId: 'pguest' });
  const transition = joinRoomTransition(playing, 'pguest', 'Misty', 5);
  assert.equal(transition.ok, true);
  assert.equal(transition.rejoin, true);
  assert.equal(transition.next, playing);
});

test('unirse con un código con espacios y minúsculas encuentra la sala, reserva el asiento y la devuelve en playing', async () => {
  const db = fakeDb({ KNT42: waitingRoom() });
  const result = await joinRoomWith(db.port, ' knt-42 ', 'pguest', 'Misty', 7);
  assert.equal(result.code, 'KNT42');
  assert.equal(result.rejoin, false);
  assert.equal(result.room.status, 'playing');
  assert.equal(result.room.guestId, 'pguest');
  assert.equal(result.room.guestName, 'Misty');
  assert.deepEqual(db.log.claims, [['KNT42', 'pguest']]);
  assert.equal(db.rooms.KNT42.guestId, 'pguest', 'el asiento queda reservado');
  assert.equal(db.rooms.KNT42.status, 'waiting', 'el resto (status, nombre, mano...) lo escribe el invitado en su actualización de inicio, no la reserva');
});

test('un código mal formado se rechaza antes de tocar la base de datos', async () => {
  let touched = false;
  const port = { read: async () => { touched = true; return null; }, claimSeat: async () => { touched = true; return false; } };
  for (const bad of ['', 'ABC', 'ABCDEF', '../..', 'KNT4O']) {
    await assert.rejects(joinRoomWith(port, bad, 'pguest', '', 1), error => error instanceof JoinRoomError && error.reason === 'INVALID_CODE' && error.message === JOIN_ERROR_MESSAGES.INVALID_CODE);
  }
  assert.equal(touched, false);
});

test('unirse a una sala inexistente no la crea y da NOT_FOUND', async () => {
  const db = fakeDb();
  await assert.rejects(joinRoomWith(db.port, 'KNT42', 'pguest', '', 1), error => error.reason === 'NOT_FOUND');
  assert.deepEqual(db.rooms, {});
  assert.deepEqual(db.log.claims, [], 'no reserva nada en una sala que no existe');
});

test('si dos invitados compiten, solo entra el primero y el segundo recibe ROOM_FULL', async () => {
  const db = fakeDb({ KNT42: waitingRoom() });
  const first = await joinRoomWith(db.port, 'KNT42', 'pguest1', '', 1);
  assert.equal(first.room.guestId, 'pguest1');
  await assert.rejects(joinRoomWith(db.port, 'KNT42', 'pguest2', '', 2), error => error.reason === 'ROOM_FULL');
  assert.equal(db.rooms.KNT42.guestId, 'pguest1');
});

test('si dos invitados leen la sala a la vez, solo uno consigue el asiento (la reserva es atómica)', async () => {
  const db = fakeDb({ KNT42: waitingRoom() }, { staleRead: true });
  const results = await Promise.allSettled([joinRoomWith(db.port, 'KNT42', 'pguest1', '', 1), joinRoomWith(db.port, 'KNT42', 'pguest2', '', 2)]);
  assert.deepEqual(results.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  const rejected = results.find(result => result.status === 'rejected');
  assert.equal(rejected.reason.reason, 'ROOM_FULL');
  assert.equal(db.rooms.KNT42.guestId, results.find(result => result.status === 'fulfilled').value.room.guestId);
});

test('el invitado que ya tenía el asiento vuelve a entrar sin reservar otra vez, y la sala en espera avisa de que falta su inicio', async () => {
  const db = fakeDb({ KNT42: waitingRoom({ guestId: 'pguest' }) });
  const again = await joinRoomWith(db.port, 'KNT42', 'pguest', 'Misty', 3);
  assert.equal(again.rejoin, true);
  assert.equal(again.room.status, 'waiting', 'la primera vez no llegó a escribir el inicio: quien llama debe completarlo');
  assert.deepEqual(db.log.claims, []);
  const started = fakeDb({ KNT42: waitingRoom({ status: 'playing', guestId: 'pguest' }) });
  assert.equal((await joinRoomWith(started.port, 'KNT42', 'pguest', 'Misty', 3)).room.status, 'playing');
});

test('el anfitrión no puede unirse a su propia sala ni se modifica nada', async () => {
  const db = fakeDb({ KNT42: waitingRoom() });
  await assert.rejects(joinRoomWith(db.port, 'KNT42', 'phost', '', 1), error => error.reason === 'OWN_ROOM');
  assert.deepEqual(db.log.claims, []);
  assert.equal(db.rooms.KNT42.status, 'waiting');
});
