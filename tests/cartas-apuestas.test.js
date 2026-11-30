import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const drops = await import(new URL('../src/game/drops.ts', import.meta.url));
const collection = await import(new URL('../src/game/collection.ts', import.meta.url));
const bets = await import(new URL('../src/game/bets.ts', import.meta.url));
const builder = await import(new URL('../src/game/deckbuilder.ts', import.meta.url));
const lobby = await import(new URL('../src/online/lobbyModel.ts', import.meta.url));
const roomModel = await import(new URL('../src/online/roomModel.ts', import.meta.url));
const updates = await import(new URL('../src/online/matchUpdates.ts', import.meta.url));
const identity = await import(new URL('../src/online/identity.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));
const rules = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));

const { pokemonToCard } = pokemon;
const { STARTER_COLLECTION } = drops;
const { initialCollection, claimReward, parseCollection, saveCollection, loadCollection, COLLECTION_STORAGE_KEY } = collection;
const { BET_OPTIONS, isBet, betLabel, pickCount, maxGiveable, canAffordBet, requiredPicks, canPick, validatePicks, applyBetLoss, applyBetWin, registerOwe, clearOwes, expiredOwes, OWES_MAX_AGE_MS } = bets;
const { canFieldDeck } = builder;
const { ROOM_NAME_MAX, LOBBY_MAX_AGE_MS, LOBBY_MAX_ROOMS, sanitizeRoomName, roomTitle, buildLobbyWire, parseLobby, parseBetInfo } = lobby;
const { buildNewRoom, createRoomWith } = roomModel;

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8')).map(pokemonToCard);
const byId = id => catalog.find(card => card.id === String(id));
const stateWith = owned => ({ ...initialCollection(), owned });
const totalCopies = owned => Object.values(owned).reduce((sum, count) => sum + count, 0);
const fakeStorage = () => {
  const data = {};
  return { data, getItem: key => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = value; } };
};
const rich = () => ({ ...STARTER_COLLECTION, 13: 3, 10: 3, 19: 3, 21: 2, 72: 4, 54: 3, 11: 2, 14: 2, 66: 1, 92: 1, 98: 2, 60: 2 });
/** Exactamente un mazo mínimo: 7 de coste 1, 5 de coste 2 y 3 de coste 3, una copia de cada una. No se puede dar nada. */
const minimal = () => {
  const owned = {};
  for (const [cost, amount] of [[1, 7], [2, 5], [3, 3]]) catalog.filter(card => card.cost === cost).slice(0, amount).forEach(card => { owned[card.id] = 1; });
  return owned;
};
/** El mazo inicial sin las dos cartas de coste 2 de Johto y Hoenn: queda justo con las cinco de Kanto, así que ninguna de ellas se puede dar. */
const tight = () => {
  const owned = { ...STARTER_COLLECTION };
  delete owned['215'];
  delete owned['315'];
  return owned;
};
const HOST = 'pabcdefabcdef1';
const GUEST = 'pfedcbafedcba2';

test('las apuestas son tres: sin apuesta, una carta o cinco', () => {
  assert.deepEqual([...BET_OPTIONS], [0, 1, 5]);
  for (const bet of BET_OPTIONS) assert.equal(isBet(bet), true);
  for (const bad of [2, 3, 4, 6, -1, 1.5, '1', null, undefined, NaN]) assert.equal(isBet(bad), false, String(bad));
  assert.equal(betLabel(0), 'Sin apuesta');
  assert.equal(betLabel(1), 'Apuesta: 1 carta');
  assert.equal(betLabel(5), 'Apuesta: 5 cartas');
});

test('cuántas cartas se pueden dar: las repetidas y las que sobran de cada coste, nunca las que dejan sin mazo', () => {
  assert.equal(canFieldDeck(STARTER_COLLECTION, catalog), true);
  assert.equal(totalCopies(STARTER_COLLECTION), 34);
  assert.equal(maxGiveable(STARTER_COLLECTION, catalog), 19, '5 copias repetidas + 9 cartas de coste 1 que sobran + 2 de coste 2 + 3 de coste 3');
  assert.equal(totalCopies(tight()), 32);
  assert.equal(maxGiveable(tight(), catalog), 17, 'sin las dos de coste 2 de Johto y Hoenn: 5 repetidas + 9 de coste 1 + 3 de coste 3');
  assert.equal(maxGiveable(minimal(), catalog), 0, 'con el mazo justo no se puede dar nada');
  assert.equal(maxGiveable({ ...minimal(), ...Object.fromEntries(Object.keys(minimal()).map(id => [id, 2])) }, catalog), 15, 'con todo por duplicado, la segunda copia de cada una');
  const everything = Object.fromEntries(catalog.map(card => [card.id, 2]));
  assert.equal(maxGiveable(everything, catalog), 772 - 15);
  assert.equal(maxGiveable({}, catalog), 0);
});

test('para entrar en una sala con apuesta hay que poder pagarla; sin apuesta, siempre', () => {
  for (const bet of BET_OPTIONS) assert.equal(canAffordBet(STARTER_COLLECTION, catalog, bet), true, `colección inicial, apuesta ${bet}`);
  assert.equal(canAffordBet(minimal(), catalog, 0), true);
  assert.equal(canAffordBet(minimal(), catalog, 1), false);
  assert.equal(canAffordBet(minimal(), catalog, 5), false);
  const small = { ...minimal(), 1: 3 };
  assert.equal(maxGiveable(small, catalog), 2);
  assert.equal(canAffordBet(small, catalog, 1), true);
  assert.equal(canAffordBet(small, catalog, 5), false, 'solo puede dar 2');
});

test('el ganador elige justo la apuesta; si el perdedor puede dar menos, elige las que pueda', () => {
  assert.equal(requiredPicks(rich(), catalog, 5), 5);
  assert.equal(requiredPicks(rich(), catalog, 1), 1);
  assert.equal(requiredPicks(rich(), catalog, 0), 0);
  assert.equal(requiredPicks({ ...minimal(), 1: 3 }, catalog, 5), 2, 'solo hay 2 que dar');
  assert.equal(requiredPicks(minimal(), catalog, 5), 0);
});

test('validar la elección del ganador: cartas del perdedor, justo las que tocan y sin dejarle sin mazo', () => {
  const owned = rich();
  assert.equal(validatePicks(owned, catalog, { 13: 2, 10: 2, 72: 1 }, 5).ok, true);
  assert.equal(validatePicks(owned, catalog, { 13: 1 }, 1).ok, true);
  const few = validatePicks(owned, catalog, { 13: 2 }, 5);
  assert.equal(few.ok, false);
  assert.match(few.message, /Te faltan 3 por elegir/);
  const many = validatePicks(owned, catalog, { 13: 2, 10: 2, 72: 2 }, 5);
  assert.equal(many.ok, false);
  assert.match(many.message, /Solo puedes elegir 5 cartas/);
  assert.match(validatePicks(owned, catalog, { 150: 1 }, 1).message, /no tiene/);
  assert.match(validatePicks(owned, catalog, { 13: 4 }, 5).message, /no tiene/, 'más copias de las que tiene');
  assert.match(validatePicks(owned, catalog, { 999: 1 }, 1).message, /no es válida/);
  assert.match(validatePicks(owned, catalog, { 13: 0 }, 1).message, /no es válida/);
  assert.match(validatePicks(owned, catalog, { 13: 1.5 }, 1).message, /no es válida/);
  assert.match(validatePicks(tight(), catalog, { 77: 1 }, 1).message, /sin cartas para armar un mazo/, 'Ponyta es una de las 5 cartas de coste 2: sin ella no hay mazo');
  assert.equal(validatePicks(STARTER_COLLECTION, catalog, { 77: 1 }, 1).ok, true, 'con el mazo inicial completo hay dos de coste 2 de sobra');
  assert.equal(validatePicks(minimal(), catalog, {}, 5).ok, true, 'quien no puede dar nada no da nada');
  assert.equal(validatePicks(owned, catalog, {}, 0).ok, true);
});

test('al elegir, solo se puede añadir lo que el perdedor tiene y no deja sin mazo ni se pasa de la apuesta', () => {
  const owned = rich();
  assert.equal(canPick(owned, catalog, {}, '13', 5), true);
  assert.equal(canPick(owned, catalog, { 13: 3 }, '13', 5), false, 'ya elegiste todas sus copias');
  assert.equal(canPick(owned, catalog, {}, '150', 5), false, 'no la tiene');
  assert.equal(canPick(owned, catalog, { 13: 2, 10: 2, 72: 1 }, '19', 5), false, 'ya elegiste 5');
  assert.equal(canPick(tight(), catalog, {}, '77', 5), false, 'sin Ponyta no hay mazo');
  assert.equal(canPick(STARTER_COLLECTION, catalog, {}, '77', 5), true, 'con las dos de coste 2 de sobra, sí se puede elegir');
  assert.equal(canPick(owned, catalog, {}, '13', 0), false, 'sin apuesta no se elige nada');
});

test('el perdedor entrega las cartas elegidas, una sola vez, y nunca se queda sin mazo', () => {
  const state = { ...stateWith(rich()), owes: [{ code: 'KNT42', at: 1 }] };
  const before = JSON.stringify(state);
  const result = applyBetLoss(state, catalog, 'KNT42', { 13: 2, 10: 1 });
  assert.deepEqual(result.given, { 13: 2, 10: 1 });
  assert.equal(result.state.owned[13], 1);
  assert.equal(result.state.owned[10], 2);
  assert.equal(JSON.stringify(state), before, 'no modifica el estado anterior');
  assert.equal(result.state.owes, undefined, 'la deuda de esa sala queda saldada');
  assert.ok(result.state.claimed.includes('betlose:KNT42'));
  const again = applyBetLoss(result.state, catalog, 'KNT42', { 13: 1 });
  assert.deepEqual(again.given, {}, 'la misma sala no se cobra dos veces');
  assert.deepEqual(again.state.owned, result.state.owned);
  const missing = applyBetLoss(stateWith(rich()), catalog, 'ABCDE', { 150: 1, 13: 5 });
  assert.deepEqual(missing.given, { 13: 3 }, 'solo entrega lo que de verdad tiene');
  const protectedDeck = applyBetLoss(stateWith(tight()), catalog, 'FGHJK', { 77: 1, 1: 1 });
  assert.deepEqual(protectedDeck.given, { 1: 1 }, 'Ponyta no se entrega porque dejaría sin mazo');
  assert.equal(canFieldDeck(protectedDeck.state.owned, catalog), true);
});

test('el ganador recibe lo elegido, una sola vez', () => {
  const state = stateWith({ ...STARTER_COLLECTION });
  const result = applyBetWin(state, catalog, 'KNT42', { 150: 1, 13: 2, 999: 3, 7: -1 });
  assert.equal(result.owned[150], 1);
  assert.equal(result.owned[13], STARTER_COLLECTION[13] === undefined ? 2 : STARTER_COLLECTION[13] + 2);
  assert.equal(result.owned[999], undefined, 'una carta que no existe no entra');
  assert.equal(result.owned[7], STARTER_COLLECTION[7], 'una cantidad negativa no quita nada');
  assert.ok(result.claimed.includes('betwin:KNT42'));
  assert.equal(applyBetWin(result, catalog, 'KNT42', { 150: 1 }), result, 'cobrar otra vez no hace nada');
  const huge = applyBetWin(stateWith({ ...minimal(), 1: 98 }), catalog, 'AAAAA', { 1: 5 });
  assert.equal(huge.owned[1], 99, 'tope de 99 copias');
});

test('las deudas: se anotan una vez, caducan a los 3 días y no se anotan si ya se pagaron', () => {
  let state = initialCollection();
  state = registerOwe(state, 'KNT42', 1000);
  assert.deepEqual(state.owes, [{ code: 'KNT42', at: 1000 }]);
  assert.equal(registerOwe(state, 'KNT42', 2000), state, 'la misma sala no se duplica');
  for (let index = 0; index < 14; index++) state = registerOwe(state, `AAA${String(index).padStart(2, '0')}`, 3000 + index);
  assert.equal(state.owes.length, 10, 'se recuerdan como mucho las 10 últimas');
  assert.deepEqual(expiredOwes(state, 3000 + OWES_MAX_AGE_MS), state.owes.filter(owe => OWES_MAX_AGE_MS < 3000 + OWES_MAX_AGE_MS - owe.at).map(owe => owe.code));
  const paid = applyBetLoss(stateWith(rich()), catalog, 'PAGDA', { 13: 1 }).state;
  assert.equal(registerOwe(paid, 'PAGDA', 1), paid, 'una sala ya pagada no vuelve a deberse');
  const cleared = clearOwes(state, state.owes.map(owe => owe.code));
  assert.equal(cleared.owes, undefined);
  assert.equal(clearOwes(cleared, ['ZZZZZ']), cleared);
});

test('las deudas y las cartas apostadas se guardan y se leen; lo roto o manipulado se descarta sin romper la colección', () => {
  const storage = fakeStorage();
  const state = registerOwe(claimReward(initialCollection(), catalog, { key: 'g1', mode: 'ai', outcome: 'win' }, { rng: seededRng(1), today: '2026-01-01' }).state, 'KNT42', 5);
  assert.ok(state.owes);
  assert.equal(saveCollection(state, storage), true);
  assert.deepEqual(loadCollection(catalog, storage), state);
  const raw = JSON.parse(storage.data[COLLECTION_STORAGE_KEY]);
  const bad = parseCollection(JSON.stringify({ ...raw, owes: [{ code: 'KNT42', at: 5 }, { code: 7, at: 1 }, { code: 'ABCDEFGHIJ', at: 1 }, { at: 3 }, { code: 'XXXXX', at: 'ayer' }, 'texto'] }), catalog);
  assert.deepEqual(bad.owes, [{ code: 'KNT42', at: 5 }]);
  assert.equal(parseCollection(JSON.stringify({ ...raw, owes: 'no' }), catalog).owes, undefined);
  delete raw.owes;
  assert.equal(parseCollection(JSON.stringify(raw), catalog).owes, undefined, 'las colecciones guardadas antes de las apuestas siguen valiendo');
  const noDebts = fakeStorage();
  saveCollection(initialCollection(), noDebts);
  assert.equal('owes' in JSON.parse(noDebts.data[COLLECTION_STORAGE_KEY]), false, 'sin deudas no se escribe el campo');
});

test('ganar una carta de premio no borra las deudas anotadas', () => {
  const state = registerOwe(initialCollection(), 'KNT42', 5);
  const won = claimReward(state, catalog, { key: 'x', mode: 'ai', outcome: 'win' }, { rng: seededRng(3), today: '2026-01-01' }).state;
  assert.deepEqual(won.owes, state.owes);
});

test('simulación: miles de apuestas entre dos jugadores conservan las cartas y nunca dejan a nadie sin mazo', () => {
  const rng = seededRng(77);
  let accepted = 0;
  for (let run = 0; run < 40; run++) {
    let winner = initialCollection();
    let loser = initialCollection();
    for (let win = 0; win < 20 + run * 8; win++) {
      winner = claimReward(winner, catalog, { key: `w${run}-${win}`, mode: 'ai', outcome: 'win' }, { rng, today: '2026-01-01' }).state;
      loser = claimReward(loser, catalog, { key: `l${run}-${win}`, mode: 'ai', outcome: 'win' }, { rng, today: '2026-01-01' }).state;
    }
    for (let round = 0; round < 6; round++) {
      const bet = BET_OPTIONS[1 + Math.floor(rng() * 2)];
      if (!canAffordBet(winner.owned, catalog, bet) || !canAffordBet(loser.owned, catalog, bet)) continue;
      const picks = {};
      const need = requiredPicks(loser.owned, catalog, bet);
      let guard = 0;
      while (pickCount(picks) < need && guard++ < 500) {
        const ids = Object.keys(loser.owned);
        const id = ids[Math.floor(rng() * ids.length)];
        if (canPick(loser.owned, catalog, picks, id, bet)) picks[id] = (picks[id] ?? 0) + 1;
      }
      assert.equal(validatePicks(loser.owned, catalog, picks, bet).ok, true);
      const code = `S${run}${round}`.padEnd(5, 'A');
      const totalBefore = totalCopies(winner.owned) + totalCopies(loser.owned);
      const lost = applyBetLoss(loser, catalog, code, picks);
      assert.deepEqual(lost.given, picks, 'un perdedor honesto entrega exactamente lo elegido');
      loser = lost.state;
      winner = applyBetWin(winner, catalog, code, lost.given);
      assert.equal(totalCopies(winner.owned) + totalCopies(loser.owned), totalBefore, 'no se crean ni se pierden cartas');
      assert.ok(canFieldDeck(loser.owned, catalog) && canFieldDeck(winner.owned, catalog));
      accepted++;
    }
  }
  assert.ok(accepted > 100, `apuestas liquidadas: ${accepted}`);
});

test('nombre de sala: saneado, con tope y con un título por defecto', () => {
  assert.equal(ROOM_NAME_MAX, 30);
  assert.equal(sanitizeRoomName('  Liga   <b>Plateada</b>\u0007 '), 'Liga bPlateada/b');
  assert.equal(Array.from(sanitizeRoomName('x'.repeat(80))).length, 30);
  assert.ok(sanitizeRoomName('😀'.repeat(60)).length <= 60, 'cabe en el límite de las reglas aunque sean emojis');
  assert.equal(sanitizeRoomName('   '), '');
  assert.equal(roomTitle('Revancha', 'Ash'), 'Revancha');
  assert.equal(roomTitle('', 'Ash'), 'Sala de Ash');
  assert.equal(roomTitle('  ', ''), 'Sala sin nombre');
});

test('lobby público: lo que se escribe y cómo se lee (sin salas rotas, antiguas, propias ni de más)', () => {
  const wire = buildLobbyWire(HOST, 'Ash', '  Gimnasio  ', 5, 123);
  assert.deepEqual(wire, { name: 'Gimnasio', hostId: HOST, hostName: 'Ash', bet: 5, at: 123 });
  assert.deepEqual(buildLobbyWire(HOST, '', '', 0, 1), { name: 'Sala sin nombre', hostId: HOST, bet: 0, at: 1 }, 'sin nombre de entrenador no se escribe hostName');
  const now = 10_000_000_000;
  const raw = {
    KNT42: { name: 'Revancha', hostId: HOST, hostName: 'Ash', bet: 1, at: now - 1000 },
    ABCDE: { name: 'Vieja', hostId: HOST, bet: 0, at: now - LOBBY_MAX_AGE_MS - 1 },
    FGHJK: { name: 'Futura', hostId: HOST, bet: 0, at: now + LOBBY_MAX_AGE_MS + 1 },
    LMNPQ: { name: 'Apuesta rara', hostId: HOST, bet: 3, at: now },
    RSTUV: { name: 'Sin anfitrión', bet: 0, at: now },
    WXYZ2: { name: 'Sin hora', hostId: HOST, bet: 0 },
    '3456': { name: 'Código corto', hostId: HOST, bet: 0, at: now },
    I0O1L: { name: 'Código con símbolos confusos', hostId: HOST, bet: 0, at: now },
    '78KNT': { name: 'Mía', hostId: GUEST, bet: 0, at: now - 5 },
    BCDFG: 'texto',
    HJKMN: { name: '<script>', hostId: HOST, hostName: '<b>', bet: 0, at: now - 10 },
    PQRST: { hostId: HOST, hostName: 'Misty', bet: 5, at: now - 500 },
  };
  const all = parseLobby(raw, now);
  assert.deepEqual(all.map(room => room.code), ['78KNT', 'HJKMN', 'PQRST', 'KNT42'], 'solo las válidas, de la más nueva a la más antigua');
  assert.equal(all.find(room => room.code === 'HJKMN').name, 'script', 'el nombre se sanea');
  assert.equal(all.find(room => room.code === 'HJKMN').hostName, 'b');
  assert.equal(all.find(room => room.code === 'PQRST').name, 'Sala de Misty', 'sin nombre se anuncia con el del entrenador');
  assert.equal(all.find(room => room.code === 'KNT42').bet, 1);
  const withoutMine = parseLobby(raw, now, GUEST);
  assert.equal(withoutMine.some(room => room.code === '78KNT'), false, 'no se enseñan las salas propias');
  assert.equal(withoutMine.length, all.length - 1);
  for (const junk of [null, undefined, 5, 'x', [], true]) assert.deepEqual(parseLobby(junk, now), []);
  const crowd = Object.fromEntries(Array.from({ length: 80 }, (_, index) => [`K${String(index).padStart(2, '0')}N2`.replace(/0/g, '2').replace(/1/g, '3'), { name: `Sala ${index}`, hostId: HOST, bet: 0, at: now - index }]));
  assert.equal(parseLobby(crowd, now).length <= LOBBY_MAX_ROOMS, true);
});

test('lo que una sala dice de su apuesta: nombre, apuesta, colecciones en juego, elección del ganador y abandono', () => {
  const room = {
    status: 'playing', hostId: HOST, roomName: '  Revancha ', bet: 5,
    stakes: { [HOST]: { 13: 3, 10: 1, abc: 2, 14: 0, 15: 1.5, 16: 100 }, [GUEST]: { 7: 2 } },
    settlement: { by: HOST, picks: { 7: 2, x: 1, 8: 9 }, at: 1 },
    forfeit: GUEST,
  };
  const info = parseBetInfo(room);
  assert.equal(info.name, 'Revancha');
  assert.equal(info.bet, 5);
  assert.deepEqual(info.stakes[HOST], { 13: 3, 10: 1 }, 'se descartan ids raros, cantidades 0, no enteras o de más de 99');
  assert.deepEqual(info.stakes[GUEST], { 7: 2 });
  assert.deepEqual(info.settlement, { by: HOST, picks: { 7: 2 } }, 'las elecciones de más de 5 copias se descartan');
  assert.equal(info.forfeit, GUEST);
  assert.equal(info.status, 'playing');
  const plain = parseBetInfo({ status: 'waiting', hostId: HOST });
  assert.deepEqual({ name: plain.name, bet: plain.bet, stakes: plain.stakes, settlement: plain.settlement, forfeit: plain.forfeit }, { name: '', bet: 0, stakes: {}, settlement: null, forfeit: null });
  assert.equal(parseBetInfo({ status: 'playing', hostId: HOST, bet: 4 }).bet, 0, 'una apuesta inválida cuenta como sin apuesta');
  assert.equal(parseBetInfo({ status: 'playing', settlement: { by: HOST, picks: {} } }).settlement, null, 'una elección vacía no es una elección');
  assert.equal(parseBetInfo({ status: 'playing', settlement: { picks: { 7: 1 } } }).settlement, null, 'sin autor no vale');
  for (const junk of [null, undefined, 3, 'x', []]) assert.equal(parseBetInfo(junk), null);
});

test('una sala nueva solo lleva nombre y apuesta si se pidieron: las salas de antes no cambian', () => {
  const plain = buildNewRoom(HOST, 'Ash', 7);
  assert.deepEqual(Object.keys(plain).sort(), ['gameState', 'guestId', 'hostId', 'hostName', 'status', 'updatedAt']);
  assert.deepEqual(buildNewRoom(HOST, 'Ash', 7, { name: '', bet: 0 }), plain);
  const named = buildNewRoom(HOST, 'Ash', 7, { name: '  Revancha  ', bet: 5 });
  assert.equal(named.roomName, 'Revancha');
  assert.equal(named.bet, 5);
  assert.equal(buildNewRoom(HOST, 'Ash', 7, { bet: 1 }).roomName, undefined);
  assert.equal(buildNewRoom(HOST, 'Ash', 7, { name: 'Solo nombre' }).bet, undefined);
});

test('crear sala con nombre y apuesta lo escribe en la sala reservada', async () => {
  const claimed = [];
  const claim = async (code, room) => { claimed.push({ code, room }); return true; };
  const { code, room } = await createRoomWith(claim, HOST, 'Ash', 9, { name: 'Gimnasio', bet: 1 });
  assert.equal(claimed.length, 1);
  assert.equal(claimed[0].code, code);
  assert.equal(room.roomName, 'Gimnasio');
  assert.equal(room.bet, 1);
  const legacy = await createRoomWith(claim, HOST, 'Ash', 9);
  assert.equal(legacy.room.roomName, undefined);
  assert.equal(legacy.room.bet, undefined);
});

test('las escrituras de la apuesta: colección en juego, lobby público, elección y abandono', () => {
  const cards = { hand: [], deck: [] };
  const plain = updates.hostStartUpdate('KNT42', HOST, cards);
  assert.deepEqual(Object.keys(plain), ['hands/KNT42/' + HOST], 'sin apuesta ni lobby escribe solo su mano');
  const full = updates.hostStartUpdate('KNT42', HOST, cards, { stake: { 13: 3 }, lobby: { name: 'x' } });
  assert.deepEqual(full[`rooms/KNT42/stakes/${HOST}`], { 13: 3 });
  assert.deepEqual(full['lobby/KNT42'], { name: 'x' });
  const guest = updates.guestStartUpdate('KNT42', GUEST, cards, 5, { stake: { 7: 2 } });
  assert.deepEqual(guest[`rooms/KNT42/stakes/${GUEST}`], { 7: 2 });
  assert.equal(guest['lobby/KNT42'], null);
  assert.equal(`rooms/KNT42/stakes/${GUEST}` in updates.guestStartUpdate('KNT42', GUEST, cards, 5), false);
  assert.deepEqual(updates.settlementValue(HOST, { 7: 2 }, 99), { by: HOST, picks: { 7: 2 }, at: 99 });
  assert.deepEqual(updates.forfeitUpdate('KNT42', GUEST, 7), { 'rooms/KNT42/forfeit': GUEST, 'rooms/KNT42/status': 'finished', 'rooms/KNT42/updatedAt': 7 });
  assert.equal(updates.lobbyPath('KNT42'), 'lobby/KNT42');
  assert.equal(updates.stakePath('KNT42', HOST), `rooms/KNT42/stakes/${HOST}`);
});

test('reglas de Firebase: el lobby se puede listar, las salas siguen sin poder listarse y todo lo nuevo está validado', () => {
  const lobbyRules = rules.rules.lobby;
  const room = rules.rules.rooms.$code;
  assert.equal(rules.rules['.read'], false);
  assert.equal(rules.rules['.write'], false);
  assert.equal(lobbyRules['.read'], 'auth != null', 'la lista de salas abiertas la ve quien haya iniciado sesión');
  assert.equal(rules.rules.rooms['.read'], undefined, 'pero rooms sigue sin listarse');
  assert.match(lobbyRules.$code['.write'], /^auth != null && /, 'el lobby lo escribe quien tiene la sala, no cualquiera con sesión');
  assert.match(lobbyRules.$code['.write'], /hostId.*guestId/, 'el anfitrión (al abrir y cerrar) o el invitado (al entrar)');
  assert.equal(lobbyRules.$code.$other['.validate'], false, 'sin campos desconocidos en el lobby');
  for (const field of ['name', 'hostId', 'bet', 'at']) assert.ok(lobbyRules.$code['.validate'].includes(`'${field}'`), `el lobby exige ${field}`);
  const allowedBets = source => [...source.matchAll(/=== (\d+)/g)].map(match => Number(match[1])).sort((a, b) => a - b);
  assert.deepEqual(allowedBets(lobbyRules.$code.bet['.validate']), [...BET_OPTIONS], 'el lobby acepta las mismas apuestas que el juego');
  assert.deepEqual(allowedBets(room.bet['.validate']), [...BET_OPTIONS], 'la sala también');
  const source = /matches\(\/(\^\[[^\]]+\]\{5\}\$)\//.exec(lobbyRules.$code['.validate'])[1];
  assert.equal(source, /matches\(\/(\^\[[^\]]+\]\{5\}\$)\//.exec(room['.validate'])[1], 'el lobby usa el mismo formato de código que las salas');
  const limit = rule => Number(/length <= (\d+)/.exec(rule['.validate'])[1]);
  assert.ok(identity.MAX_NAME_LENGTH * 2 <= limit(lobbyRules.$code.hostName));
  assert.ok(ROOM_NAME_MAX * 2 <= limit(lobbyRules.$code.name), 'un nombre de sala de emojis saneado cabe en el límite');
  assert.equal(limit(room.roomName), limit(lobbyRules.$code.name));
  for (const node of ['roomName', 'bet', 'stakes', 'settlement', 'forfeit']) assert.ok(node in room, `las salas conocen ${node}`);
  assert.equal(room.settlement.$other['.validate'], false);
  assert.match(room.settlement['.validate'], /'by'.*'picks'/);
  const cardId = new RegExp(/matches\(\/(\^\[0-9\]\{1,3\}\$)\//.exec(room.stakes.$playerId.$cardId['.validate'])[1]);
  for (const id of ['1', '25', '151']) assert.ok(cardId.test(id), id);
  for (const id of ['', '1000', 'abc', '../x']) assert.equal(cardId.test(id), false, id);
  assert.match(room.settlement.picks.$cardId['.validate'], /<= 5/, 'una elección no puede pasar de 5 copias de una carta');
});
