import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seededRng } from '../src/game/deck.ts';
import { createMatch, getLegalMoves, pass, playCard } from '../src/game/gameEngine.ts';
import { DECK_SIZE, buildPokemonDeck } from '../src/game/pokemonCards.ts';
import type { GameState } from '../src/game/types.ts';
import { LOBBY_MAX_AGE_MS, LOBBY_MAX_ROOMS, buildLobbyWire, parseBetInfo, parseLobby, roomTitle, sanitizeRoomName } from '../src/online/lobbyModel.ts';
import { buildCanonicalState, initialCanonicalState, mirrorBoard, mirrorState, reconcilePrivate, viewOf } from '../src/online/matchView.ts';
import { dealOpeningHand, forfeitUpdate, guestStartUpdate, hostStartUpdate, onlineDeckProblem, privateHandPath, publicStatePath, turnUpdate } from '../src/online/matchUpdates.ts';
import { JoinRoomError, buildNewRoom, createRoomWith, joinRoomTransition, joinRoomWith, parseRoom } from '../src/online/roomModel.ts';
import { ROOM_CODE_ALPHABET, generateRoomCode, isValidRoomCode, normalizeRoomCode } from '../src/online/roomCode.ts';
import { accountPlayerId, createPlayerId, getPlayerId, sanitizeName, setAccountId } from '../src/online/identity.ts';
import { SEATS, otherSeat, playerAt, seatOf, toEngine, toSeat } from '../src/online/seats.ts';
import { decodeCard, decodePrivateHand, decodePublicState, encodeCard, encodePrivateHand, encodePublicState, makeLastMove } from '../src/online/syncCodec.ts';
import { catalog } from './_util.ts';

const NOW = 1_700_000_000_000;
const newGame = (seed: number): GameState => {
  const rng = seededRng(seed);
  return createMatch({ decks: { P1: buildPokemonDeck(catalog, rng), AI: buildPokemonDeck(catalog, rng) }, rng });
};
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

test('CÓDIGOS DE SALA: 5 caracteres sin confusiones, y todos los generados son válidos', () => {
  assert.equal(ROOM_CODE_ALPHABET.length, 31);
  for (const banned of ['0', 'O', '1', 'I', 'L']) assert.ok(!ROOM_CODE_ALPHABET.includes(banned), banned);
  const rng = seededRng(81);
  const seen = new Set<string>();
  for (let index = 0; index < 2000; index++) {
    const code = generateRoomCode(rng);
    assert.ok(isValidRoomCode(code), code);
    seen.add(code);
    assert.ok(isValidRoomCode(generateRoomCode()), 'con crypto');
  }
  assert.ok(seen.size > 1900, `solo ${seen.size} códigos distintos de 2000`);
  assert.equal(normalizeRoomCode(' ab-cd e '), 'ABCDE');
  for (const bad of ['', 'ABCD', 'ABCDEF', 'ABCD0', 'abcde', 'AB CD', 'ABCD-', '😀😀😀😀😀']) assert.equal(isValidRoomCode(bad), false, bad);
});

test('IDENTIDAD: el id de una cuenta es estable, válido como clave de Firebase y no se puede forzar', () => {
  const id = accountPlayerId('AbC123xyz9876543210ABCDEF');
  assert.ok(id !== null && /^p[a-z0-9]{12,40}$/.test(id), `${id}`);
  assert.equal(accountPlayerId('AbC123xyz9876543210ABCDEF'), id);
  assert.equal(accountPlayerId('corto'), null);
  assert.equal(accountPlayerId('../../etc/passwd'), null);
  assert.equal(accountPlayerId(''), null);
  assert.ok(/^p[a-z0-9]{24}$/.test(createPlayerId()));
  setAccountId('AbC123xyz9876543210ABCDEF');
  assert.equal(getPlayerId(null), id);
  setAccountId(null);
  assert.notEqual(getPlayerId(null), id);
  assert.equal(sanitizeName('  Ash\u0007  <b>Ketchum</b>  '), 'Ash bKetchum/b');
  assert.equal(sanitizeName('x'.repeat(50)).length, 20);
});

test('SALAS: una sala nueva espera rival y el nombre y la apuesta solo se guardan si existen', () => {
  const plain = buildNewRoom('pa'.padEnd(13, 'a'), '', NOW);
  assert.deepEqual([plain.status, plain.guestId, plain.bet, plain.hostName, plain.roomName], ['waiting', null, undefined, undefined, undefined]);
  const full = buildNewRoom('pa'.padEnd(13, 'a'), 'Ash', NOW, { name: 'Mi sala', bet: 5 });
  assert.deepEqual([full.hostName, full.roomName, full.bet], ['Ash', 'Mi sala', 5]);
  assert.equal(buildNewRoom('pa'.padEnd(13, 'a'), 'Ash', NOW, { bet: 0 }).bet, undefined);
  assert.equal(JSON.stringify(plain).includes('undefined'), false);
});

test('SALAS: crear reintenta si el código está ocupado y se rinde tras los intentos', async () => {
  const taken = new Set<string>();
  const rng = seededRng(82);
  const claim = async (code: string): Promise<boolean> => (taken.has(code) ? false : (taken.add(code), true));
  const first = await createRoomWith(claim, 'phost'.padEnd(13, 'x'), 'Ash', NOW, { random: rng });
  assert.ok(isValidRoomCode(first.code));
  await assert.rejects(createRoomWith(async () => false, 'phost'.padEnd(13, 'x'), 'Ash', NOW, { maxAttempts: 3 }));
});

test('SALAS: unirse: sala inexistente, la propia, llena, ya empezada, recarga del invitado y éxito', () => {
  const host = 'phost'.padEnd(13, 'a');
  const guest = 'pguest'.padEnd(13, 'b');
  const waiting = { ...buildNewRoom(host, 'Ash', NOW), guestId: null };
  const join = (current: unknown, who: string) => joinRoomTransition(current, who, 'Misty', NOW);
  assert.deepEqual(join(null, guest), { ok: false, reason: 'NOT_FOUND' });
  assert.deepEqual(join({ basura: true }, guest), { ok: false, reason: 'NOT_FOUND' });
  assert.deepEqual(join(waiting, host), { ok: false, reason: 'OWN_ROOM' });
  const ok = join(waiting, guest);
  assert.ok(ok.ok && !ok.rejoin && (ok.next as { status: string }).status === 'playing' && (ok.next as { guestName: string }).guestName === 'Misty');
  const playing = ok.ok ? ok.next : null;
  assert.deepEqual(join(playing, 'pother'.padEnd(13, 'c')), { ok: false, reason: 'ROOM_FULL' });
  const again = join(playing, guest);
  assert.ok(again.ok && again.rejoin);
  assert.deepEqual(join({ ...waiting, status: 'finished' }, guest), { ok: false, reason: 'NOT_WAITING' });
});

test('SALAS: joinRoomWith valida el código, reserva el asiento una vez y dos invitados a la vez no entran los dos', async () => {
  const host = 'phost'.padEnd(13, 'a');
  const room: Record<string, unknown> = { ...buildNewRoom(host, 'Ash', NOW), guestId: null };
  let seat: string | null = null;
  const port = { read: async () => json(room), claimSeat: async (_code: string, id: string) => (seat === null || seat === id ? ((seat = id), true) : false) };
  await assert.rejects(joinRoomWith(port, 'mal', 'pguest'.padEnd(13, 'b'), 'M', NOW), (error) => error instanceof JoinRoomError && error.reason === 'INVALID_CODE');
  const [a, b] = await Promise.allSettled([joinRoomWith(port, 'abcde', 'pguest'.padEnd(13, 'b'), 'M', NOW), joinRoomWith(port, 'ABCDE', 'pother'.padEnd(13, 'c'), 'N', NOW)]);
  assert.equal([a, b].filter((result) => result.status === 'fulfilled').length, 1, 'entraron los dos');
  const failed = [a, b].find((result) => result.status === 'rejected') as PromiseRejectedResult;
  assert.ok(failed.reason instanceof JoinRoomError && failed.reason.reason === 'ROOM_FULL');
});

test('SALAS: parseRoom normaliza lo que devuelve Firebase y descarta lo corrupto', () => {
  assert.equal(parseRoom(null), null);
  assert.equal(parseRoom({ status: 'raro', hostId: 'x' }), null);
  assert.equal(parseRoom({ status: 'waiting', hostId: '' }), null);
  assert.deepEqual(parseRoom({ status: 'waiting', hostId: 'abc', hostName: 'Ash<>' }), { status: 'waiting', hostId: 'abc', hostName: 'Ash', guestId: null, guestName: '' });
});

test('ASIENTOS: P1 es el anfitrión, P2 el invitado, y las traducciones son involutivas', () => {
  assert.deepEqual([...SEATS], ['P1', 'P2']);
  for (const seat of SEATS) { assert.equal(toSeat(toEngine(seat)), seat); assert.equal(otherSeat(otherSeat(seat)), seat); }
  const room = { hostId: 'h', guestId: 'g' };
  assert.deepEqual([seatOf('h', room), seatOf('g', room), seatOf('x', room)], ['P1', 'P2', null]);
  assert.deepEqual([playerAt('P1', room), playerAt('P2', room), playerAt('P2', { hostId: 'h', guestId: null })], ['h', 'g', null]);
});

test('LOBBY: lo que se publica se lee igual, y se ignoran salas viejas, propias o mal formadas', () => {
  const wire = buildLobbyWire('phost'.padEnd(13, 'a'), 'Ash', '  Sala   de   prueba ', 5, NOW);
  assert.equal(wire.name, 'Sala de prueba');
  const parsed = parseLobby({ ABCDE: wire, FGHJK: { ...wire, at: NOW - LOBBY_MAX_AGE_MS - 1 }, MNPQR: { ...wire, hostId: 'pme'.padEnd(13, 'z') }, STUVW: { ...wire, bet: 3 }, XYZ23: 'x', abc: wire, 'ABCD': wire }, NOW + 1000, 'pme'.padEnd(13, 'z'));
  assert.deepEqual(parsed.map((entry) => entry.code), ['ABCDE']);
  assert.equal(roomTitle('', 'Ash'), 'Sala de Ash');
  assert.equal(roomTitle('', ''), 'Sala sin nombre');
  assert.equal(sanitizeRoomName('a\u0000b<c>'), 'abc');
  assert.ok(sanitizeRoomName('x'.repeat(100)).length <= 30);
});

test('LOBBY: ordena de la más nueva a la más antigua y limita a 50 salas', () => {
  const rooms: Record<string, unknown> = {};
  const rng = seededRng(83);
  for (let index = 0; index < 120; index++) rooms[generateRoomCode(rng)] = buildLobbyWire(`p${String(index).padStart(13, 'a')}`, 'J', 'S', 0, NOW - index * 1000);
  const list = parseLobby(rooms, NOW);
  assert.ok(list.length <= LOBBY_MAX_ROOMS);
  for (let index = 1; index < list.length; index++) assert.ok(list[index - 1].at >= list[index].at);
  assert.deepEqual(parseLobby(null, NOW), []);
  assert.deepEqual(parseLobby([], NOW), []);
});

test('APUESTA de una sala: se lee solo lo válido', () => {
  const info = parseBetInfo({ roomName: 'X', bet: 5, status: 'finished', forfeit: 'pa', stakes: { pa: { '25': 2, '9999999': 1, '4': 0 } }, settlement: { by: 'pa', picks: { '25': 1, '4': 9 } } });
  assert.ok(info !== null);
  assert.equal(info.bet, 5);
  assert.deepEqual(info.stakes.pa, { '25': 2 });
  assert.deepEqual(info.settlement, { by: 'pa', picks: { '25': 1 } });
  assert.equal(parseBetInfo(null), null);
  assert.equal(parseBetInfo({ bet: 7 })?.bet, 0);
});

test('ESPEJO: es una involución exacta y no pierde nada (partidas reales a mitad)', () => {
  const rng = seededRng(84);
  for (let seed = 1; seed <= 20; seed++) {
    let game = newGame(seed);
    for (let step = 0; step < seed * 2 && game.status === 'playing'; step++) {
      const moves = getLegalMoves(game);
      const result = moves.length === 0 ? pass(game) : playCard(game, moves[Math.floor(rng() * moves.length)].cardId, ...(() => { const m = moves[Math.floor(rng() * moves.length)]; return [m.row, m.col] as const; })());
      if (result.ok) game = result.state;
    }
    assert.deepEqual(mirrorState(mirrorState(game)), game, `semilla ${seed}`);
    assert.deepEqual(mirrorBoard(mirrorBoard(game.board)), game.board);
    assert.deepEqual(viewOf('P1', game), game);
    assert.deepEqual(viewOf('P2', viewOf('P2', game)), game);
  }
});

test('FORMATO DE RED: cada una de las 493 cartas sobrevive al viaje por Firebase', () => {
  for (const card of catalog) {
    const back = decodeCard(json(encodeCard(card)));
    assert.ok(back !== null, `carta ${card.id} ${card.name}`);
    assert.equal(back.id, card.id);
    assert.equal(back.cost, card.cost);
    assert.equal(back.power, card.power);
    assert.deepEqual(back.influencePattern, card.influencePattern);
    assert.deepEqual(back.ability, card.ability);
  }
  assert.equal(onlineDeckProblem(buildPokemonDeck(catalog, seededRng(1))), null);
  assert.ok(onlineDeckProblem(buildPokemonDeck(catalog, seededRng(1)).slice(1)) !== null);
});

test('FORMATO DE RED: una carta con datos manipulados se rechaza', () => {
  const good = json(encodeCard(catalog[24]));
  assert.ok(decodeCard(good) !== null);
  for (const evil of [{ ...good, c: 9 }, { ...good, p: 999 }, { ...good, a: '9,9' }, { ...good, a: 'x' }, { ...good, id: '../x' }, { ...good, n: '' }, { ...good, n: 'x'.repeat(60) }, { ...good, t: 'FUEGO!' }, { ...good, ab: 'HACK', v: 1 }, { ...good, ab: 'BUFF_ALLIES', v: 99 }, { ...good, ci: 'abc' }, null, 'x', []]) {
    assert.equal(decodeCard(evil), null, JSON.stringify(evil)?.slice(0, 60));
  }
  assert.equal(decodeCard({ ...good, imageUrl: 'http://evil' })?.imageUrl?.startsWith('https://raw.githubusercontent.com/PokeAPI/'), true, 'la imagen siempre se reconstruye, no se acepta una URL ajena');
});

test('PARTIDA ENTERA por la red: cada turno se publica, se lee y da el mismo estado (20 partidas)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = seededRng(900 + seed);
    const hostDeck = buildPokemonDeck(catalog, rng);
    const guestDeck = buildPokemonDeck(catalog, rng);
    const start = dealOpeningHand(hostDeck, rng);
    assert.equal(start.hand.length + start.deck.length, DECK_SIZE);
    let game = createMatch({ decks: { P1: hostDeck, AI: guestDeck }, rng, firstPlayer: 'P1' });
    const initial = decodePublicState(json(encodePublicState(initialCanonicalState(DECK_SIZE, DECK_SIZE), null)));
    assert.ok(initial !== null && initial.handCounts.P1 === 6 && initial.deckCounts.P1 === 9 && initial.handCounts.AI === 5 && initial.deckCounts.AI === 10, `semilla ${seed}: el anfitrión empieza robando`);
    for (let turn = 0; turn < 200 && game.status === 'playing'; turn++) {
      const moves = getLegalMoves(game);
      const mover = game.current;
      const before = game;
      let result = moves.length === 0 ? pass(game) : (() => { const move = moves[Math.floor(rng() * moves.length)]; return playCard(game, move.cardId, move.row, move.col, move.copy, move.into); })();
      assert.ok(result.ok);
      game = result.state;
      const last = makeLastMove(mover, null);
      const wire = json(encodePublicState(game, last));
      const decoded = decodePublicState(wire);
      assert.ok(decoded !== null, `semilla ${seed} turno ${turn}`);
      assert.deepEqual(decoded.board, game.board, `tablero distinto en turno ${turn}`);
      assert.equal(decoded.turn, game.turn);
      assert.equal(decoded.current, game.current);
      assert.equal(decoded.status, game.status);
      assert.deepEqual([decoded.handCounts.P1, decoded.handCounts.AI, decoded.deckCounts.P1, decoded.deckCounts.AI], [game.hands.P1.length, game.hands.AI.length, game.decks.P1.length, game.decks.AI.length]);
      for (const seat of SEATS) {
        const player = toEngine(seat);
        const hand = decodePrivateHand(json(encodePrivateHand(before.hands[player], before.decks[player])));
        assert.ok(hand !== null);
      }
      const built = buildCanonicalState(decoded, 'P1', { hand: game.hands.P1, deck: game.decks.P1 });
      assert.ok(built !== null, 'la vista del anfitrión no cuadra');
      assert.deepEqual(built.state.board, game.board);
      assert.equal(built.state.hands.AI.length, game.hands.AI.length, 'el relleno del rival debe tener su tamaño');
    }
    assert.equal(game.status, 'finished');
  }
});

test('MANO PRIVADA: repetidas o inválidas se rechazan, y un nodo ausente es una mano vacía', () => {
  const deck = buildPokemonDeck(catalog, seededRng(2));
  const wire = json(encodePrivateHand(deck.slice(0, 5), deck.slice(5)));
  const back = decodePrivateHand(wire);
  assert.ok(back !== null && back.hand.length === 5 && back.deck.length === 10);
  assert.deepEqual(decodePrivateHand(null), { hand: [], deck: [] });
  assert.equal(decodePrivateHand({ hand: [json(encodeCard(deck[0])), json(encodeCard(deck[0]))] }), null, 'cartas repetidas');
  assert.equal(decodePrivateHand({ hand: [{ id: 'x' }] }), null);
  assert.equal(decodePrivateHand('x'), null);
});

test('RECONCILIAR la mano: roba del mazo propio lo que el público dice que robé, y rechaza lo que no cuadra', () => {
  const deck = buildPokemonDeck(catalog, seededRng(3));
  const mine = { hand: deck.slice(0, 5), deck: deck.slice(5) };
  const drawn = reconcilePrivate(mine, 6, 9);
  assert.ok(drawn !== null && drawn.hand.length === 6 && drawn.deck.length === 9 && drawn.hand[5].id === deck[5].id);
  assert.deepEqual(reconcilePrivate(mine, 5, 10), mine);
  assert.equal(reconcilePrivate(mine, 4, 10), null, 'menos cartas de las que tengo');
  assert.equal(reconcilePrivate(mine, 6, 10), null, 'mazo de tamaño distinto');
  assert.equal(reconcilePrivate(mine, 20, 0), null);
});

test('ESCRITURAS: cada actualización toca solo sus rutas y nunca la mano del rival', () => {
  const hostId = 'phost'.padEnd(13, 'a');
  const guestId = 'pguest'.padEnd(13, 'b');
  const game = newGame(5);
  const cards = { hand: game.hands.P1, deck: game.decks.P1 };
  const host = hostStartUpdate('ABCDE', hostId, cards, { stake: { '25': 1 }, lobby: { name: 'x' } });
  assert.deepEqual(Object.keys(host).sort(), ['hands/ABCDE/' + hostId, 'lobby/ABCDE', 'rooms/ABCDE/stakes/' + hostId].sort());
  const start = guestStartUpdate('ABCDE', guestId, cards, NOW, { guestName: 'Misty' });
  assert.equal(start['rooms/ABCDE/status'], 'playing');
  assert.equal(start['lobby/ABCDE'], null, 'la sala sale del lobby al empezar');
  assert.ok(!Object.keys(start).some((key) => key.includes(hostId)), 'el invitado no toca lo del anfitrión');
  const turn = turnUpdate('ABCDE', hostId, { ...game, status: 'finished' }, makeLastMove('P1', null), cards, NOW);
  assert.equal(turn['rooms/ABCDE/status'], 'finished');
  assert.ok(Object.keys(turn).includes(publicStatePath('ABCDE')) && Object.keys(turn).includes(privateHandPath('ABCDE', hostId)));
  assert.equal(turnUpdate('ABCDE', hostId, game, makeLastMove('P1', null), cards, NOW)['rooms/ABCDE/status'], undefined);
  assert.deepEqual(forfeitUpdate('ABCDE', guestId, NOW), { 'rooms/ABCDE/forfeit': guestId, 'rooms/ABCDE/status': 'finished', 'rooms/ABCDE/updatedAt': NOW });
});
