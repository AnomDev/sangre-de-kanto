import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applyUpdate, checkRead, checkWrite, setNow } from './fixtures/rules-engine.mjs';

const updates = await import(new URL('../src/online/matchUpdates.ts', import.meta.url));
const codec = await import(new URL('../src/online/syncCodec.ts', import.meta.url));
const roomModel = await import(new URL('../src/online/roomModel.ts', import.meta.url));
const lobbyModel = await import(new URL('../src/online/lobbyModel.ts', import.meta.url));
const identity = await import(new URL('../src/online/identity.ts', import.meta.url));
const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));

const rules = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));
const collection = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemon.pokemonToCard);
const { hostStartUpdate, guestStartUpdate, turnUpdate, forfeitUpdate, settlementValue, privateHandPath, presencePath, emotePath, stakePath, lobbyPath, roomRoot, dealOpeningHand } = updates;

const CODE = 'KNT42';
const START = 1700000000000;
let clock = START;
/** La hora del servidor en este momento (lo que Firebase escribe donde el cliente pone `stamp()`). */
const stamp = () => clock;
const plain = value => JSON.parse(JSON.stringify(value ?? null));

/**
 * Una base de datos simulada con las reglas reales. Una actualización multi-ruta es atómica: se comprueba cada ruta contra la base de datos
 * de antes de escribir (como `root` en Firebase) y solo si todas se aceptan se aplica.
 */
function createDb() {
  let tree = {};
  return {
    write(update, uid) {
      const auth = uid === null ? null : { uid };
      const clean = Object.fromEntries(Object.entries(update).map(([path, value]) => [path, plain(value)]));
      for (const [path, value] of Object.entries(clean)) {
        const result = checkWrite(rules, tree, path, value, auth);
        if (!result.ok) return { ok: false, reason: result.reason };
      }
      tree = applyUpdate(tree, clean);
      return { ok: true, reason: null };
    },
    canRead: (path, uid) => checkRead(rules, tree, path, uid === null ? null : { uid }),
    seed(path, value) { tree = applyUpdate(tree, { [path]: plain(value) }); },
    peek: path => path.split('/').reduce((node, key) => (node !== null && typeof node === 'object' && key in node ? node[key] : null), tree),
    get now() { return clock; },
    set now(value) { clock = value; setNow(value); },
  };
}
const UIDS = { host: 'Ab1Cd2Ef3Gh4Ij5Kl6Mn7Op8Qr90', guest: 'Zy9Xw8Vu7Ts6Rq5Po4Nm3Lk2Ji10', eve: 'Qq1Ww2Ee3Rr4Tt5Yy6Uu7Ii8Oo90' };
const ID = Object.fromEntries(Object.entries(UIDS).map(([name, uid]) => [name, identity.accountPlayerId(uid)]));
const hand = seed => dealOpeningHand(pokemon.buildPokemonDeck(collection, seededRng(seed)), seededRng(seed));
const STAKE = { 25: 2, 1: 1 };

/** Una base de datos con las tres cuentas (cada una con su colección) y, si se pide, la sala ya creada. */
function database() {
  clock = START;
  setNow(START);
  const db = createDb();
  for (const name of Object.keys(UIDS)) db.seed(`users/${UIDS[name]}`, { owned: { 25: 3, 1: 2, 4: 1 }, meta: 'm' });
  return db;
}

const createRoom = (db, { bet = 0, isPublic = true, uid = UIDS.host, hostId = ID.host } = {}) => {
  const room = roomModel.buildNewRoom(hostId, 'Ash', stamp(), { name: 'Sala de prueba', bet });
  const claimed = db.write({ [roomRoot(CODE)]: room }, uid);
  if (!claimed.ok) return { claimed };
  const lobby = isPublic ? lobbyModel.buildLobbyWire(hostId, 'Ash', 'Sala de prueba', bet, stamp()) : undefined;
  const started = db.write(hostStartUpdate(CODE, hostId, hand(1), { ...(bet > 0 ? { stake: STAKE } : {}), ...(lobby === undefined ? {} : { lobby }) }), uid);
  return { claimed, started };
};

const joinRoom = (db, { bet = 0, uid = UIDS.guest, guestId = ID.guest } = {}) => {
  const seat = db.write({ [`${roomRoot(CODE)}/guestId`]: guestId }, uid);
  if (!seat.ok) return { seat };
  const started = db.write(guestStartUpdate(CODE, guestId, hand(2), stamp(), { ...(bet > 0 ? { stake: STAKE } : {}), guestName: 'Misty' }), uid);
  return { seat, started };
};

function match(options = {}) {
  const db = database();
  const created = createRoom(db, options);
  assert.ok(created.claimed.ok && created.started.ok, `crear la sala: ${created.claimed.reason ?? created.started.reason}`);
  const joined = joinRoom(db, options);
  assert.ok(joined.seat.ok && joined.started.ok, `unirse: ${joined.seat.reason ?? joined.started.reason}`);
  return db;
}

const finishedTurn = (db, uid, id) => {
  const game = engine.pass(engine.pass(engine.createMatch()).state).state;
  return db.write(turnUpdate(CODE, id, game, codec.makeLastMove('AI', null), { hand: [], deck: [] }, stamp()), uid);
};
const denied = (result, message) => assert.equal(result.ok, false, `debería rechazarse: ${message}`);
const allowed = (result, message) => assert.ok(result.ok, `debería aceptarse: ${message} (${result.reason})`);

test('el flujo legítimo pasa por las reglas: crear con apuesta y lobby, unirse, presencia, turnos, mensajes y cobro', () => {
  const db = database();
  const created = createRoom(db, { bet: 1 });
  allowed(created.claimed, 'reservar el código de la sala');
  allowed(created.started, 'guardar mano, colección en juego y entrada del lobby');
  assert.ok(db.peek(lobbyPath(CODE)), 'la sala aparece en el lobby');
  const joined = joinRoom(db, { bet: 1 });
  allowed(joined.seat, 'reservar el asiento de invitado');
  allowed(joined.started, 'inicio de partida del invitado');
  assert.equal(db.peek(lobbyPath(CODE)), null, 'al entrar el invitado, la sala sale del lobby');
  assert.equal(db.peek(`${roomRoot(CODE)}/status`), 'playing');
  for (const [uid, id] of [[UIDS.host, ID.host], [UIDS.guest, ID.guest]]) allowed(db.write({ [presencePath(CODE, id)]: { disconnected: false, at: stamp() } }, uid), 'anunciar presencia');

  const game = engine.createMatch({ rng: seededRng(1) });
  const move = engine.getLegalMoves(game)[0];
  const played = engine.playCard(game, move.cardId, move.row, move.col);
  const last = codec.makeLastMove('P1', { cardName: 'x', row: move.row, col: move.col }, played.powerChanges);
  allowed(db.write(turnUpdate(CODE, ID.host, played.state, last, { hand: played.state.hands.P1, deck: played.state.decks.P1 }, stamp()), UIDS.host), 'jugada del anfitrión');
  allowed(db.write({ [emotePath(CODE, ID.host)]: { id: 'hi', at: stamp() } }, UIDS.host), 'emote del anfitrión');
  allowed(db.write({ [emotePath(CODE, ID.guest)]: { id: 'stuck', at: stamp() } }, UIDS.guest), 'emote del invitado');
  allowed(finishedTurn(db, UIDS.guest, ID.guest), 'última jugada del invitado (mano vacía incluida)');
  assert.equal(db.peek(`${roomRoot(CODE)}/status`), 'finished');
  allowed(db.write({ [`${roomRoot(CODE)}/settlement`]: settlementValue(ID.guest, { 25: 1 }, stamp()) }, UIDS.guest), 'el ganador elige sus cartas');
});

test('sin sesión no se lee ni se escribe nada', () => {
  const db = match({ bet: 1 });
  for (const path of [roomRoot(CODE), lobbyPath(CODE), 'lobby', privateHandPath(CODE, ID.host), `users/${UIDS.host}`]) assert.equal(db.canRead(path, null), false, path);
  denied(db.write({ [emotePath(CODE, ID.host)]: { id: 'hi', at: stamp() } }, null), 'emote sin sesión');
  denied(db.write({ [roomRoot(CODE)]: null }, null), 'borrar la sala sin sesión');
  const fresh = database();
  denied(fresh.write({ [roomRoot('ABCDE')]: roomModel.buildNewRoom(ID.host, 'Ash', stamp()) }, null), 'crear una sala sin sesión');
});

test('cada mano privada solo la lee su dueño: ni el rival ni un extraño, y las listas no se pueden recorrer', () => {
  const db = match();
  assert.equal(db.canRead(privateHandPath(CODE, ID.host), UIDS.host), true);
  assert.equal(db.canRead(privateHandPath(CODE, ID.guest), UIDS.guest), true);
  assert.equal(db.canRead(privateHandPath(CODE, ID.host), UIDS.guest), false, 'el invitado no ve la mano del anfitrión');
  assert.equal(db.canRead(privateHandPath(CODE, ID.guest), UIDS.host), false, 'el anfitrión no ve la mano del invitado');
  assert.equal(db.canRead(privateHandPath(CODE, ID.host), UIDS.eve), false);
  assert.equal(db.canRead(`hands/${CODE}`, UIDS.host), false, 'ni se puede leer la carpeta entera de la sala');
  assert.equal(db.canRead('hands', UIDS.host), false);
  assert.equal(db.canRead('rooms', UIDS.host), false, 'no se pueden listar las salas');
  assert.equal(db.canRead(roomRoot(CODE), UIDS.guest), true, 'la sala se puede leer con el código (hace falta para unirse)');
  assert.equal(JSON.stringify(db.peek(roomRoot(CODE))).includes('"hand"'), false, 'las manos ya no cuelgan de la sala');
});

test('nadie escribe la mano de otro, ni siendo jugador de la sala', () => {
  const db = match();
  denied(db.write(hostStartUpdate(CODE, ID.host, hand(5)), UIDS.guest), 'el invitado pisa la mano del anfitrión');
  denied(db.write(hostStartUpdate(CODE, ID.host, hand(5)), UIDS.eve), 'un extraño pisa la mano del anfitrión');
  denied(db.write({ [privateHandPath(CODE, ID.host)]: null }, UIDS.guest), 'el invitado borra la mano del anfitrión');
  denied(db.write(hostStartUpdate(CODE, ID.eve, hand(5)), UIDS.eve), 'un extraño se pone una mano en una sala que no es suya');
  allowed(db.write({ [privateHandPath(CODE, ID.host)]: codec.encodePrivateHand(hand(6).hand, hand(6).deck) }, UIDS.host), 'el dueño sí puede escribir la suya');
});

test('un extraño puede leer la sala con el código pero no modificarla ni destruirla', () => {
  const db = match({ bet: 1 });
  const attacks = {
    'cambiar el estado': { [`${roomRoot(CODE)}/status`]: 'finished' },
    'pisar el estado público': { [`${roomRoot(CODE)}/publicState`]: { v: 1, turn: 99, current: 'P1', passes: 0, status: 'finished', board: {}, hands: {}, decks: {} } },
    'tocar la hora': { [`${roomRoot(CODE)}/updatedAt`]: 1 },
    'reiniciar la partida': { [`${roomRoot(CODE)}/gameState`]: { started: false } },
    'declarar un abandono': { [`${roomRoot(CODE)}/forfeit`]: ID.guest },
    'cobrar la apuesta': { [`${roomRoot(CODE)}/settlement`]: settlementValue(ID.eve, { 25: 1 }, stamp()) },
    'meter una colección en juego': { [stakePath(CODE, ID.eve)]: { 25: 1 } },
    'borrar la sala': { [roomRoot(CODE)]: null },
    'borrar al invitado': { [`${roomRoot(CODE)}/guestId`]: null },
    'quedarse con el asiento': { [`${roomRoot(CODE)}/guestId`]: ID.eve },
    'presencia ajena': { [presencePath(CODE, ID.host)]: { disconnected: true, at: stamp() } },
    'emote ajeno': { [emotePath(CODE, ID.host)]: { id: 'laugh', at: stamp() } },
    'emote propio sin ser jugador': { [emotePath(CODE, ID.eve)]: { id: 'laugh', at: stamp() } },
    'cambiar el anfitrión': { [`${roomRoot(CODE)}/hostId`]: ID.eve },
    'cambiar la apuesta': { [`${roomRoot(CODE)}/bet`]: 0 },
    'sacar la sala del lobby': { [lobbyPath(CODE)]: null },
  };
  for (const [name, update] of Object.entries(attacks)) denied(db.write(update, UIDS.eve), name);
  assert.equal(db.peek(`${roomRoot(CODE)}/status`), 'playing', 'la sala sigue intacta');
});

test('un jugador no puede cambiar los datos fijos de la sala ni hacerse pasar por el otro', () => {
  const db = match({ bet: 1 });
  for (const [uid, who] of [[UIDS.host, 'el anfitrión'], [UIDS.guest, 'el invitado']]) {
    denied(db.write({ [`${roomRoot(CODE)}/hostId`]: ID.eve }, uid), `${who} cambia quién es el anfitrión`);
    denied(db.write({ [`${roomRoot(CODE)}/bet`]: 5 }, uid), `${who} sube la apuesta`);
    denied(db.write({ [`${roomRoot(CODE)}/roomName`]: 'otra' }, uid), `${who} renombra la sala`);
    denied(db.write({ [`${roomRoot(CODE)}/hostName`]: 'otro' }, uid), `${who} cambia el nombre del anfitrión`);
  }
  denied(db.write({ [roomRoot(CODE)]: null }, UIDS.guest), 'el invitado borra la sala del anfitrión');
  denied(db.write({ [`${roomRoot(CODE)}/guestName`]: 'Falso' }, UIDS.host), 'el anfitrión pone el nombre del invitado');
  denied(db.write({ [`${roomRoot(CODE)}/guestId`]: ID.host }, UIDS.host), 'el anfitrión se pone también de invitado');
  denied(db.write({ [presencePath(CODE, ID.guest)]: { disconnected: true, at: stamp() } }, UIDS.host), 'el anfitrión marca desconectado al invitado');
  denied(db.write({ [emotePath(CODE, ID.guest)]: { id: 'no', at: stamp() } }, UIDS.host), 'el anfitrión habla por el invitado');
  denied(db.write({ [stakePath(CODE, ID.guest)]: { 25: 1 } }, UIDS.host), 'el anfitrión cambia lo que el invitado pone en juego');
  allowed(db.write({ [`${roomRoot(CODE)}/guestName`]: 'Misty II' }, UIDS.guest), 'el invitado sí cambia su nombre');
});

test('reservar el asiento: no se suplanta a nadie, no se pisa a quien ya está y solo vale con la sala en espera', () => {
  const db = database();
  allowed(createRoom(db).started, 'crear la sala');
  denied(db.write({ [`${roomRoot(CODE)}/guestId`]: ID.guest }, UIDS.eve), 'un extraño reserva el asiento a nombre de otro');
  denied(db.write({ [`${roomRoot(CODE)}/guestId`]: ID.host }, UIDS.host), 'el anfitrión no puede ser su propio rival');
  denied(db.write({ [`${roomRoot(CODE)}/guestId`]: 'pabcdefabcdef' }, UIDS.guest), 'con un id que no es el de su cuenta');
  allowed(db.write({ [`${roomRoot(CODE)}/guestId`]: ID.guest }, UIDS.guest), 'reservar el asiento con el propio id');
  allowed(db.write({ [`${roomRoot(CODE)}/guestId`]: ID.guest }, UIDS.guest), 'volver a entrar tras recargar');
  denied(db.write({ [`${roomRoot(CODE)}/guestId`]: ID.eve }, UIDS.eve), 'un tercero pisa al invitado');
  const started = db.write(guestStartUpdate(CODE, ID.guest, hand(2), stamp(), { guestName: 'Misty' }), UIDS.guest);
  allowed(started, 'el inicio de partida del invitado');
  const full = database();
  allowed(createRoom(full).started, 'otra sala');
  allowed(joinRoom(full).started, 'ocupada por su invitado');
  denied(full.write({ [`${roomRoot(CODE)}/guestId`]: ID.eve }, UIDS.eve), 'una sala completa no admite a un tercero');
  const playing = database();
  allowed(createRoom(playing).started, 'sala en juego');
  playing.seed(`${roomRoot(CODE)}/status`, 'playing');
  denied(playing.write({ [`${roomRoot(CODE)}/guestId`]: ID.guest }, UIDS.guest), 'no se entra en una partida que ya empezó');
});

test('crear la sala: con el propio id, sin pisar una existente y solo el anfitrión puede cancelarla', () => {
  const db = database();
  denied(createRoom(db, { uid: UIDS.eve, hostId: ID.host }).claimed, 'crear una sala a nombre de otro');
  denied(db.write({ [roomRoot(CODE)]: { status: 'waiting' } }, UIDS.host), 'sala sin anfitrión');
  denied(db.write({ [roomRoot('abcde')]: roomModel.buildNewRoom(ID.host, 'Ash', stamp()) }, UIDS.host), 'código con minúsculas');
  denied(db.write({ [roomRoot('KNT4')]: roomModel.buildNewRoom(ID.host, 'Ash', stamp()) }, UIDS.host), 'código demasiado corto');
  const intruder = { ...roomModel.buildNewRoom(ID.host, 'Ash', stamp()), extra: 'x' };
  denied(db.write({ [roomRoot(CODE)]: intruder }, UIDS.host), 'campos desconocidos');
  allowed(createRoom(db).started, 'crear la sala legítima');
  denied(db.write({ [roomRoot(CODE)]: roomModel.buildNewRoom(ID.eve, 'Eve', stamp()) }, UIDS.eve), 'pisar una sala existente');
  denied(db.write({ [roomRoot(CODE)]: roomModel.buildNewRoom(ID.host, 'Ash', stamp()) }, UIDS.host), 'ni el propio anfitrión la reescribe de golpe');
  denied(db.write({ [roomRoot(CODE)]: null }, UIDS.eve), 'un extraño cancela la sala');
  allowed(db.write({ [lobbyPath(CODE)]: null, [privateHandPath(CODE, ID.host)]: null }, UIDS.host), 'el anfitrión retira lobby y mano');
  allowed(db.write({ [roomRoot(CODE)]: null }, UIDS.host), 'el anfitrión cancela su sala');
  assert.equal(db.peek(roomRoot(CODE)), null);
});

test('el lobby: solo lo toca quien tiene la sala, y la entrada lleva el id de quien la crea', () => {
  const db = database();
  allowed(createRoom(db, { bet: 5 }).started, 'sala pública');
  assert.equal(db.canRead('lobby', UIDS.eve), true, 'cualquiera con sesión ve las salas abiertas');
  denied(db.write({ [lobbyPath(CODE)]: null }, UIDS.eve), 'un extraño borra la entrada');
  denied(db.write({ [lobbyPath(CODE)]: lobbyModel.buildLobbyWire(ID.eve, 'Eve', 'Falsa', 0, stamp()) }, UIDS.eve), 'un extraño la sobrescribe');
  denied(db.write({ [lobbyPath('ABCDE')]: lobbyModel.buildLobbyWire(ID.eve, 'Eve', 'Huérfana', 0, stamp()) }, UIDS.eve), 'anuncia una sala que no existe');
  denied(db.write({ [lobbyPath(CODE)]: lobbyModel.buildLobbyWire(ID.eve, 'Ash', 'Suplantada', 5, stamp()) }, UIDS.host), 'el anfitrión anuncia la sala con el id de otro');
  allowed(db.write({ [lobbyPath(CODE)]: null }, UIDS.host), 'el anfitrión la retira');
});

test('abandonar: uno puede rendirse, pero no se le da la victoria a nadie contra un rival conectado', () => {
  const connected = match({ bet: 1 });
  for (const [uid, id] of [[UIDS.host, ID.host], [UIDS.guest, ID.guest]]) allowed(connected.write({ [presencePath(CODE, id)]: { disconnected: false, at: stamp() } }, uid), 'presencia');
  denied(connected.write(forfeitUpdate(CODE, ID.guest, stamp()), UIDS.host), 'reclamar la victoria con el rival conectado');
  denied(connected.write(forfeitUpdate(CODE, ID.host, stamp()), UIDS.eve), 'un extraño hace perder al anfitrión');
  denied(connected.write(forfeitUpdate(CODE, ID.eve, stamp()), UIDS.host), 'abandono atribuido a alguien que no juega');
  assert.equal(connected.peek(`${roomRoot(CODE)}/forfeit`), null);
  allowed(connected.write(forfeitUpdate(CODE, ID.host, stamp()), UIDS.host), 'rendirse uno mismo');
  denied(connected.write(forfeitUpdate(CODE, ID.guest, stamp()), UIDS.host), 'cambiar después a quién se le anotó el abandono');

  const gone = match({ bet: 1 });
  allowed(gone.write({ [presencePath(CODE, ID.guest)]: { disconnected: true, at: stamp() } }, UIDS.guest), 'el invitado se desconecta');
  allowed(gone.write(forfeitUpdate(CODE, ID.guest, stamp()), UIDS.host), 'reclamar la victoria con el rival desconectado');
  assert.equal(gone.peek(`${roomRoot(CODE)}/forfeit`), ID.guest);
  assert.equal(gone.peek(`${roomRoot(CODE)}/status`), 'finished');
});

test('el cobro de la apuesta: solo un jugador, con la partida terminada, a su nombre y una sola vez', () => {
  const db = match({ bet: 1 });
  const claim = (by, picks = { 25: 1 }) => ({ [`${roomRoot(CODE)}/settlement`]: settlementValue(by, picks, stamp()) });
  denied(db.write(claim(ID.guest), UIDS.guest), 'cobrar con la partida sin terminar');
  allowed(finishedTurn(db, UIDS.guest, ID.guest), 'terminar la partida');
  denied(db.write(claim(ID.eve), UIDS.eve), 'un extraño cobra');
  denied(db.write(claim(ID.host), UIDS.guest), 'cobrar a nombre del rival');
  denied(db.write(claim(ID.guest, { 25: 6 }), UIDS.guest), 'elegir más cartas de las permitidas');
  denied(db.write(claim(ID.guest, { abc: 1 }), UIDS.guest), 'elegir una carta que no existe');
  allowed(db.write(claim(ID.guest), UIDS.guest), 'el ganador cobra');
  denied(db.write(claim(ID.guest, { 1: 1 }), UIDS.guest), 'cambiar la elección ya hecha');
  denied(db.write(claim(ID.host), UIDS.host), 'el perdedor se la quita al ganador');
});

test('lo que cada jugador pone en juego no puede superar lo que tiene en su colección', () => {
  const db = database();
  allowed(createRoom(db).started, 'crear la sala');
  denied(db.write({ [stakePath(CODE, ID.host)]: { 25: 4 } }, UIDS.host), 'poner 4 cuando tiene 3');
  denied(db.write({ [stakePath(CODE, ID.host)]: { 999: 1 } }, UIDS.host), 'una carta que no tiene');
  allowed(db.write({ [stakePath(CODE, ID.host)]: { 25: 3, 1: 2 } }, UIDS.host), 'poner justo lo que tiene');
});

test('los mensajes rápidos: solo los jugadores, a su nombre, con hora del servidor, de la lista y a un ritmo razonable', () => {
  const db = match();
  const send = (uid, id, value) => db.write({ [emotePath(CODE, id)]: value }, uid);
  allowed(send(UIDS.host, ID.host, { id: 'laugh', at: stamp() }), 'primer mensaje');
  denied(send(UIDS.host, ID.host, { id: 'sad', at: stamp() }), 'otro al instante (spam)');
  db.now += 500;
  denied(send(UIDS.host, ID.host, { id: 'sad', at: stamp() }), 'otro a los 500 ms');
  db.now += 1500;
  allowed(send(UIDS.host, ID.host, { id: 'sad', at: stamp() }), 'otro pasado un tiempo');
  allowed(send(UIDS.guest, ID.guest, { id: 'stuck', at: stamp() }), 'el rival tiene su propio ritmo');
  db.now += 5000;
  denied(send(UIDS.host, ID.host, { id: 'insulto', at: stamp() }), 'texto fuera de la lista');
  denied(send(UIDS.host, ID.host, { id: '<script>', at: stamp() }), 'código en el id');
  denied(send(UIDS.host, ID.host, { id: 'hi', at: 12345 }), 'hora inventada por el cliente');
  denied(send(UIDS.host, ID.host, { id: 'hi', at: stamp(), texto: 'hola' }), 'campos extra');
  denied(send(UIDS.host, ID.host, { id: 'hi' }), 'sin hora');
  allowed(send(UIDS.host, ID.host, { id: 'hi', at: stamp() }), 'un mensaje correcto después de los rechazos');
});

test('una sala terminada no vuelve a estar en juego y los campos desconocidos se rechazan', () => {
  const db = match();
  allowed(finishedTurn(db, UIDS.guest, ID.guest), 'terminar la partida');
  denied(db.write({ [`${roomRoot(CODE)}/status`]: 'playing' }, UIDS.host), 'reabrir una partida terminada');
  denied(db.write({ [`${roomRoot(CODE)}/status`]: 'waiting' }, UIDS.guest), 'devolverla a la espera');
  denied(db.write({ [`${roomRoot(CODE)}/chat`]: { a: 'hola' } }, UIDS.host), 'un nodo que el juego no usa');
  denied(db.write({ [`${roomRoot(CODE)}/status`]: 'ganada' }, UIDS.host), 'un estado inventado');
  denied(db.write({ 'hands/ABCDE/pabcdefabcdefab': { hand: { a: 1 } } }, UIDS.host), 'una mano de una sala que no existe');
  denied(db.write({ [`${roomRoot(CODE)}/updatedAt`]: 'ayer' }, UIDS.host), 'una hora que no es un número');
});

test('la colección de cada cuenta sigue siendo solo suya', () => {
  const db = database();
  assert.equal(db.canRead(`users/${UIDS.host}`, UIDS.host), true);
  assert.equal(db.canRead(`users/${UIDS.host}`, UIDS.eve), false);
  denied(db.write({ [`users/${UIDS.host}/owned/25`]: 99 }, UIDS.eve), 'otro jugador toca mi colección');
  allowed(db.write({ [`users/${UIDS.host}`]: { owned: { 25: 5 }, meta: 'm', at: stamp() } }, UIDS.host), 'yo guardo mi colección');
});
