import { DROP_CONFIG, STARTER_COLLECTION, NO_PITY, advancePity, rollDrop } from './drops.ts';
import { canFieldDeck } from './deckbuilder.ts';
import { deckBookFields, parseDeckBook } from './decks.ts';
import type { SavedDeck } from './decks.ts';
import type { DropResult, Outcome, OwnedCounts, Pity } from './drops.ts';
import type { Owe } from './bets.ts';
import { recordMatch, sanitizeStats } from './stats.ts';
import type { MatchSummary, PlayerStats } from './stats.ts';
import { MAX_COINS, rollPayout } from './wallet.ts';
import type { Card } from './types.ts';

export const COLLECTION_STORAGE_KEY = 'sangre_de_kanto_coleccion_v1';
const STORAGE_VERSION = 1;
/**
 * Tope técnico de copias de una misma carta en la colección. No es una regla de juego: es lo que admiten el guardado, las reglas de Firebase y las
 * apuestas (`<= 99`). Lo que limita las copias en una partida es el mazo (`MAX_COPIES`, 2), no la colección.
 */
export const MAX_OWNED_COPIES = 99;

/**
 * Cuenta reservada `admin`. No sale en el ranking y es la única que abre sobres sin esperar las 8 horas. No se confía en el nombre por sí solo (antes bastaba con registrarlo el primero para
 * tener privilegios): lo que lo garantiza es la regla de `packAt` en `database.rules.json`, que mira a quién pertenece `names/admin`, un dato que nadie puede cambiar una vez reservado.
 */
export const TEST_ACCOUNT_NAME = 'admin';

/** Longitud máxima de la clave que identifica una partida premiada (la misma que se acepta al leer lo guardado). */
export const MAX_CLAIM_KEY = 40;

/** Si ese nombre de entrenador es el reservado `admin` (sin distinguir mayúsculas). */
export const isTestAccount = (name: string | null): boolean => name !== null && name.trim().toLowerCase() === TEST_ACCOUNT_NAME;

/** Subconjunto de `Storage` que usa la colección (permite probarla sin navegador). */
export interface CollectionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface CollectionState {
  /** Número de Pokédex -> copias que tienes. */
  readonly owned: OwnedCounts;
  readonly pity: Pity;
  /** Premios online entregados hoy. */
  readonly online: { readonly day: string; readonly drops: number };
  /** Últimas partidas ya premiadas, para no premiar dos veces la misma. */
  readonly claimed: readonly string[];
  /** Salas online con apuesta en las que has jugado y de las que aún puedes deber cartas (si el ganador elige cuando ya no estás). */
  readonly owes?: readonly Owe[];
  /** Estadísticas del jugador (partidas, victorias, cartas más usadas...). Ausentes hasta la primera partida registrada. */
  readonly stats?: PlayerStats;
  /** Mazos propios del jugador (hasta `MAX_DECKS`). Ausente = no ha creado ninguno y juega con un mazo aleatorio. Viajan con la cuenta. */
  readonly decks?: readonly SavedDeck[];
  /** Identificador del mazo con el que juega (uno de `decks`). Ausente = ninguno: se juega con un mazo aleatorio. */
  readonly activeDeck?: string;
  /** Números de Pokédex de todas las cartas que has tenido alguna vez (aunque las hayas cambiado o perdido). Ausente en cuentas antiguas: se toma lo que tienes. */
  readonly seen?: readonly string[];
  /** Euros gastados en la tienda de trueque (lo que costó todo lo que has comprado). Ausente hasta el primer cambio. */
  readonly spent?: number;
  /** Dinero (euros) que llevas encima: lo que dan las partidas contra la IA y se gasta en El Rastro. Ausente = 0. */
  readonly coins?: number;
  /** Hora del SERVIDOR (ms) a la que se abrió el último sobre diario. Ausente = todavía no has abierto ninguno. Solo existe en cuentas. */
  readonly packAt?: number;
}

/** Lo que se guarda de los mazos propios (nada si no hay), igual en el navegador y en la nube. */
export const deckField = (state: CollectionState): { readonly decks?: readonly SavedDeck[]; readonly activeDeck?: string } => deckBookFields({ decks: state.decks ?? [], activeId: state.activeDeck ?? null });

/** Tope de una hora de servidor válida (año 2200): evita números imposibles en datos manipulados. */
export const MAX_PACK_AT = 7_258_118_400_000;

/** Tope de lo que se anota como gastado (no es una regla de juego: evita números imposibles en datos manipulados). */
export const MAX_SPENT = 100_000_000;

/** Lo que se guarda de las cartas que has tenido, de lo gastado en trueques y del dinero (nada si no hay), igual en el navegador y en la nube. Las cartas van como mapa de bits. */
export const progressFields = (state: CollectionState): { readonly seen?: string; readonly spent?: number; readonly coins?: number } => ({
  ...(state.seen === undefined || state.seen.length === 0 ? {} : { seen: encodeSeen(state.seen) }),
  ...(state.spent === undefined || state.spent <= 0 ? {} : { spent: state.spent }),
  ...(state.coins === undefined || state.coins <= 0 ? {} : { coins: state.coins }),
});

const byPokedexNumber = (a: string, b: string): number => Number(a) - Number(b);

/**
 * Las cartas que has tenido, como un mapa de bits en hexadecimal: la carta n es el bit n-1 (cuatro cartas por dígito). Las 493 caben en 124 caracteres, frente
 * a unos 2000 de una lista de números, y eso es espacio que `meta` (con un tope fijo en las reglas de Firebase) dedica a las estadísticas.
 */
export function encodeSeen(ids: readonly string[]): string {
  const numbers = ids.map(Number).filter((id) => Number.isInteger(id) && id >= 1);
  const digits = new Array<number>(Math.ceil(Math.max(0, ...numbers) / 4)).fill(0);
  for (const id of numbers) digits[Math.floor((id - 1) / 4)] |= 1 << ((id - 1) % 4);
  return digits.map((digit) => digit.toString(16)).join('');
}

/** Inversa de `encodeSeen`: las cartas (que existan en `known`) marcadas en el mapa de bits, en orden de Pokédex. Un texto que no sea hexadecimal da una lista vacía. */
export function decodeSeen(text: string, known: ReadonlySet<string>): string[] {
  if (!/^[0-9a-f]*$/.test(text) || text.length > 512) return [];
  const ids: string[] = [];
  for (let index = 0; index < text.length; index++) {
    const digit = parseInt(text[index], 16);
    for (let bit = 0; bit < 4; bit++) if ((digit & (1 << bit)) !== 0 && known.has(String(index * 4 + bit + 1))) ids.push(String(index * 4 + bit + 1));
  }
  return ids;
}

/** Cuántas cartas distintas has tenido alguna vez: las anotadas más las que tienes ahora. */
export function seenCount(state: CollectionState): number {
  const all = new Set<string>(state.seen ?? []);
  for (const id of Object.keys(state.owned)) all.add(id);
  return all.size;
}

/**
 * Pasa de una colección a la siguiente anotando las cartas que has llegado a tener: lo anotado antes, lo que tenías y lo que tienes ahora.
 * Así una carta cambiada, apostada o perdida sigue contando en la Pokédex. Devuelve la misma colección si no hay nada nuevo que anotar.
 */
export function trackProgress(previous: CollectionState, next: CollectionState): CollectionState {
  const all = new Set<string>([...(previous.seen ?? []), ...Object.keys(previous.owned), ...(next.seen ?? []), ...Object.keys(next.owned)]);
  if (next.seen !== undefined && next.seen.length === all.size) return next;
  return { ...next, seen: [...all].sort(byPokedexNumber) };
}

export type GameMode = 'ai' | 'online';

export interface ClaimRequest {
  /** Identifica la partida: la misma clave nunca se premia dos veces. */
  readonly key: string;
  readonly mode: GameMode;
  readonly outcome: Outcome;
  /** Marcador y cartas de la partida, para las estadísticas. Sin esto la partida se premia igual pero no se cuenta. */
  readonly match?: MatchSummary;
}

/** Lo que se le cuenta al jugador al acabar la partida. `coins` es el dinero que ha dado (ausente = esta vez nada). */
export type Reward =
  | { readonly kind: 'card'; readonly drop: DropResult; readonly coins?: number }
  | { readonly kind: 'online'; readonly outcome: Outcome }
  | { readonly kind: 'none'; readonly outcome: Outcome; readonly coins?: number };

export interface ClaimOptions {
  readonly rng?: () => number;
  /** Día de hoy (`AAAA-MM-DD`); inyectable para los tests. */
  readonly today?: string;
  /** Hora de la partida (ms); inyectable para los tests. */
  readonly now?: number;
}

export function dayKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function initialCollection(): CollectionState {
  return { owned: { ...STARTER_COLLECTION }, pity: NO_PITY, online: { day: '', drops: 0 }, claimed: [] };
}

/** Cartas distintas que tienes. */
export const distinctOwned = (state: CollectionState): number => Object.values(state.owned).filter((copies) => copies > 0).length;

/** Las cartas del catálogo que tienes, en el orden de la Pokédex. */
export const ownedCards = (catalog: readonly Card[], state: CollectionState): Card[] => catalog.filter((card) => (state.owned[card.id] ?? 0) > 0);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown, max: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max;

/** Lee lo guardado. Devuelve null si no hay nada o no es fiable (otra versión, cartas que no existen, números imposibles). */
export function parseCollection(raw: string | null, catalog: readonly Card[]): CollectionState | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.v !== STORAGE_VERSION || !isRecord(parsed.owned) || !isRecord(parsed.pity) || !isRecord(parsed.online)) return null;
    const known = new Set(catalog.map((card) => card.id));
    const owned: Record<string, number> = {};
    for (const [id, copies] of Object.entries(parsed.owned)) {
      if (!known.has(id) || typeof copies !== 'number' || !Number.isInteger(copies) || copies < 1 || copies > MAX_OWNED_COPIES) return null;
      owned[id] = copies;
    }
    const { uncommon, rare } = parsed.pity;
    const { day, drops } = parsed.online;
    if (!isCount(uncommon, 1000) || !isCount(rare, 1000) || typeof day !== 'string' || day.length > 10 || typeof drops !== 'number' || !Number.isInteger(drops) || drops < 0 || drops > 1000) return null;
    const claimed = Array.isArray(parsed.claimed) ? parsed.claimed.filter((key): key is string => typeof key === 'string' && key.length <= MAX_CLAIM_KEY).slice(-DROP_CONFIG.rememberedClaims) : [];
    if (!canFieldDeck(owned, catalog)) return null;
    const owes = Array.isArray(parsed.owes)
      ? parsed.owes.filter((owe): owe is Owe => isRecord(owe) && typeof owe.code === 'string' && owe.code.length <= 8 && typeof owe.at === 'number' && Number.isFinite(owe.at)).slice(-10)
      : [];
    const stats = sanitizeStats(parsed.stats, known);
    const book = parseDeckBook(parsed.decks, parsed.activeDeck, parsed.deck, known);
    const seen = typeof parsed.seen === 'string'
      ? decodeSeen(parsed.seen, known)
      : Array.isArray(parsed.seen)
        ? [...new Set(parsed.seen.filter((id): id is string => typeof id === 'string' && known.has(id)))].sort(byPokedexNumber)
        : [];
    const spent = typeof parsed.spent === 'number' && Number.isInteger(parsed.spent) && parsed.spent > 0 ? Math.min(parsed.spent, MAX_SPENT) : 0;
    const coins = typeof parsed.coins === 'number' && Number.isInteger(parsed.coins) && parsed.coins > 0 ? Math.min(parsed.coins, MAX_COINS) : 0;
    const packAt = typeof parsed.packAt === 'number' && Number.isInteger(parsed.packAt) && parsed.packAt > 0 && parsed.packAt < MAX_PACK_AT ? parsed.packAt : 0;
    return { owned, pity: { uncommon, rare }, online: { day, drops }, claimed, ...(owes.length === 0 ? {} : { owes }), ...(stats === undefined ? {} : { stats }), ...(book.decks.length === 0 ? {} : { decks: book.decks, ...(book.activeId === null ? {} : { activeDeck: book.activeId }) }), ...(seen.length === 0 ? {} : { seen }), ...(spent === 0 ? {} : { spent }), ...(coins === 0 ? {} : { coins }), ...(packAt === 0 ? {} : { packAt }) };
  } catch {
    return null;
  }
}

/** `localStorage` o null si no está disponible (modo privado, bloqueado...). */
export function browserStorage(): CollectionStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** La colección guardada en este navegador o, si no hay (o no es fiable), la inicial. */
export function loadCollection(catalog: readonly Card[], storage: CollectionStorage | null = browserStorage()): CollectionState {
  if (storage === null) return initialCollection();
  try {
    return parseCollection(storage.getItem(COLLECTION_STORAGE_KEY), catalog) ?? initialCollection();
  } catch {
    return initialCollection();
  }
}

/** Guarda la colección. Devuelve false si no se pudo escribir (la partida sigue, solo no se recordará). */
export function saveCollection(state: CollectionState, storage: CollectionStorage | null = browserStorage()): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(COLLECTION_STORAGE_KEY, JSON.stringify({ v: STORAGE_VERSION, owned: state.owned, pity: state.pity, online: state.online, claimed: state.claimed, ...(state.owes === undefined || state.owes.length === 0 ? {} : { owes: state.owes }), ...(state.stats === undefined ? {} : { stats: state.stats }), ...deckField(state), ...progressFields(state), ...(state.packAt === undefined ? {} : { packAt: state.packAt }) }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Resuelve el premio de una partida terminada. Solo las victorias contra la IA dan carta; cualquier resultado contra la IA suma al contador de garantía y puede
 * dar dinero (ver `WALLET_CONFIG`; hace falta el marcador de la partida para calcularlo).
 * Las partidas online (contra otra persona) no dan carta, dinero ni mueven la garantía, para que no se puedan fabricar premios con varias cuentas; sí cuentan en las
 * estadísticas y el ranking. Una partida (`key`) ya premiada no vuelve a dar nada ni cambia el estado.
 */
export function claimReward(state: CollectionState, catalog: readonly Card[], request: ClaimRequest, options: ClaimOptions = {}): { readonly state: CollectionState; readonly reward: Reward | null } {
  // una clave que parseCollection descartaría al recargar (de más de 40 caracteres o vacía) no se podría recordar: la misma partida se premiaría otra vez
  if (typeof request.key !== 'string' || request.key === '' || request.key.length > MAX_CLAIM_KEY) return { state, reward: null };
  if (state.claimed.includes(request.key)) return { state, reward: null };
  const today = options.today ?? dayKey();
  const online = state.online.day === today ? state.online : { day: today, drops: 0 };
  const claimed = [...state.claimed, request.key].slice(-DROP_CONFIG.rememberedClaims);
  const counted: CollectionState =
    request.match === undefined ? state : { ...state, stats: recordMatch(state.stats, { ...request.match, at: options.now ?? Date.now(), mode: request.mode, outcome: request.outcome }) };
  /** El dinero se tira siempre DESPUÉS de la carta, para que la carta que cae no dependa de si hay dinero. */
  const payout = (): number => (request.match === undefined ? 0 : rollPayout({ outcome: request.outcome, turns: request.match.turns ?? 0, mine: request.match.mine, rival: request.match.rival }, options.rng));
  const withCoins = (next: CollectionState, coins: number): CollectionState => (coins <= 0 ? next : { ...next, coins: Math.min(MAX_COINS, (next.coins ?? 0) + coins) });

  if (request.mode === 'online') {
    return { state: { ...counted, online, claimed }, reward: { kind: 'online', outcome: request.outcome } };
  }
  if (request.outcome !== 'win') {
    const coins = payout();
    return { state: withCoins({ ...counted, pity: advancePity(state.pity, request.outcome, null), online, claimed }, coins), reward: { kind: 'none', outcome: request.outcome, ...(coins > 0 ? { coins } : {}) } };
  }
  const rolled = rollDrop(catalog, state.owned, state.pity, options.rng);
  if (rolled === null) {
    const coins = payout();
    return { state: withCoins({ ...counted, online, claimed }, coins), reward: { kind: 'none', outcome: 'win', ...(coins > 0 ? { coins } : {}) } };
  }
  const copies = Math.min(MAX_OWNED_COPIES, (state.owned[rolled.card.id] ?? 0) + 1);
  const coins = payout();
  const next: CollectionState = withCoins(
    {
      ...counted,
      owned: { ...state.owned, [rolled.card.id]: copies },
      pity: advancePity(state.pity, 'win', rolled.card),
      online,
      claimed,
    },
    coins,
  );
  return { state: next, reward: { kind: 'card', drop: { card: rolled.card, isNew: copies === 1, copies, guaranteed: rolled.guaranteed, chance: rolled.chance }, ...(coins > 0 ? { coins } : {}) } };
}
