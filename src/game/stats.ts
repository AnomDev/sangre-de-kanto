import { localeTag } from '../i18n/index.ts';

/*
 * ESTADÍSTICAS DEL JUGADOR. Se guardan dentro de la colección (`CollectionState.stats`), así que viajan con la cuenta a la nube y con la copia del navegador.
 * Todo son contadores pequeños y acotados: aunque se juegue durante años, ocupan unos pocos KB (el peor caso, con las 493 cartas usadas, cabe sobrado en
 * el límite de 12000 caracteres de `meta` en Firebase; lo comprueba `cartas-estadisticas.test.js`).
 */

export type StatsMode = 'ai' | 'online';
export type StatsOutcome = 'win' | 'loss' | 'draw';

/** Una partida destacada (la victoria o la derrota más abultada). */
export interface BestMatch {
  /** Diferencia de puntos del marcador final, siempre positiva. */
  readonly margin: number;
  readonly mine: number;
  readonly rival: number;
  /** Cuándo se jugó (milisegundos desde 1970). */
  readonly at: number;
  readonly mode: StatsMode;
}

export interface PlayerStats {
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly aiGames: number;
  readonly aiWins: number;
  readonly onlineGames: number;
  readonly onlineWins: number;
  /** Victorias seguidas ahora (un empate no la rompe; una derrota sí). */
  readonly streak: number;
  readonly bestStreak: number;
  /** Suma de los puntos del marcador final de todas las partidas, tuyos y del rival. */
  readonly pointsFor: number;
  readonly pointsAgainst: number;
  readonly evolutions: number;
  readonly biggestWin: BestMatch | null;
  readonly biggestLoss: BestMatch | null;
  /** Número de Pokédex -> veces que has jugado esa carta en una partida. */
  readonly cardUse: Readonly<Record<string, number>>;
  readonly betsWon: number;
  readonly betsLost: number;
  readonly betCardsWon: number;
  readonly betCardsLost: number;
  /** Fecha de la primera y de la última partida registradas (0 = ninguna). */
  readonly since: number;
  readonly last: number;
}

export const EMPTY_STATS: PlayerStats = {
  wins: 0,
  losses: 0,
  draws: 0,
  aiGames: 0,
  aiWins: 0,
  onlineGames: 0,
  onlineWins: 0,
  streak: 0,
  bestStreak: 0,
  pointsFor: 0,
  pointsAgainst: 0,
  evolutions: 0,
  biggestWin: null,
  biggestLoss: null,
  cardUse: {},
  betsWon: 0,
  betsLost: 0,
  betCardsWon: 0,
  betCardsLost: 0,
  since: 0,
  last: 0,
};

/** Lo que se cuenta de una partida al terminarla (la hora y el modo los pone quien la registra). */
export interface MatchSummary {
  /** Puntos tuyos y del rival en el marcador final. */
  readonly mine: number;
  readonly rival: number;
  /** Números de Pokédex de las cartas que jugaste (una entrada por cada vez que jugaste una). */
  readonly played: readonly string[];
  readonly evolutions: number;
  /** Movimientos de la partida (jugar una carta o pasar, de los dos jugadores). Sirve para calcular el dinero que da; no se guarda en las estadísticas. */
  readonly turns?: number;
}

export interface MatchRecord extends MatchSummary {
  readonly at: number;
  readonly mode: StatsMode;
  readonly outcome: StatsOutcome;
}

const MAX_COUNT = 1_000_000;
const MAX_POINTS = 1_000_000_000;
const MAX_SCORE = 999;
const MAX_CARD_USE = 99_999;
const MAX_TIME = 8_640_000_000_000_000;

const clamp = (value: unknown, max: number): number => (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, Math.floor(value))) : 0);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const CARD_KEY = /^\d{1,3}$/;

/** Partidas jugadas en total. */
export const totalGames = (stats: PlayerStats): number => stats.wins + stats.losses + stats.draws;

/** Porcentaje (con un decimal) de `part` sobre `whole`, o null si no hay partidas. */
export const percent = (part: number, whole: number): number | null => (whole <= 0 ? null : Math.round((1000 * part) / whole) / 10);

/** Media de puntos por partida (con un decimal), o null si no hay partidas. */
export const averagePoints = (points: number, games: number): number | null => (games <= 0 ? null : Math.round((10 * points) / games) / 10);

/** Las cartas que más has jugado, de más a menos (a igualdad, por número de Pokédex). */
export function mostUsed(stats: PlayerStats, limit = 3): { readonly id: string; readonly uses: number }[] {
  return Object.entries(stats.cardUse)
    .filter(([, uses]) => uses > 0)
    .map(([id, uses]) => ({ id, uses }))
    .sort((a, b) => b.uses - a.uses || Number(a.id) - Number(b.id))
    .slice(0, limit);
}

/** Total de veces que has jugado una carta (cualquiera). */
export const cardsPlayed = (stats: PlayerStats): number => Object.values(stats.cardUse).reduce((sum, uses) => sum + uses, 0);

const better = (current: BestMatch | null, candidate: BestMatch): BestMatch => (current === null || candidate.margin > current.margin ? candidate : current);

/** Suma una partida terminada a las estadísticas. No modifica las recibidas. */
export function recordMatch(previous: PlayerStats | undefined, match: MatchRecord): PlayerStats {
  const stats = previous ?? EMPTY_STATS;
  const mine = clamp(match.mine, MAX_SCORE);
  const rival = clamp(match.rival, MAX_SCORE);
  const at = clamp(match.at, MAX_TIME);
  const win = match.outcome === 'win';
  const loss = match.outcome === 'loss';
  const streak = win ? Math.min(MAX_COUNT, stats.streak + 1) : loss ? 0 : stats.streak;
  const cardUse: Record<string, number> = { ...stats.cardUse };
  for (const id of match.played) if (CARD_KEY.test(id)) cardUse[id] = Math.min(MAX_CARD_USE, (cardUse[id] ?? 0) + 1);
  const result: BestMatch = { margin: Math.abs(mine - rival), mine, rival, at, mode: match.mode };
  return {
    wins: Math.min(MAX_COUNT, stats.wins + (win ? 1 : 0)),
    losses: Math.min(MAX_COUNT, stats.losses + (loss ? 1 : 0)),
    draws: Math.min(MAX_COUNT, stats.draws + (match.outcome === 'draw' ? 1 : 0)),
    aiGames: Math.min(MAX_COUNT, stats.aiGames + (match.mode === 'ai' ? 1 : 0)),
    aiWins: Math.min(MAX_COUNT, stats.aiWins + (match.mode === 'ai' && win ? 1 : 0)),
    onlineGames: Math.min(MAX_COUNT, stats.onlineGames + (match.mode === 'online' ? 1 : 0)),
    onlineWins: Math.min(MAX_COUNT, stats.onlineWins + (match.mode === 'online' && win ? 1 : 0)),
    streak,
    bestStreak: Math.max(stats.bestStreak, streak),
    pointsFor: Math.min(MAX_POINTS, stats.pointsFor + mine),
    pointsAgainst: Math.min(MAX_POINTS, stats.pointsAgainst + rival),
    evolutions: Math.min(MAX_COUNT, stats.evolutions + clamp(match.evolutions, 99)),
    biggestWin: win && mine > rival ? better(stats.biggestWin, result) : stats.biggestWin,
    biggestLoss: loss && rival > mine ? better(stats.biggestLoss, result) : stats.biggestLoss,
    cardUse,
    betsWon: stats.betsWon,
    betsLost: stats.betsLost,
    betCardsWon: stats.betCardsWon,
    betCardsLost: stats.betCardsLost,
    since: stats.since === 0 ? at : Math.min(stats.since, at),
    last: Math.max(stats.last, at),
  };
}

/** Anota el resultado de una apuesta resuelta: cuántas cartas ganaste o perdiste en ella. */
export function recordBet(previous: PlayerStats | undefined, won: boolean, cards: number): PlayerStats {
  const stats = previous ?? EMPTY_STATS;
  const amount = clamp(cards, 99);
  return won
    ? { ...stats, betsWon: Math.min(MAX_COUNT, stats.betsWon + 1), betCardsWon: Math.min(MAX_COUNT, stats.betCardsWon + amount) }
    : { ...stats, betsLost: Math.min(MAX_COUNT, stats.betsLost + 1), betCardsLost: Math.min(MAX_COUNT, stats.betCardsLost + amount) };
}

function sanitizeBest(raw: unknown): BestMatch | null {
  if (!isRecord(raw)) return null;
  const mine = clamp(raw.mine, MAX_SCORE);
  const rival = clamp(raw.rival, MAX_SCORE);
  const margin = Math.abs(mine - rival);
  if (margin === 0 || (raw.mode !== 'ai' && raw.mode !== 'online')) return null;
  return { margin, mine, rival, at: clamp(raw.at, MAX_TIME), mode: raw.mode };
}

/**
 * Lee unas estadísticas guardadas (de este navegador o de la nube). Lo que falte vale 0 y lo que no sea fiable se descarta: unas estadísticas rotas nunca
 * invalidan la colección entera, simplemente empiezan de cero. `known` (opcional) son los números de Pokédex que existen.
 */
export function sanitizeStats(raw: unknown, known?: ReadonlySet<string>): PlayerStats | undefined {
  if (!isRecord(raw)) return undefined;
  const cardUse: Record<string, number> = {};
  if (isRecord(raw.cardUse)) {
    for (const [id, uses] of Object.entries(raw.cardUse)) {
      const count = clamp(uses, MAX_CARD_USE);
      if (CARD_KEY.test(id) && count > 0 && (known === undefined || known.has(id))) cardUse[id] = count;
    }
  }
  const stats: PlayerStats = {
    wins: clamp(raw.wins, MAX_COUNT),
    losses: clamp(raw.losses, MAX_COUNT),
    draws: clamp(raw.draws, MAX_COUNT),
    aiGames: clamp(raw.aiGames, MAX_COUNT),
    aiWins: clamp(raw.aiWins, MAX_COUNT),
    onlineGames: clamp(raw.onlineGames, MAX_COUNT),
    onlineWins: clamp(raw.onlineWins, MAX_COUNT),
    streak: clamp(raw.streak, MAX_COUNT),
    bestStreak: clamp(raw.bestStreak, MAX_COUNT),
    pointsFor: clamp(raw.pointsFor, MAX_POINTS),
    pointsAgainst: clamp(raw.pointsAgainst, MAX_POINTS),
    evolutions: clamp(raw.evolutions, MAX_COUNT),
    biggestWin: sanitizeBest(raw.biggestWin),
    biggestLoss: sanitizeBest(raw.biggestLoss),
    cardUse,
    betsWon: clamp(raw.betsWon, MAX_COUNT),
    betsLost: clamp(raw.betsLost, MAX_COUNT),
    betCardsWon: clamp(raw.betCardsWon, MAX_COUNT),
    betCardsLost: clamp(raw.betCardsLost, MAX_COUNT),
    since: clamp(raw.since, MAX_TIME),
    last: clamp(raw.last, MAX_TIME),
  };
  return { ...stats, bestStreak: Math.max(stats.bestStreak, stats.streak) };
}

/** Las mismas estadísticas con solo las `limit` cartas más usadas (para no pasarse del tamaño máximo en la nube). */
export function trimStats(stats: PlayerStats, limit: number): PlayerStats {
  const cardUse: Record<string, number> = {};
  for (const { id, uses } of mostUsed(stats, limit)) cardUse[id] = uses;
  return { ...stats, cardUse };
}

/** Fecha corta y legible en el idioma elegido: «12 de marzo de 2026» / «12 March 2026». */
export function formatDate(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return '';
  return new Date(at).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' });
}
