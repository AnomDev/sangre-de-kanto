import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seededRng } from '../src/game/deck.ts';
import { EMPTY_STATS, averagePoints, cardsPlayed, mostUsed, percent, recordBet, recordMatch, sanitizeStats, totalGames, trimStats } from '../src/game/stats.ts';
import type { MatchRecord, PlayerStats } from '../src/game/stats.ts';
import { catalog } from './_util.ts';

const known = new Set(catalog.map((card) => card.id));
const match = (outcome: MatchRecord['outcome'], mine: number, rival: number, extra: Partial<MatchRecord> = {}): MatchRecord => ({ mine, rival, played: ['25'], evolutions: 0, at: 1_700_000_000_000, mode: 'ai', outcome, ...extra });

test('porcentajes y medias: null sin partidas y un decimal', () => {
  assert.equal(percent(0, 0), null);
  assert.equal(percent(1, 3), 33.3);
  assert.equal(percent(2, 3), 66.7);
  assert.equal(percent(5, 5), 100);
  assert.equal(percent(0, 7), 0);
  assert.equal(averagePoints(10, 0), null);
  assert.equal(averagePoints(25, 4), 6.3);
});

test('cada partida suma una sola vez en su resultado y en su modalidad', () => {
  let stats: PlayerStats = EMPTY_STATS;
  stats = recordMatch(stats, match('win', 12, 8));
  stats = recordMatch(stats, match('loss', 5, 9, { mode: 'online' }));
  stats = recordMatch(stats, match('draw', 7, 7, { mode: 'online' }));
  assert.equal(totalGames(stats), 3);
  assert.deepEqual([stats.wins, stats.losses, stats.draws], [1, 1, 1]);
  assert.deepEqual([stats.aiGames, stats.aiWins, stats.onlineGames, stats.onlineWins], [1, 1, 2, 0]);
  assert.equal(stats.pointsFor, 24);
  assert.equal(stats.pointsAgainst, 24);
});

test('no se modifica el objeto que se recibe', () => {
  const frozen = Object.freeze({ ...EMPTY_STATS, cardUse: Object.freeze({}) }) as PlayerStats;
  const next = recordMatch(frozen, match('win', 3, 1));
  assert.notEqual(next, frozen);
  assert.equal(frozen.wins, 0);
  assert.equal(EMPTY_STATS.wins, 0);
});

test('la racha: sube con victorias, un empate no la rompe, una derrota la pone a cero, y el récord nunca baja', () => {
  let stats: PlayerStats = EMPTY_STATS;
  for (const outcome of ['win', 'win', 'draw', 'win'] as const) stats = recordMatch(stats, match(outcome, 5, outcome === 'win' ? 1 : 5));
  assert.equal(stats.streak, 3);
  assert.equal(stats.bestStreak, 3);
  stats = recordMatch(stats, match('loss', 1, 5));
  assert.equal(stats.streak, 0);
  assert.equal(stats.bestStreak, 3);
  stats = recordMatch(stats, match('win', 5, 1));
  assert.equal(stats.streak, 1);
  assert.equal(stats.bestStreak, 3);
});

test('las partidas destacadas guardan solo la más abultada y se ignoran los empates', () => {
  let stats: PlayerStats = EMPTY_STATS;
  stats = recordMatch(stats, match('win', 10, 8));
  stats = recordMatch(stats, match('win', 20, 5));
  stats = recordMatch(stats, match('win', 12, 11));
  assert.equal(stats.biggestWin?.margin, 15);
  stats = recordMatch(stats, match('loss', 2, 9));
  stats = recordMatch(stats, match('loss', 1, 4));
  assert.equal(stats.biggestLoss?.margin, 7);
  const drawn = recordMatch(EMPTY_STATS, match('draw', 6, 6));
  assert.equal(drawn.biggestWin, null);
  assert.equal(drawn.biggestLoss, null);
});

test('las cartas usadas se cuentan, solo con ids válidos, y mostUsed ordena con desempate estable', () => {
  let stats = recordMatch(EMPTY_STATS, match('win', 5, 1, { played: ['25', '25', '4', '7', '7', 'x', '12345', '-1'] }));
  assert.equal(stats.cardUse['25'], 2);
  assert.equal(stats.cardUse.x, undefined);
  assert.equal(stats.cardUse['12345'], undefined);
  assert.deepEqual(mostUsed(stats, 3), [{ id: '7', uses: 2 }, { id: '25', uses: 2 }, { id: '4', uses: 1 }].sort((a, b) => b.uses - a.uses || Number(a.id) - Number(b.id)));
  assert.equal(cardsPlayed(stats), 5);
  stats = recordMatch(stats, match('win', 5, 1, { played: ['4', '4'] }));
  assert.equal(mostUsed(stats, 1)[0].id, '4');
});

test('las fechas: since es la primera partida, last la última, aunque lleguen desordenadas', () => {
  let stats = recordMatch(EMPTY_STATS, match('win', 5, 1, { at: 2000 }));
  stats = recordMatch(stats, match('win', 5, 1, { at: 1000 }));
  stats = recordMatch(stats, match('win', 5, 1, { at: 3000 }));
  assert.equal(stats.since, 1000);
  assert.equal(stats.last, 3000);
});

test('valores absurdos se acotan: marcadores, evoluciones, fechas y contadores', () => {
  const huge = recordMatch(EMPTY_STATS, match('win', 1e12, -50, { evolutions: 1e9, at: Number.NaN }));
  assert.ok(huge.pointsFor <= 999 && huge.pointsAgainst === 0);
  assert.ok(huge.evolutions <= 99);
  assert.equal(huge.last, 0);
  let stats: PlayerStats = { ...EMPTY_STATS, wins: 1_000_000, streak: 1_000_000 };
  stats = recordMatch(stats, match('win', 1, 0));
  assert.equal(stats.wins, 1_000_000);
  assert.equal(stats.streak, 1_000_000);
});

test('las apuestas anotan ganadas, perdidas y cartas; las cartas se acotan a 99', () => {
  let stats = recordBet(undefined, true, 3);
  stats = recordBet(stats, false, 5);
  stats = recordBet(stats, true, 1000);
  assert.deepEqual([stats.betsWon, stats.betsLost, stats.betCardsWon, stats.betCardsLost], [2, 1, 3 + 99, 5]);
});

test('sanitizeStats: lo roto se descarta, lo que falta vale 0 y nunca lanza (500 entradas aleatorias)', () => {
  assert.equal(sanitizeStats(null), undefined);
  assert.equal(sanitizeStats('x'), undefined);
  assert.equal(sanitizeStats([]), undefined);
  assert.deepEqual(sanitizeStats({}), { ...EMPTY_STATS, cardUse: {} });
  const rng = seededRng(51);
  const odd = [() => rng() * 1e15, () => -rng() * 100, () => Number.NaN, () => 'texto', () => null, () => ({}), () => [1], () => Infinity, () => true];
  for (let index = 0; index < 500; index++) {
    const raw: Record<string, unknown> = {};
    for (const key of Object.keys(EMPTY_STATS)) raw[key] = odd[Math.floor(rng() * odd.length)]();
    raw.cardUse = { '25': odd[Math.floor(rng() * odd.length)](), '9999': 5, x: 3 };
    const clean = sanitizeStats(raw, known)!;
    for (const [key, value] of Object.entries(clean)) {
      if (typeof value === 'number') assert.ok(Number.isFinite(value) && value >= 0, `${key}=${value}`);
    }
    assert.ok(clean.bestStreak >= clean.streak);
    assert.equal(clean.cardUse['9999'], undefined);
    assert.equal(clean.cardUse.x, undefined);
  }
});

test('sanitizeStats(recordMatch(...)) devuelve lo mismo: guardar y leer no cambia nada', () => {
  let stats: PlayerStats = EMPTY_STATS;
  const rng = seededRng(52);
  for (let index = 0; index < 60; index++) {
    const outcome = (['win', 'loss', 'draw'] as const)[Math.floor(rng() * 3)];
    stats = recordMatch(stats, match(outcome, Math.floor(rng() * 30), Math.floor(rng() * 30), { mode: rng() < 0.5 ? 'ai' : 'online', played: [String(1 + Math.floor(rng() * 386))], at: 1_700_000_000_000 + index }));
  }
  assert.deepEqual(sanitizeStats(JSON.parse(JSON.stringify(stats)), known), stats);
});

test('trimStats se queda con las más usadas sin tocar el resto', () => {
  let stats: PlayerStats = EMPTY_STATS;
  for (let id = 1; id <= 200; id++) stats = recordMatch(stats, match('win', 5, 1, { played: Array.from({ length: (id % 7) + 1 }, () => String(id)) }));
  const trimmed = trimStats(stats, 20);
  assert.equal(Object.keys(trimmed.cardUse).length, 20);
  assert.equal(trimmed.wins, stats.wins);
  assert.deepEqual(mostUsed(trimmed, 5), mostUsed(stats, 5));
  assert.equal(Object.keys(trimStats(stats, 0).cardUse).length, 0);
});
