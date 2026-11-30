import { validateCard } from '../game/cards.ts';
import { officialArtworkUrl, patternFor, pokemonToCard, POKEDEX_SIZE, summarizePokemon } from '../game/pokemonCards.ts';
import type { Card } from '../game/types.ts';
import { t } from '../i18n/index.ts';

export const CACHE_KEY = 'corona_indigo_deck_v1';
export const POKEAPI_URL = 'https://pokeapi.co/api/v2/pokemon';
export const BATCH_SIZE = 25;
const CACHE_VERSION = 2;
/** Versiones de caché que se aceptan al leer. La 1 guardaba los patrones de influencia, que ahora se recalculan siempre. */
const READABLE_VERSIONS: readonly number[] = [1, 2];

export interface PokedexProgress {
  readonly done: number;
  readonly total: number;
}

/** Subconjunto de `Storage` que usa el servicio (permite probarlo sin navegador). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LoadPokedexOptions {
  readonly fetchFn?: typeof fetch;
  /** Por defecto `localStorage` si existe; `null` desactiva la caché. */
  readonly storage?: StorageLike | null;
  readonly onProgress?: (progress: PokedexProgress) => void;
  readonly signal?: AbortSignal;
  readonly total?: number;
  readonly batchSize?: number;
  /** Reintentos por petición tras el primer intento (2 por defecto). */
  readonly retries?: number;
  readonly retryDelayMs?: number;
  readonly timeoutMs?: number;
}

export interface PokedexResult {
  readonly cards: Card[];
  readonly fromCache: boolean;
}

export class PokedexError extends Error {
  readonly failedIds: readonly number[];

  constructor(message: string, failedIds: readonly number[]) {
    super(message);
    this.name = 'PokedexError';
    this.failedIds = failedIds;
  }
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Carta reconstruida desde la caché, o null si no es fiable. Su id, poder e imagen deben ser los que se generarían desde la API. El área de
 * influencia nunca se toma de la caché: se recalcula desde el id, el tipo y el coste, así que los cambios en la biblioteca de patrones
 * llegan sin volver a descargar nada y una caché manipulada no puede alterar el juego.
 */
function trustedCard(card: unknown, expectedId: number): Card | null {
  if (typeof card !== 'object' || card === null) return null;
  const candidate = card as Card;
  if (candidate.id !== String(expectedId) || typeof candidate.primaryType !== 'string' || !Number.isInteger(candidate.cost)) return null;
  const rebuilt: Card = { ...candidate, influencePattern: patternFor(candidate.primaryType, candidate.cost, expectedId) };
  const valid = validateCard(rebuilt).length === 0 && rebuilt.power >= 1 && rebuilt.power <= 8 && rebuilt.imageUrl === officialArtworkUrl(expectedId);
  return valid ? rebuilt : null;
}

/** Catálogo guardado en la caché o null si no existe, está incompleto o no es fiable (en ese caso se elimina). */
export function readCachedCatalog(storage: StorageLike | null = defaultStorage(), total: number = POKEDEX_SIZE): Card[] | null {
  if (storage === null) return null;
  let raw: string | null;
  try {
    raw = storage.getItem(CACHE_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    const version = typeof parsed === 'object' && parsed !== null ? (parsed as { version?: unknown }).version : undefined;
    const cards = typeof version === 'number' && READABLE_VERSIONS.includes(version) ? (parsed as { cards?: unknown }).cards : null;
    if (Array.isArray(cards) && cards.length === total) {
      const rebuilt = cards.map((card, index) => trustedCard(card, index + 1));
      if (rebuilt.every((card): card is Card => card !== null)) {
        if (version !== CACHE_VERSION) writeCachedCatalog(storage, rebuilt);
        return rebuilt;
      }
    }
  } catch {
    // Se trata igual que una caché corrupta.
  }
  try {
    storage.removeItem(CACHE_KEY);
  } catch {
    // Sin permisos de escritura: se vuelve a descargar.
  }
  return null;
}

function writeCachedCatalog(storage: StorageLike | null, cards: readonly Card[]): void {
  if (storage === null) return;
  try {
    storage.setItem(CACHE_KEY, JSON.stringify({ version: CACHE_VERSION, savedAt: new Date().toISOString(), cards }));
  } catch {
    // Cuota agotada o almacenamiento bloqueado: la partida sigue, solo no se cachea.
  }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Descarga un Pokémon y devuelve solo su resumen filtrado. Reintenta los fallos transitorios. */
async function fetchSummary(id: number, options: Required<Pick<LoadPokedexOptions, 'retries' | 'retryDelayMs' | 'timeoutMs'>> & { fetchFn: typeof fetch; signal: AbortSignal }) {
  let lastError: unknown;
  for (let attempt = 0; attempt <= options.retries; attempt++) {
    if (options.signal.aborted) throw new DOMException(t('Descarga cancelada'), 'AbortError');
    const controller = new AbortController();
    const forward = (): void => controller.abort();
    options.signal.addEventListener('abort', forward, { once: true });
    const timer = setTimeout(forward, options.timeoutMs);
    try {
      const response = await options.fetchFn(`${POKEAPI_URL}/${id}`, { signal: controller.signal });
      if (!response.ok) {
        const error = new Error(t('PokéAPI respondió {status} para el Pokémon {id}', { status: response.status, id: id }));
        if (response.status === 404) throw Object.assign(error, { permanent: true });
        throw error;
      }
      const summary = summarizePokemon(await response.json());
      if (summary.id !== id) throw Object.assign(new Error(t('PokéAPI devolvió el Pokémon {id} al pedir el {id2}', { id: summary.id, id2: id })), { permanent: true });
      return summary;
    } catch (error) {
      lastError = error;
      if (options.signal.aborted || (error as { permanent?: boolean }).permanent === true) throw error;
      if (attempt < options.retries) await sleep(options.retryDelayMs * (attempt + 1));
    } finally {
      clearTimeout(timer);
      options.signal.removeEventListener('abort', forward);
    }
  }
  throw lastError;
}

/**
 * Carga la Pokédex de la 1.ª generación como cartas. Si hay un catálogo válido en `localStorage` lo devuelve al instante;
 * si no, descarga los Pokémon del 1 al 151 en lotes de 25 peticiones concurrentes (`Promise.all`), conserva de cada
 * respuesta solo id, nombre, estadísticas y tipos, y guarda el catálogo resultante. Un fallo en cualquier Pokémon
 * (tras reintentar) cancela el resto de su lote y lanza `PokedexError` sin guardar nada incompleto.
 */
export async function loadPokedex(options: LoadPokedexOptions = {}): Promise<PokedexResult> {
  const total = options.total ?? POKEDEX_SIZE;
  const batchSize = options.batchSize ?? BATCH_SIZE;
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const cached = readCachedCatalog(storage, total);
  if (cached !== null) {
    options.onProgress?.({ done: total, total });
    return { cards: cached, fromCache: true };
  }

  const external = options.signal ?? new AbortController().signal;
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const cards: Card[] = new Array<Card>(total);
  let done = 0;
  options.onProgress?.({ done, total });

  for (let start = 1; start <= total; start += batchSize) {
    if (external.aborted) throw new DOMException(t('Descarga cancelada'), 'AbortError');
    const ids = Array.from({ length: Math.min(batchSize, total - start + 1) }, (_, index) => start + index);
    const batch = new AbortController();
    const stopBatch = (): void => batch.abort();
    external.addEventListener('abort', stopBatch, { once: true });
    const failed: number[] = [];
    try {
      await Promise.all(
        ids.map(async (id) => {
          try {
            const summary = await fetchSummary(id, { fetchFn, signal: batch.signal, retries: options.retries ?? 2, retryDelayMs: options.retryDelayMs ?? 300, timeoutMs: options.timeoutMs ?? 20000 });
            cards[id - 1] = pokemonToCard(summary);
            done++;
            options.onProgress?.({ done, total });
          } catch (error) {
            failed.push(id);
            batch.abort();
            throw error;
          }
        }),
      );
    } catch (error) {
      if (external.aborted) throw new DOMException(t('Descarga cancelada'), 'AbortError');
      const first = failed[0];
      const reason = error instanceof Error ? error.message : String(error);
      throw new PokedexError(t('No se pudo descargar la Pokédex (Pokémon {v1}): {reason}', { v1: first ?? '?', reason: reason }), failed);
    } finally {
      external.removeEventListener('abort', stopBatch);
    }
  }

  writeCachedCatalog(storage, cards);
  return { cards, fromCache: false };
}
