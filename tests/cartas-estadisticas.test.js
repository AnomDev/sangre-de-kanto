import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const base = '../src/game/';
const stats = await import(new URL(`${base}stats.ts`, import.meta.url));
const collection = await import(new URL(`${base}collection.ts`, import.meta.url));
const cloud = await import(new URL(`${base}cloudCollection.ts`, import.meta.url));
const bets = await import(new URL(`${base}bets.ts`, import.meta.url));
const { pokemonToCard } = await import(new URL(`${base}pokemonCards.ts`, import.meta.url));
const { seededRng } = await import(new URL(`${base}deck.ts`, import.meta.url));
const { firebaseValue } = await import('./fixtures/fake-cloud.mjs');
const rules = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));

const { EMPTY_STATS, recordMatch, recordBet, sanitizeStats, trimStats, mostUsed, totalGames, percent, averagePoints, cardsPlayed, formatDate } = stats;
const { initialCollection, claimReward, parseCollection, saveCollection, COLLECTION_STORAGE_KEY } = collection;
const { toCloud, fromCloud, MAX_META_LENGTH } = cloud;

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8')).map(pokemonToCard);
const memory = () => { const data = {}; return { data, getItem: key => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = value; } }; };
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 2, 12, 12, 0, 0);
const match = (outcome, mine, rival, extra = {}) => ({ at: T0, mode: 'ai', outcome, mine, rival, played: ['25', '25', '4'], evolutions: 0, ...extra });

test('una partida suma a su resultado, a su modalidad, a los puntos y a las cartas jugadas, y no modifica lo anterior', () => {
  const first = recordMatch(undefined, match('win', 30, 18));
  assert.deepEqual([first.wins, first.losses, first.draws], [1, 0, 0]);
  assert.deepEqual([first.aiGames, first.aiWins, first.onlineGames, first.onlineWins], [1, 1, 0, 0]);
  assert.deepEqual([first.pointsFor, first.pointsAgainst], [30, 18]);
  assert.deepEqual(first.cardUse, { 25: 2, 4: 1 });
  assert.equal(totalGames(first), 1);
  assert.equal(EMPTY_STATS.wins, 0, 'el estado vacío compartido no se toca');
  const second = recordMatch(first, match('loss', 10, 25, { mode: 'online', played: ['25'], evolutions: 2, at: T0 + DAY }));
  assert.deepEqual([second.wins, second.losses, totalGames(second)], [1, 1, 2]);
  assert.deepEqual([second.onlineGames, second.onlineWins, second.aiGames], [1, 0, 1]);
  assert.deepEqual(second.cardUse, { 25: 3, 4: 1 });
  assert.equal(second.evolutions, 2);
  assert.deepEqual([second.pointsFor, second.pointsAgainst], [40, 43]);
  assert.equal(first.losses, 0, 'la anterior sigue igual');
  assert.deepEqual(first.cardUse, { 25: 2, 4: 1 });
});

test('la racha cuenta victorias seguidas: un empate no la rompe y una derrota sí, y la mejor se conserva', () => {
  let s = undefined;
  const play = outcome => { s = recordMatch(s, match(outcome, outcome === 'loss' ? 5 : 20, outcome === 'loss' ? 20 : outcome === 'draw' ? 20 : 5)); return [s.streak, s.bestStreak]; };
  assert.deepEqual(play('win'), [1, 1]);
  assert.deepEqual(play('win'), [2, 2]);
  assert.deepEqual(play('draw'), [2, 2], 'un empate no rompe la racha ni la suma');
  assert.deepEqual(play('win'), [3, 3]);
  assert.deepEqual(play('loss'), [0, 3], 'una derrota la rompe pero la mejor se conserva');
  assert.deepEqual(play('win'), [1, 3]);
  assert.deepEqual(play('win'), [2, 3]);
  assert.deepEqual(play('win'), [3, 3]);
  assert.deepEqual(play('win'), [4, 4]);
});

test('la victoria y la derrota más abultadas se quedan con la de mayor diferencia, con su marcador, su fecha y su modalidad', () => {
  let s = recordMatch(undefined, match('win', 30, 20, { at: T0 }));
  assert.deepEqual(s.biggestWin, { margin: 10, mine: 30, rival: 20, at: T0, mode: 'ai' });
  s = recordMatch(s, match('win', 25, 20, { at: T0 + DAY }));
  assert.equal(s.biggestWin.margin, 10, 'una victoria más corta no la sustituye');
  s = recordMatch(s, match('win', 40, 22, { at: T0 + 2 * DAY, mode: 'online' }));
  assert.deepEqual(s.biggestWin, { margin: 18, mine: 40, rival: 22, at: T0 + 2 * DAY, mode: 'online' });
  s = recordMatch(s, match('win', 38, 20, { at: T0 + 3 * DAY }));
  assert.equal(s.biggestWin.at, T0 + 2 * DAY, 'a igualdad de diferencia se queda la primera');
  assert.equal(s.biggestLoss, null, 'sin derrotas no hay derrota destacada');
  s = recordMatch(s, match('loss', 12, 41, { at: T0 + 4 * DAY }));
  assert.deepEqual(s.biggestLoss, { margin: 29, mine: 12, rival: 41, at: T0 + 4 * DAY, mode: 'ai' });
  s = recordMatch(s, match('loss', 20, 25, { at: T0 + 5 * DAY }));
  assert.equal(s.biggestLoss.margin, 29);
  assert.equal(s.biggestWin.margin, 18, 'las derrotas no tocan la victoria destacada');
  s = recordMatch(s, match('draw', 20, 20));
  assert.deepEqual([s.biggestWin.margin, s.biggestLoss.margin], [18, 29], 'un empate no destaca nada');
});

test('un resultado incoherente (victoria sin ganar en el marcador) cuenta como victoria pero no se guarda como la más abultada', () => {
  const s = recordMatch(undefined, match('win', 10, 10));
  assert.equal(s.wins, 1);
  assert.equal(s.biggestWin, null);
});

test('fechas: la primera y la última partida se anotan aunque lleguen desordenadas', () => {
  let s = recordMatch(undefined, match('win', 20, 10, { at: T0 + 5 * DAY }));
  s = recordMatch(s, match('win', 20, 10, { at: T0 }));
  s = recordMatch(s, match('loss', 5, 10, { at: T0 + 9 * DAY }));
  assert.equal(s.since, T0);
  assert.equal(s.last, T0 + 9 * DAY);
});

test('el Pokémon más utilizado y el podio salen de las veces jugadas, con desempate estable por número de Pokédex', () => {
  const s = recordMatch(undefined, match('win', 20, 10, { played: ['25', '25', '25', '4', '4', '7', '1', '1'] }));
  assert.deepEqual(mostUsed(s, 3), [{ id: '25', uses: 3 }, { id: '1', uses: 2 }, { id: '4', uses: 2 }], 'empate a 2: el 1 va antes que el 4');
  assert.deepEqual(mostUsed(s, 1), [{ id: '25', uses: 3 }]);
  assert.deepEqual(mostUsed(EMPTY_STATS), []);
  assert.equal(cardsPlayed(s), 8);
  assert.deepEqual(mostUsed(recordMatch(s, match('win', 20, 10, { played: ['7', '7', '7', '7'] })), 1), [{ id: '7', uses: 5 }]);
});

test('las cartas con id de segunda copia («25#2») no existen para las estadísticas: solo se cuentan los números de Pokédex', () => {
  const s = recordMatch(undefined, match('win', 20, 10, { played: ['25', '25#2', 'c01', '', '1234', '-3', '7'] }));
  assert.deepEqual(s.cardUse, { 25: 1, 7: 1 });
});

test('porcentajes y medias: nunca dividen entre cero y se redondean a un decimal', () => {
  assert.equal(percent(0, 0), null);
  assert.equal(percent(1, 3), 33.3);
  assert.equal(percent(2, 3), 66.7);
  assert.equal(percent(5, 5), 100);
  assert.equal(averagePoints(10, 0), null);
  assert.equal(averagePoints(25, 2), 12.5);
  assert.equal(averagePoints(100, 3), 33.3);
  assert.equal(formatDate(0), '');
  assert.equal(formatDate(NaN), '');
  assert.match(formatDate(T0), /12 de marzo de 2026/);
});

test('las apuestas suman partidas y cartas ganadas o perdidas por separado', () => {
  let s = recordBet(undefined, true, 2);
  s = recordBet(s, true, 1);
  s = recordBet(s, false, 5);
  assert.deepEqual([s.betsWon, s.betCardsWon, s.betsLost, s.betCardsLost], [2, 3, 1, 5]);
  assert.equal(totalGames(s), 0, 'una apuesta no es una partida');
});

test('los números se acotan: nada negativo, nada enorme, nada que no sea un número', () => {
  const s = recordMatch(undefined, match('win', 9e12, -5, { evolutions: 1e9, at: NaN }));
  assert.equal(s.pointsFor, 999);
  assert.equal(s.pointsAgainst, 0);
  assert.equal(s.evolutions, 99);
  assert.equal(s.since, 0);
  assert.equal(recordBet(undefined, true, 1e9).betCardsWon, 99);
});

test('sanitizeStats: lo roto se descarta sin romper nada, lo válido se conserva y las cartas desconocidas no cuentan', () => {
  assert.equal(sanitizeStats(null), undefined);
  assert.equal(sanitizeStats('hola'), undefined);
  assert.equal(sanitizeStats([1, 2]), undefined);
  const clean = sanitizeStats({ wins: 3, losses: 'x', draws: -4, streak: 9, bestStreak: 2, cardUse: { 25: 4, 999: 7, 'a': 3, 4: -1, 7: 'z' }, biggestWin: { mine: 30, rival: 10, at: T0, mode: 'ai' }, biggestLoss: { mine: 5, rival: 5, at: T0, mode: 'ai' }, extra: 1 }, new Set(['25', '4', '7']));
  assert.deepEqual([clean.wins, clean.losses, clean.draws], [3, 0, 0]);
  assert.deepEqual(clean.cardUse, { 25: 4 }, 'sin la 999 (no existe), la a, la 4 negativa ni la 7 no numérica');
  assert.equal(clean.bestStreak, 9, 'la mejor racha nunca es menor que la actual');
  assert.deepEqual(clean.biggestWin, { margin: 20, mine: 30, rival: 10, at: T0, mode: 'ai' });
  assert.equal(clean.biggestLoss, null, 'una derrota sin diferencia no es una derrota');
  assert.equal(sanitizeStats({ biggestWin: { mine: 30, rival: 10, mode: 'raro' } }).biggestWin, null);
  assert.equal('extra' in clean, false);
  const once = sanitizeStats(clean, new Set(['25']));
  assert.deepEqual(sanitizeStats(once, new Set(['25'])), once, 'es idempotente');
});

test('guardar en el navegador y leer devuelve las mismas estadísticas, y una colección sin estadísticas se lee igual que siempre', () => {
  const storage = memory();
  const played = claimReward(initialCollection(), catalog, { key: 'a', mode: 'ai', outcome: 'win', match: { mine: 30, rival: 18, played: ['25', '4'], evolutions: 1 } }, { rng: seededRng(1), now: T0 }).state;
  assert.equal(saveCollection(played, storage), true);
  const back = parseCollection(storage.data[COLLECTION_STORAGE_KEY], catalog);
  assert.deepEqual(back.stats, played.stats);
  assert.equal(back.stats.wins, 1);
  const legacy = JSON.stringify({ v: 1, owned: initialCollection().owned, pity: { uncommon: 0, rare: 0 }, online: { day: '', drops: 0 }, claimed: [] });
  const old = parseCollection(legacy, catalog);
  assert.notEqual(old, null, 'una colección guardada antes de las estadísticas se sigue leyendo');
  assert.equal(old.stats, undefined);
  const broken = JSON.stringify({ v: 1, owned: initialCollection().owned, pity: { uncommon: 0, rare: 0 }, online: { day: '', drops: 0 }, claimed: [], stats: 'basura' });
  assert.notEqual(parseCollection(broken, catalog), null, 'unas estadísticas rotas no invalidan la colección');
  assert.equal(parseCollection(broken, catalog).stats, undefined);
});

test('reclamar una partida la cuenta una sola vez y reclamarla de nuevo no cambia nada', () => {
  const request = { key: 'ai:1', mode: 'ai', outcome: 'win', match: { mine: 30, rival: 18, played: ['25'], evolutions: 0 } };
  const first = claimReward(initialCollection(), catalog, request, { rng: seededRng(2), now: T0 });
  assert.equal(first.state.stats.wins, 1);
  const again = claimReward(first.state, catalog, request, { rng: seededRng(2), now: T0 + DAY });
  assert.equal(again.reward, null);
  assert.equal(again.state, first.state, 'la misma partida no se cuenta dos veces');
  assert.equal(again.state.stats.wins, 1);
});

test('toda partida cuenta, gane, pierda o empate, y también las online, que no dan carta', () => {
  let state = initialCollection();
  const play = (key, outcome, mode = 'ai') => { state = claimReward(state, catalog, { key, mode, outcome, match: { mine: outcome === 'loss' ? 5 : 20, rival: outcome === 'win' ? 5 : 20, played: ['25'], evolutions: 0 } }, { rng: seededRng(3), today: '2026-03-12', now: T0 }).state; };
  play('l', 'loss');
  play('d', 'draw');
  play('w', 'win');
  assert.deepEqual([state.stats.wins, state.stats.losses, state.stats.draws], [1, 1, 1]);
  const ownedBefore = JSON.stringify(state.owned);
  for (let i = 0; i < 4; i++) play('o' + i, 'win', 'online');
  assert.equal(state.stats.onlineWins, 4, 'las cuatro victorias online cuentan en las estadísticas');
  assert.equal(JSON.stringify(state.owned), ownedBefore, 'pero ninguna da carta');
  assert.equal(state.online.drops, 0, 'y no hay contador diario de premios online');
  assert.equal(totalGames(state.stats), 7);
});

test('sin marcador (partidas antiguas o sin datos) el premio se da igual y no se inventa ninguna estadística', () => {
  const result = claimReward(initialCollection(), catalog, { key: 'x', mode: 'ai', outcome: 'win' }, { rng: seededRng(4) });
  assert.equal(result.reward.kind, 'card');
  assert.equal(result.state.stats, undefined);
});

test('el premio en sí no cambia por llevar estadísticas: mismo azar, misma carta', () => {
  const withStats = claimReward(initialCollection(), catalog, { key: 'p', mode: 'ai', outcome: 'win', match: { mine: 20, rival: 10, played: [], evolutions: 0 } }, { rng: seededRng(9), now: T0 });
  const without = claimReward(initialCollection(), catalog, { key: 'p', mode: 'ai', outcome: 'win' }, { rng: seededRng(9) });
  assert.deepEqual(withStats.state.owned, without.state.owned);
  assert.deepEqual(withStats.state.pity, without.state.pity);
});

test('las apuestas resueltas se cuentan una sola vez por sala y con las cartas que de verdad se movieron', () => {
  const base = { ...initialCollection(), owned: { ...initialCollection().owned, 25: 3 } };
  const won = bets.applyBetWin(base, catalog, 'KNT42', { 150: 1, 151: 1, 999: 4 });
  assert.deepEqual([won.stats.betsWon, won.stats.betCardsWon], [1, 2], 'la carta desconocida no cuenta');
  assert.equal(bets.applyBetWin(won, catalog, 'KNT42', { 150: 1 }).stats.betsWon, 1, 'la misma sala no se cobra dos veces');
  const lost = bets.applyBetLoss(base, catalog, 'ABC23', { 25: 2 });
  assert.deepEqual([lost.state.stats.betsLost, lost.state.stats.betCardsLost], [1, 2]);
  const noCards = bets.applyBetLoss(base, catalog, 'ZZZ99', { 123: 1 });
  assert.deepEqual([noCards.state.stats.betsLost, noCards.state.stats.betCardsLost], [1, 0], 'si ya no tenías la carta, perdiste la apuesta pero no entregaste nada');
  assert.equal(bets.applyBetLoss(lost.state, catalog, 'ABC23', { 25: 1 }).state.stats.betsLost, 1, 'ni la derrota');
});

test('las estadísticas viajan por la nube con la colección y la vuelven a dar tal cual', () => {
  let state = initialCollection();
  for (let i = 0; i < 6; i++) state = claimReward(state, catalog, { key: 'g' + i, mode: i % 2 === 0 ? 'ai' : 'online', outcome: i % 3 === 0 ? 'loss' : 'win', match: { mine: 10 + i, rival: 20 - i, played: ['25', String(1 + i)], evolutions: i % 2 } }, { rng: seededRng(i + 1), today: '2026-03-12', now: T0 + i * DAY }).state;
  const wire = toCloud(state);
  assert.ok(wire.meta.length < MAX_META_LENGTH);
  assert.deepEqual(JSON.parse(wire.meta).stats, state.stats);
  const back = fromCloud(firebaseValue(wire), catalog);
  assert.deepEqual(back.stats, state.stats);
  assert.deepEqual(back.owned, state.owned);
});

test('en el peor caso (5000 partidas con las 386 cartas, récords y apuestas) las estadísticas ocupan menos de la mitad de `meta`, y el recorte de seguridad conserva lo importante', () => {
  let s = undefined;
  const ids = catalog.map(card => card.id);
  for (let i = 0; i < 300; i++) s = recordMatch(s, match(i % 2 ? 'win' : 'loss', 20 + (i % 70), 10 + (i % 33), { played: ids.map(id => id), at: T0 + i * DAY, mode: i % 3 ? 'ai' : 'online' }));
  s = recordBet(recordBet(s, true, 3), false, 4);
  const state = { ...initialCollection(), stats: s, claimed: Array.from({ length: 30 }, (_, i) => `online:KNT${String(i).padStart(2, '0')}`), owes: Array.from({ length: 10 }, (_, i) => ({ code: 'KNT4' + i, at: 1.7e12 + i })) };
  const wire = toCloud(state);
  assert.ok(wire.meta.length <= MAX_META_LENGTH / 2, `meta mide ${wire.meta.length} de ${MAX_META_LENGTH}: sobra más de la mitad`);
  const sent = JSON.parse(wire.meta).stats;
  assert.equal(sent.wins, s.wins, 'los contadores nunca se recortan');
  assert.deepEqual(sent.biggestWin, s.biggestWin);
  assert.equal(JSON.parse(wire.meta).pity.uncommon, state.pity.uncommon, 'ni lo que no son estadísticas');
  assert.ok(fromCloud(firebaseValue(wire), catalog) !== null, 'y la colección sigue siendo válida');
  const huge = { ...state, owes: undefined, claimed: Array.from({ length: 30 }, () => 'x'.repeat(40)) };
  const tight = toCloud({ ...huge, stats: { ...s, cardUse: Object.fromEntries(Array.from({ length: 999 }, (_, i) => [String(i), 99999 - i])) } });
  assert.ok(tight.meta.length <= MAX_META_LENGTH, 'aunque algo desbordase, el recorte lo devuelve al tope');
  assert.equal(JSON.parse(tight.meta).stats.wins, s.wins, 'sin tocar los contadores');
  const trimmed = trimStats(s, 5);
  assert.equal(Object.keys(trimmed.cardUse).length, 5);
  assert.deepEqual(mostUsed(trimmed, 1), mostUsed(s, 1), 'el recorte conserva a las más usadas');
});

test('las reglas de Firebase siguen admitiendo `meta` con estadísticas: es un texto de hasta 12000 caracteres', () => {
  const meta = rules.rules.users.$uid.meta['.validate'];
  assert.match(meta, /length <= 12000/);
  assert.equal(MAX_META_LENGTH, 12000, 'el código y las reglas usan el mismo tope');
});
