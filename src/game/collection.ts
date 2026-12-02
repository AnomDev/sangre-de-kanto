import { DROP_CONFIG, STARTER_COLLECTION, NO_PITY, advancePity, rollDrop } from './drops.ts';
import { canFieldDeck } from './deckbuilder.ts';
import { DECK_SIZE } from './pokemonCards.ts';
import type { DropResult, Outcome, OwnedCounts, Pity } from './drops.ts';
import type { Owe } from './bets.ts';
import { recordMatch, sanitizeStats } from './stats.ts';
import type { MatchSummary, PlayerStats } from './stats.ts';
import type { Card } from './types.ts';

export const COLLECTION_STORAGE_KEY = 'sangre_de_kanto_coleccion_v1';
const STORAGE_VERSION = 1;
/**
 * Tope técnico de copias de una misma carta en la colección. No es una regla de juego: es lo que admiten el guardado, las reglas de Firebase y las
 * apuestas (`<= 99`). Lo que limita las copias en una partida es el mazo (`MAX_COPIES`, 2), no la colección.
 */
export const MAX_OWNED_COPIES = 99;

/** Cuenta de pruebas: al iniciar sesión con este nombre de entrenador se le dan todas las cartas con el máximo de copias. */
export const TEST_ACCOUNT_NAME = 'admin';

/** Si ese nombre de entrenador es el de la cuenta de pruebas (sin distinguir mayúsculas). */
export const isTestAccount = (name: string | null): boolean => name !== null && name.trim().toLowerCase() === TEST_ACCOUNT_NAME;

/** Todas las cartas del catálogo con `MAX_OWNED_COPIES` copias. Devuelve la misma colección si ya las tiene, para no provocar guardados de más. */
export function withAllCards(state: CollectionState, catalog: readonly Card[]): CollectionState {
  if (catalog.every((card) => state.owned[card.id] === MAX_OWNED_COPIES)) return state;
  const owned: Record<string, number> = { ...state.owned };
  for (const card of catalog) owned[card.id] = MAX_OWNED_COPIES;
  return trackProgress(state, { ...state, owned });
}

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
  /** Mazo propio del jugador (números de Pokédex, con repeticiones). Ausente = juega con un mazo aleatorio. Viaja con la cuenta. */
  readonly deck?: readonly string[];
  /** Números de Pokédex de todas las cartas que has tenido alguna vez (aunque las hayas cambiado o perdido). Ausente en cuentas antiguas: se toma lo que tienes. */
  readonly seen?: readonly string[];
  /** Euros gastados en la tienda de trueque (lo que costó todo lo que has comprado). Ausente hasta el primer cambio. */
  readonly spent?: number;
  /** Hora del SERVIDOR (ms) a la que se abrió el último sobre diario. Ausente = todavía no has abierto ninguno. Solo existe en cuentas. */
  readonly packAt?: number;
}

/** Lo que se guarda del mazo propio (nada si no hay), igual en el navegador y en la nube. */
export const deckField = (state: CollectionState): { readonly deck?: readonly string[] } => (state.deck === undefined ? {} : { deck: state.deck });

/** Tope de una hora de servidor válida (año 2200): evita números imposibles en datos manipulados. */
export const MAX_PACK_AT = 7_258_118_400_000;

/** Tope de lo que se anota como gastado (no es una regla de juego: evita números imposibles en datos manipulados). */
export const MAX_SPENT = 100_000_000;

/** Lo que se guarda de las cartas que has tenido y de lo gastado en trueques (nada si no hay), igual en el navegador y en la nube. Las cartas van como mapa de bits. */
export const progressFields = (state: CollectionState): { readonly seen?: string; readonly spent?: number } => ({
  ...(state.seen === undefined || state.seen.length === 0 ? {} : { seen: encodeSeen(state.seen) }),
  ...(state.spent === undefined || state.spent <= 0 ? {} : { spent: state.spent }),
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

/** Lo que se le cuenta al jugador al acabar la partida. */
export type Reward =
  | { readonly kind: 'card'; readonly drop: DropResult }
  | { readonly kind: 'online'; readonly outcome: Outcome }
  | { readonly kind: 'none'; readonly outcome: Outcome };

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
    const claimed = Array.isArray(parsed.claimed) ? parsed.claimed.filter((key): key is string => typeof key === 'string' && key.length <= 40).slice(-DROP_CONFIG.rememberedClaims) : [];
    if (!canFieldDeck(owned, catalog)) return null;
    const owes = Array.isArray(parsed.owes)
      ? parsed.owes.filter((owe): owe is Owe => isRecord(owe) && typeof owe.code === 'string' && owe.code.length <= 8 && typeof owe.at === 'number' && Number.isFinite(owe.at)).slice(-10)
      : [];
    const stats = sanitizeStats(parsed.stats, known);
    const deck = Array.isArray(parsed.deck) && parsed.deck.length === DECK_SIZE && parsed.deck.every((id) => typeof id === 'string' && known.has(id)) ? (parsed.deck as string[]) : undefined;
    const seen = typeof parsed.seen === 'string'
      ? decodeSeen(parsed.seen, known)
      : Array.isArray(parsed.seen)
        ? [...new Set(parsed.seen.filter((id): id is string => typeof id === 'string' && known.has(id)))].sort(byPokedexNumber)
        : [];
    const spent = typeof parsed.spent === 'number' && Number.isInteger(parsed.spent) && parsed.spent > 0 ? Math.min(parsed.spent, MAX_SPENT) : 0;
    const packAt = typeof parsed.packAt === 'number' && Number.isInteger(parsed.packAt) && parsed.packAt > 0 && parsed.packAt < MAX_PACK_AT ? parsed.packAt : 0;
    return { owned, pity: { uncommon, rare }, online: { day, drops }, claimed, ...(owes.length === 0 ? {} : { owes }), ...(stats === undefined ? {} : { stats }), ...(deck === undefined ? {} : { deck }), ...(seen.length === 0 ? {} : { seen }), ...(spent === 0 ? {} : { spent }), ...(packAt === 0 ? {} : { packAt }) };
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
 * Resuelve el premio de una partida terminada. Solo las victorias contra la IA dan carta; cualquier resultado contra la IA suma al contador de garantía.
 * Las partidas online (contra otra persona) no dan carta ni mueven la garantía, para que no se puedan fabricar premios con varias cuentas; sí cuentan en las
 * estadísticas y el ranking. Una partida (`key`) ya premiada no vuelve a dar nada ni cambia el estado.
 */
export function claimReward(state: CollectionState, catalog: readonly Card[], request: ClaimRequest, options: ClaimOptions = {}): { readonly state: CollectionState; readonly reward: Reward | null } {
  if (state.claimed.includes(request.key)) return { state, reward: null };
  const today = options.today ?? dayKey();
  const online = state.online.day === today ? state.online : { day: today, drops: 0 };
  const claimed = [...state.claimed, request.key].slice(-DROP_CONFIG.rememberedClaims);
  const counted: CollectionState =
    request.match === undefined ? state : { ...state, stats: recordMatch(state.stats, { ...request.match, at: options.now ?? Date.now(), mode: request.mode, outcome: request.outcome }) };

  if (request.mode === 'online') {
    return { state: { ...counted, online, claimed }, reward: { kind: 'online', outcome: request.outcome } };
  }
  if (request.outcome !== 'win') {
    return { state: { ...counted, pity: advancePity(state.pity, request.outcome, null), online, claimed }, reward: { kind: 'none', outcome: request.outcome } };
  }
  const rolled = rollDrop(catalog, state.owned, state.pity, options.rng);
  if (rolled === null) return { state: { ...counted, online, claimed }, reward: { kind: 'none', outcome: 'win' } };
  const copies = Math.min(MAX_OWNED_COPIES, (state.owned[rolled.card.id] ?? 0) + 1);
  const next: CollectionState = {
    ...counted,
    owned: { ...state.owned, [rolled.card.id]: copies },
    pity: advancePity(state.pity, 'win', rolled.card),
    online,
    claimed,
  };
  return { state: next, reward: { kind: 'card', drop: { card: rolled.card, isNew: copies === 1, copies, guaranteed: rolled.guaranteed, chance: rolled.chance } } };
}
