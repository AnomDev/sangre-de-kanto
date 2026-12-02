import assert from 'node:assert/strict';
import { test } from 'node:test';
import { claimReward, initialCollection } from '../src/game/collection.ts';
import type { CollectionState } from '../src/game/collection.ts';
import { seededRng } from '../src/game/deck.ts';
import { NAME_MAX, NAME_MIN, NAME_PATTERN, PROFILE_MAX, buildProfile, checkName, gamesPlayed, nameKey, parseProfile, profileKey, rankProfiles, winRate } from '../src/online/profile.ts';
import type { PublicProfile } from '../src/online/profile.ts';
import { catalog, randomOwned } from './_util.ts';

const profile = (name: string, wins: number, draws = 0, losses = 0, dex = 10, spent = 0): PublicProfile => ({ name, wins, draws, losses, dex, spent });

test('el nombre: 3 a 16 caracteres, letras sin tildes, números, guion y guion bajo', () => {
  assert.equal(NAME_MIN, 3);
  assert.equal(NAME_MAX, 16);
  for (const ok of ['Ash', 'Ash_Ketchum', 'a-b', 'X1_2-3', 'abcdefghijklmnop', '  Misty  ']) assert.equal(checkName(ok).ok, true, ok);
  for (const bad of ['', '  ', 'ab', 'abcdefghijklmnopq', 'con espacio', 'ñandú', 'José', 'a.b', 'a/b', 'a$b', '<b>', 'a#b', 'ab\ncd', '🙂🙂🙂']) {
    const result = checkName(bad);
    assert.equal(result.ok, false, `se aceptó «${bad}»`);
    if (!result.ok) assert.ok(result.message.length > 8 && !/\{\w+\}/.test(result.message));
  }
  const trimmed = checkName('  Misty  ');
  assert.ok(trimmed.ok && trimmed.name === 'Misty');
});

test('lo que acepta checkName es exactamente lo que acepta la regla de Firebase (mismo patrón)', () => {
  const rng = seededRng(71);
  const alphabet = 'abcXYZ019_-. ñé/$#<>';
  for (let index = 0; index < 3000; index++) {
    const length = Math.floor(rng() * 20);
    let text = '';
    for (let step = 0; step < length; step++) text += alphabet[Math.floor(rng() * alphabet.length)];
    const checked = checkName(text);
    assert.equal(checked.ok, NAME_PATTERN.test(text.trim()), JSON.stringify(text));
  }
});

test('nameKey no distingue mayúsculas: «Ash» y «ash» son el mismo nombre', () => {
  assert.equal(nameKey('Ash'), nameKey('ASH'));
  assert.equal(nameKey('Ash_K'), 'ash_k');
  assert.ok(/^[a-z0-9_-]{3,16}$/.test(nameKey('Zz_9-Aa')), 'la clave cumple la regla de names/');
});

test('buildProfile saca las cifras de la colección, y profileKey cambia con cualquiera', () => {
  const rng = seededRng(72);
  let state: CollectionState = { ...initialCollection(), owned: randomOwned(rng, 60) };
  for (let index = 0; index < 10; index++) state = claimReward(state, catalog, { key: `p${index}`, mode: 'ai', outcome: (['win', 'loss', 'draw'] as const)[index % 3], match: { mine: 9, rival: 4, played: ['25'], evolutions: 0 } }, { rng, today: '2026-01-01' }).state;
  const built = buildProfile('Ash', { ...state, spent: 42 });
  assert.deepEqual([built.wins, built.losses, built.draws], [state.stats!.wins, state.stats!.losses, state.stats!.draws]);
  assert.equal(built.spent, 42);
  assert.ok(built.dex >= Object.keys(state.owned).length);
  const base = profileKey(built);
  for (const changed of [{ ...built, wins: built.wins + 1 }, { ...built, draws: built.draws + 1 }, { ...built, losses: built.losses + 1 }, { ...built, dex: built.dex + 1 }, { ...built, spent: built.spent + 1 }, { ...built, name: 'Otro' }]) assert.notEqual(profileKey(changed), base);
  assert.deepEqual(buildProfile('Nuevo', initialCollection()), { name: 'Nuevo', wins: 0, draws: 0, losses: 0, dex: Object.keys(initialCollection().owned).length, spent: 0 });
});

test('PERFIL de Firebase: lo manipulado o incompleto se descarta', () => {
  assert.deepEqual(parseProfile({ name: 'Ash', wins: 1, draws: 2, losses: 3, dex: 4, spent: 5, at: 123 }), profile('Ash', 1, 2, 3, 4, 5));
  for (const raw of [null, undefined, 3, 'x', [], {}, { name: 'Ash' }, { name: 'a b', wins: 1, draws: 0, losses: 0, dex: 0, spent: 0 }, { name: 'Ash', wins: -1, draws: 0, losses: 0, dex: 0, spent: 0 }, { name: 'Ash', wins: 1.5, draws: 0, losses: 0, dex: 0, spent: 0 }, { name: 'Ash', wins: PROFILE_MAX + 1, draws: 0, losses: 0, dex: 0, spent: 0 }, { name: 'Ash', wins: '5', draws: 0, losses: 0, dex: 0, spent: 0 }, { name: 'Ash', wins: Number.NaN, draws: 0, losses: 0, dex: 0, spent: 0 }]) {
    assert.equal(parseProfile(raw), null, JSON.stringify(raw));
  }
});

test('% DE VICTORIAS: victorias entre todas las partidas (victorias + empates + derrotas)', () => {
  assert.equal(gamesPlayed(profile('A', 3, 2, 5)), 10);
  assert.equal(winRate(profile('A', 3, 2, 5)), 30);
  assert.equal(winRate(profile('A', 1, 0, 2)), 33.3);
  assert.equal(winRate(profile('A', 2, 0, 1)), 66.7);
  assert.equal(winRate(profile('A', 0, 0, 4)), 0);
  assert.equal(winRate(profile('A', 7, 0, 0)), 100);
  assert.equal(winRate(profile('A', 0, 0, 0)), null, 'sin partidas no hay porcentaje');
  assert.equal(winRate(profile('A', 0, 3, 0)), 0, 'solo empates: 0 %');
});

test('% DE VICTORIAS: nunca sale de 0 a 100 y es coherente con las cifras (1000 perfiles al azar)', () => {
  const rng = seededRng(73);
  for (let index = 0; index < 1000; index++) {
    const p = profile('X', Math.floor(rng() * 500), Math.floor(rng() * 100), Math.floor(rng() * 500));
    const rate = winRate(p);
    if (gamesPlayed(p) === 0) { assert.equal(rate, null); continue; }
    assert.ok(rate !== null && rate >= 0 && rate <= 100, `${rate}`);
    assert.ok(Math.abs(rate - (100 * p.wins) / gamesPlayed(p)) <= 0.05 + 1e-9, `${p.wins}/${gamesPlayed(p)} -> ${rate}`);
  }
});

test('RANKING: ordena por victorias; a igualdad, menos derrotas, más empates, más Pokédex y por último el nombre', () => {
  const rows = rankProfiles([
    { uid: 'u1', raw: profile('Brock', 10, 0, 5, 20) },
    { uid: 'u2', raw: profile('Ash', 10, 0, 5, 20) },
    { uid: 'u3', raw: profile('Misty', 10, 0, 2, 5) },
    { uid: 'u4', raw: profile('Gary', 10, 3, 5, 5) },
    { uid: 'u5', raw: profile('Oak', 10, 0, 5, 40) },
    { uid: 'u6', raw: profile('Red', 99, 0, 0, 1) },
  ]);
  assert.deepEqual(rows.map((row) => row.name), ['Red', 'Misty', 'Gary', 'Oak', 'Ash', 'Brock']);
  assert.deepEqual(rows.map((row) => row.position), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(rows.map((row) => row.uid), ['u6', 'u3', 'u4', 'u5', 'u2', 'u1']);
});

test('RANKING: descarta perfiles falsos, no depende del orden de entrada y es estable', () => {
  const rng = seededRng(74);
  const entries = Array.from({ length: 80 }, (_, index) => ({ uid: `u${index}`, raw: profile(`Pj${String(index).padStart(3, '0')}`, Math.floor(rng() * 20), Math.floor(rng() * 5), Math.floor(rng() * 20), Math.floor(rng() * 50)) }));
  const reference = rankProfiles(entries).map((row) => row.uid);
  for (let round = 0; round < 20; round++) {
    const shuffled = [...entries].sort(() => rng() - 0.5);
    assert.deepEqual(rankProfiles(shuffled).map((row) => row.uid), reference);
  }
  const withJunk = rankProfiles([...entries, { uid: 'bad', raw: { name: 'x' } }, { uid: 'bad2', raw: null }]);
  assert.equal(withJunk.length, 80);
  assert.ok(!withJunk.some((row) => row.uid.startsWith('bad')));
  assert.deepEqual(rankProfiles([]), []);
});

test('RANKING: las posiciones empiezan en 1, no se repiten y no hay huecos', () => {
  const rows = rankProfiles(Array.from({ length: 30 }, (_, index) => ({ uid: `u${index}`, raw: profile(`Jugador${index}`, index % 4, 0, 0, 1) })));
  assert.deepEqual(rows.map((row) => row.position), Array.from({ length: 30 }, (_, index) => index + 1));
});

test('RANKING: la cuenta de pruebas «admin» nunca aparece y no ocupa posición', () => {
  const entry = (uid: string, name: string, wins: number) => ({ uid, raw: { name, wins, draws: 0, losses: 0, dex: 5, spent: 0 } });
  const rows = rankProfiles([entry('a', 'Ash', 3), entry('b', 'admin', 999), entry('c', 'Brock', 2), entry('d', 'ADMIN', 500)]);
  assert.deepEqual(rows.map((row) => [row.name, row.position]), [['Ash', 1], ['Brock', 2]]);
});
