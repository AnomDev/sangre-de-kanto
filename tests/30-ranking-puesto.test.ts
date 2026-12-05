import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProfileBackend } from '../src/online/lazyProfile.ts';
import { parseProfile } from '../src/online/profile.ts';
import { POSITION_SCAN_LIMIT, RANKING_LIMIT, loadRankingView } from '../src/online/rankingView.ts';

interface Entry {
  readonly uid: string;
  readonly raw: { readonly name: string; readonly wins: number; readonly draws: number; readonly losses: number; readonly dex: number; readonly spent: number };
}

const entry = (index: number, wins: number, losses = 0): Entry => ({ uid: `u${index}`, raw: { name: `Jugador${index}`, wins, draws: 0, losses, dex: 10, spent: 0 } });

/** Una nube simulada que se comporta como Firebase: ordena por victorias y devuelve los `limit` últimos (los mejores, de menor a mayor). */
function cloud(entries: readonly Entry[], calls: string[] = []): ProfileBackend {
  const byWins = [...entries].sort((a, b) => a.raw.wins - b.raw.wins || (a.uid < b.uid ? -1 : 1));
  return {
    read: async (uid) => entries.find((item) => item.uid === uid)?.raw ?? null,
    claim: async () => 'ok',
    write: async () => undefined,
    ranking: async (limit) => {
      calls.push(`ranking:${limit}`);
      return byWins.slice(-limit);
    },
    rankingFrom: async (minWins, limit) => {
      calls.push(`from:${minWins}:${limit}`);
      return byWins.filter((item) => item.raw.wins >= minWins).slice(-limit);
    },
  };
}

/** `count` jugadores con 1000, 999, 998... victorias y, aparte, los que se indiquen. */
const crowd = (count: number, extra: readonly Entry[] = []): Entry[] => [...Array.from({ length: count }, (_, index) => entry(index, 1000 - index)), ...extra];

test('RANKING: quien va por el puesto 203 sale en el último hueco: 99 primeros y él, con su puesto real', async () => {
  const me = entry(900, 5);
  const everyone = crowd(202, [me, entry(901, 3), entry(902, 1)]);
  const view = await loadRankingView(cloud(everyone), me.uid, me.raw.name);
  assert.equal(view.rows.length, RANKING_LIMIT);
  assert.deepEqual(view.rows.slice(0, 99).map((row) => row.position), Array.from({ length: 99 }, (_, index) => index + 1));
  assert.equal(view.rows[98].uid, 'u98', 'el 99 es el 99');
  const last = view.rows[99];
  assert.equal(last.uid, me.uid, 'yo ocupo el último hueco');
  assert.equal(last.position, 203, 'con mi puesto real, no con el 100');
  assert.deepEqual(view.mine, { uid: me.uid, exact: true });
  assert.ok(!view.rows.slice(0, 99).some((row) => row.uid === me.uid));
});

test('RANKING: si ya estoy entre los 100 primeros no cambia nada', async () => {
  const everyone = crowd(150);
  const view = await loadRankingView(cloud(everyone), 'u40', 'Jugador40');
  assert.equal(view.rows.length, RANKING_LIMIT);
  assert.equal(view.mine, null);
  assert.equal(view.rows[40].uid, 'u40');
  assert.equal(view.rows[40].position, 41);
  assert.equal(view.rows[99].uid, 'u99', 'el 100 sigue siendo el 100');
});

test('RANKING: el puesto 100 exacto tampoco se aparta, y el 101 sí', async () => {
  const everyone = crowd(150);
  assert.equal((await loadRankingView(cloud(everyone), 'u99', 'Jugador99')).mine, null);
  const view = await loadRankingView(cloud(everyone), 'u100', 'Jugador100');
  assert.equal(view.rows.length, RANKING_LIMIT);
  assert.equal(view.rows[99].uid, 'u100');
  assert.equal(view.rows[99].position, 101);
  assert.equal(view.rows[98].uid, 'u98');
});

test('RANKING: sin sesión, sin nombre o con menos de 100 jugadores sale la lista tal cual', async () => {
  const everyone = crowd(150);
  for (const [uid, name] of [[null, null], ['u120', null], [null, 'Jugador120']] as const) {
    const view = await loadRankingView(cloud(everyone), uid, name);
    assert.equal(view.mine, null);
    assert.equal(view.rows.length, RANKING_LIMIT);
    assert.ok(!view.rows.some((row) => row.uid === 'u120'));
  }
  const few = await loadRankingView(cloud(crowd(30)), 'u10', 'Jugador10');
  assert.equal(few.rows.length, 30);
  assert.equal(few.mine, null);
});

test('RANKING: el desempate cuenta para mi puesto (a igualdad de victorias, menos derrotas primero)', async () => {
  const me = entry(900, 5, 4);
  const everyone = crowd(120, [me, entry(901, 5, 1), entry(902, 5, 9), entry(903, 4)]);
  const view = await loadRankingView(cloud(everyone), me.uid, me.raw.name);
  const mine = view.rows[99];
  assert.equal(mine.uid, me.uid);
  assert.equal(mine.position, 122, '120 por delante + el que empata conmigo con menos derrotas + yo (el de 9 derrotas va detrás)');
});

test('RANKING: solo se leen los que van por delante o empatados conmigo, no toda la base de datos', async () => {
  const me = entry(900, 5);
  const calls: string[] = [];
  await loadRankingView(cloud(crowd(300, [me]), calls), me.uid, me.raw.name);
  assert.deepEqual(calls, ['ranking:101', `from:5:${POSITION_SCAN_LIMIT}`]);
});

test('RANKING: si hay demasiados por delante para contarlos, sale igualmente pero con el puesto marcado como no exacto', async () => {
  const me = entry(900, 5);
  const everyone = crowd(300, [me]);
  const view = await loadRankingView(cloud(everyone), me.uid, me.raw.name, RANKING_LIMIT, 150);
  assert.equal(view.rows.length, RANKING_LIMIT);
  assert.equal(view.rows[99].uid, me.uid);
  assert.deepEqual(view.mine, { uid: me.uid, exact: false });
  assert.ok(view.rows[99].position > RANKING_LIMIT);
});

test('RANKING: si falla buscar mi puesto, la lista sale igual; y la nube que no sabe contar también', async () => {
  const me = entry(900, 5);
  const everyone = crowd(150, [me]);
  const broken: ProfileBackend = { ...cloud(everyone), rankingFrom: async () => { throw new Error('sin red'); } };
  const view = await loadRankingView(broken, me.uid, me.raw.name);
  assert.equal(view.rows.length, RANKING_LIMIT);
  assert.equal(view.mine, null);
  const { rankingFrom: _unused, ...basic } = cloud(everyone);
  assert.equal((await loadRankingView(basic, me.uid, me.raw.name)).mine, null);
  const noProfile: ProfileBackend = { ...cloud(everyone), read: async () => null };
  assert.equal((await loadRankingView(noProfile, me.uid, me.raw.name)).mine, null);
});

test('RANKING: mi fila es la mía (con mis datos reales) y nadie se repite', async () => {
  const me = entry(900, 5, 2);
  const view = await loadRankingView(cloud(crowd(160, [me])), me.uid, me.raw.name);
  const row = view.rows[99];
  assert.deepEqual(parseProfile({ ...row, uid: undefined }), me.raw);
  assert.equal(new Set(view.rows.map((item) => item.uid)).size, view.rows.length);
});

test('RANKING: la cuenta reservada «admin» no sale nunca, ni en la lista ni como «mi fila» aparte', async () => {
  for (const name of ['admin', 'ADMIN', ' Admin ']) {
    const ghost: Entry = { uid: 'ghost', raw: { name, wins: 5, draws: 0, losses: 0, dex: 10, spent: 0 } };
    const everyone = crowd(150, [ghost]);
    const asMe = await loadRankingView(cloud(everyone), ghost.uid, name);
    assert.equal(asMe.mine, null, `${name}: no se aparta`);
    assert.equal(asMe.rows.length, RANKING_LIMIT);
    assert.ok(!asMe.rows.some((row) => row.uid === ghost.uid), `${name}: no sale en la lista`);
    const asOther = await loadRankingView(cloud(everyone), 'u120', 'Jugador120');
    assert.ok(!asOther.rows.some((row) => row.uid === ghost.uid), `${name}: tampoco para los demás`);
  }
  const top: Entry = { uid: 'ghost', raw: { name: 'admin', wins: 5000, draws: 0, losses: 0, dex: 10, spent: 0 } };
  const view = await loadRankingView(cloud(crowd(150, [top])), 'ghost', 'admin');
  assert.ok(!view.rows.some((row) => row.uid === 'ghost'), 'ni siquiera con más victorias que nadie');
  assert.equal(view.rows[0].uid, 'u0');
});
