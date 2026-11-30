import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const entry = fileURLToPath(new URL('./fixtures/rooms-entry.ts', import.meta.url));
const databaseStub = fileURLToPath(new URL('./fixtures/fake-firebase-database.mjs', import.meta.url));
const serviceStub = fileURLToPath(new URL('./fixtures/fake-firebase-service.ts', import.meta.url));
const modules = fileURLToPath(new URL('../node_modules', import.meta.url));
const { build } = await import(pathToFileURL(join(modules, 'esbuild', 'lib', 'main.js')).href);

const rules = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));
const identity = await import(new URL('../src/online/identity.ts', import.meta.url));
const updates = await import(new URL('../src/online/matchUpdates.ts', import.meta.url));
const codec = await import(new URL('../src/online/syncCodec.ts', import.meta.url));
const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const game = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));
const collection = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemon.pokemonToCard);

const UID = { host: 'Ab1Cd2Ef3Gh4Ij5Kl6Mn7Op8Qr90', guest: 'Zy9Xw8Vu7Ts6Rq5Po4Nm3Lk2Ji10', eve: 'Qq1Ww2Ee3Rr4Tt5Yy6Uu7Ii8Oo90' };
const ID = Object.fromEntries(Object.entries(UID).map(([name, uid]) => [name, identity.accountPlayerId(uid)]));
const hand = seed => updates.dealOpeningHand(pokemon.buildPokemonDeck(collection, seededRng(seed)), seededRng(seed));
const STAKE = { 25: 2, 1: 1 };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

let directory;
let rooms;
let h;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-rooms-'));
  const outfile = join(directory, 'rooms.cjs');
  const stubs = {
    name: 'stubs',
    setup(builder) {
      builder.onResolve({ filter: /^firebase\/database$/ }, () => ({ path: databaseStub }));
      builder.onResolve({ filter: /firebaseService\.ts$/ }, () => ({ path: serviceStub }));
    },
  };
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', nodePaths: [modules], plugins: [stubs], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  rooms = createRequire(import.meta.url)(outfile);
  h = rooms.harness;
});
after(async () => { await rm(directory, { recursive: true, force: true }); });

function fresh() {
  const users = Object.fromEntries(Object.values(UID).map(uid => [uid, { owned: { 25: 3, 1: 2, 4: 1 }, meta: 'm' }]));
  h.load(rules, { users });
  h.setNow(1700000000000);
}

const rejected = async (promise, message) => {
  await assert.rejects(promise, error => /PERMISSION_DENIED/.test(String(error?.message ?? error)), message);
};

async function openMatch({ bet = 1 } = {}) {
  fresh();
  h.as(UID.host);
  const { code } = await rooms.createRoom(ID.host, 'Ash', hand(1), { name: 'Sala', bet, isPublic: true, ...(bet > 0 ? { stake: STAKE } : {}) });
  h.as(UID.guest);
  await rooms.joinRoom(code, ID.guest, 'Misty', hand(2), bet > 0 ? STAKE : undefined);
  return code;
}

test('partida completa con rooms.ts real y las reglas reales: sala, manos privadas, turnos, mensajes, presencia, abandono y cobro', async () => {
  fresh();
  h.as(UID.host);
  const { code } = await rooms.createRoom(ID.host, 'Ash', hand(1), { name: 'Sala', bet: 1, isPublic: true, stake: STAKE });
  assert.ok(h.peek(`lobby/${code}`), 'la sala se anuncia en el lobby');
  assert.deepEqual(h.pendingDisconnects, [{ path: `lobby/${code}`, uid: UID.host }], 'si el anfitrión se cae, Firebase la retira');
  const seenByHost = [];
  rooms.watchPublicState(code, state => seenByHost.push(state), () => undefined);

  h.as(UID.guest);
  const joined = await rooms.joinRoom(code, ID.guest, 'Misty', hand(2), STAKE);
  assert.equal(joined.room.status, 'playing');
  assert.equal(h.peek(`lobby/${code}`), null, 'al entrar el rival, la sala sale del lobby');
  assert.equal(h.peek(`rooms/${code}/guestId`), ID.guest);
  assert.ok(h.peek(`hands/${code}/${ID.host}`) && h.peek(`hands/${code}/${ID.guest}`), 'las dos manos están fuera de la sala');
  assert.equal(h.peek(`rooms/${code}/privateHands`), null);
  assert.equal(seenByHost.at(-1)?.turn, 0, 'el anfitrión recibe el estado público inicial en cuanto el invitado lo escribe');

  const guestHands = [];
  const guestErrors = [];
  rooms.watchPrivateHand(code, ID.guest, cards => guestHands.push(cards), error => guestErrors.push(error));
  const spied = [];
  rooms.watchPrivateHand(code, ID.host, cards => spied.push(cards), error => guestErrors.push(error));
  await tick();
  assert.equal(guestHands.length, 1);
  assert.deepEqual(guestHands[0].hand.map(card => card.id).sort(), hand(2).hand.map(card => card.id).sort(), 'cada uno recibe su mano');
  assert.equal(spied.length, 0, 'el invitado NO recibe la mano del anfitrión');
  assert.equal(guestErrors.length, 1);
  assert.match(guestErrors[0].message, /PERMISSION_DENIED/);

  const match = game.createMatch({ rng: seededRng(1) });
  const move = game.getLegalMoves(match)[0];
  const played = game.playCard(match, move.cardId, move.row, move.col);
  const last = codec.makeLastMove('P1', { cardName: 'x', row: move.row, col: move.col }, played.powerChanges);
  const seenByGuest = [];
  rooms.watchPublicState(code, state => seenByGuest.push(state), () => undefined);
  h.as(UID.host);
  await rooms.publishTurn(code, ID.host, played.state, last, { hand: played.state.hands.P1, deck: played.state.decks.P1 });
  assert.ok(seenByGuest.at(-1).turn >= 1, 'el invitado ve la jugada');
  h.as(UID.guest);
  await rejected(rooms.publishTurn(code, ID.host, played.state, last, { hand: [], deck: [] }), 'el invitado no puede vaciar la mano del anfitrión');

  const emotesAtGuest = [];
  const emotesAtHost = [];
  h.as(UID.guest);
  rooms.watchEmote(code, ID.host, signal => emotesAtGuest.push(signal));
  h.as(UID.host);
  rooms.watchEmote(code, ID.guest, signal => emotesAtHost.push(signal));
  await rooms.sendEmote(code, ID.host, 'laugh');
  assert.equal(emotesAtGuest.at(-1).emote.id, 'laugh', 'el invitado recibe el emote del anfitrión');
  await rejected(rooms.sendEmote(code, ID.host, 'sad'), 'un segundo emote al instante lo frena el servidor');
  h.setNow(h.now + 1600);
  await rooms.sendEmote(code, ID.host, 'sad');
  assert.equal(emotesAtGuest.at(-1).emote.id, 'sad');
  h.as(UID.guest);
  await rooms.sendEmote(code, ID.guest, 'stuck');
  assert.equal(emotesAtHost.at(-1).emote.id, 'stuck', 'el aviso de bloqueo llega al anfitrión');
  await rejected(rooms.sendEmote(code, ID.host, 'hi'), 'el invitado no habla por el anfitrión');

  const rivalGone = [];
  rooms.watchPresence(code, ID.host, gone => rivalGone.push(gone));
  h.as(UID.host);
  await rooms.announcePresence(code, ID.host);
  h.as(UID.guest);
  await rooms.announcePresence(code, ID.guest);
  assert.equal(rivalGone.at(-1), false);
  await rejected(rooms.declareForfeit(code, ID.host), 'reclamar la victoria con el anfitrión conectado');
  await h.disconnect(UID.host);
  assert.equal(rivalGone.at(-1), true, 'el invitado se entera de que el anfitrión se cayó');
  h.as(UID.guest);
  await rooms.declareForfeit(code, ID.host);

  const info = await rooms.readBetInfo(code);
  assert.equal(info.forfeit, ID.host);
  assert.equal(info.status, 'finished');
  assert.equal(await rooms.writeSettlement(code, ID.guest, { 25: 1 }), true, 'el ganador elige');
  assert.equal(await rooms.writeSettlement(code, ID.guest, { 1: 1 }), false, 'y solo una vez');
  h.as(UID.host);
  assert.equal(await rooms.writeSettlement(code, ID.host, { 25: 1 }), false, 'el perdedor no puede quitársela');
  assert.deepEqual((await rooms.readBetInfo(code)).settlement, { by: ID.guest, picks: { 25: 1 } });
});

test('cancelar la espera borra todo rastro: lobby, mano y sala; y un extraño no puede borrar la sala de otro', async () => {
  fresh();
  h.as(UID.host);
  const { code } = await rooms.createRoom(ID.host, 'Ash', hand(1), { name: 'Sala', bet: 1, isPublic: true, stake: STAKE });
  assert.ok(h.peek(`rooms/${code}`) && h.peek(`hands/${code}/${ID.host}`) && h.peek(`lobby/${code}`));
  h.as(UID.eve);
  await rooms.leaveRoomData(code);
  assert.ok(h.peek(`rooms/${code}`), 'un extraño no puede borrar la sala');
  assert.ok(h.peek(`hands/${code}/${ID.host}`), 'ni la mano');
  assert.ok(h.peek(`lobby/${code}`), 'ni el anuncio');
  h.as(UID.host);
  const before = h.log.length;
  await rooms.leaveRoomData(code);
  assert.equal(h.peek(`rooms/${code}`), null);
  assert.equal(h.peek(`hands/${code}`), null);
  assert.equal(h.peek(`lobby/${code}`), null);
  assert.deepEqual(h.pendingDisconnects, [], 'y ya no queda ningún aviso de desconexión pendiente');
  const order = h.log.slice(before).map(entry => entry.paths[0].split('/')[0]);
  assert.deepEqual(order, ['lobby', 'hands', 'rooms'], 'primero el lobby y la mano (mientras aún se es el anfitrión) y al final la sala');
});

test('si crear la sala falla a medias no queda nada a medio hacer', async () => {
  fresh();
  h.as(UID.host);
  await rejected(rooms.createRoom(ID.host, 'Ash', hand(1), { name: 'Sala', bet: 1, isPublic: true, stake: { 25: 9 } }), 'poner en juego más cartas de las que se tienen');
  assert.equal(h.peek('rooms'), null, 'la sala reservada se borra');
  assert.equal(h.peek('hands'), null);
  assert.equal(h.peek('lobby'), null);
});

test('el anfitrión se cae esperando rival: Firebase retira su anuncio del lobby y la sala sigue ahí', async () => {
  fresh();
  h.as(UID.host);
  const { code } = await rooms.createRoom(ID.host, 'Ash', hand(1), { name: 'Sala', bet: 0, isPublic: true });
  assert.ok(h.peek(`lobby/${code}`));
  await h.disconnect(UID.host);
  assert.equal(h.peek(`lobby/${code}`), null);
  assert.ok(h.peek(`rooms/${code}`));
});

test('unirse: a la propia sala, a una que no existe o a una ya completa se rechaza con el motivo, sin tocar nada', async () => {
  const code = await openMatch({ bet: 0 });
  const snapshot = JSON.stringify(h.peek(`rooms/${code}`));
  const reasons = async (uid, id, target) => { h.as(uid); try { await rooms.joinRoom(target, id, 'X', hand(3)); return 'ok'; } catch (error) { return error.reason ?? error.message; } };
  assert.equal(await reasons(UID.eve, ID.eve, code), 'ROOM_FULL');
  assert.equal(await reasons(UID.host, ID.host, code), 'OWN_ROOM');
  assert.equal(await reasons(UID.eve, ID.eve, 'ZZZZZ'), 'NOT_FOUND');
  assert.equal(await reasons(UID.eve, ID.eve, 'zz'), 'INVALID_CODE');
  assert.equal(JSON.stringify(h.peek(`rooms/${code}`)), snapshot, 'la sala no cambió');
  assert.equal(h.peek(`hands/${code}/${ID.eve}`), null, 'y el rechazado no dejó una mano');
});

test('recargar: el invitado que vuelve a entrar en su sala la reanuda sin reiniciar la partida', async () => {
  const code = await openMatch({ bet: 0 });
  const before = JSON.stringify(h.peek(`rooms/${code}/publicState`));
  h.as(UID.guest);
  const again = await rooms.joinRoom(code, ID.guest, 'Misty', hand(2));
  assert.equal(again.rejoin, true);
  assert.equal(JSON.stringify(h.peek(`rooms/${code}/publicState`)), before, 'el estado público no se tocó');
});
