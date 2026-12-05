import { MAX_OWNED_COPIES } from './collection.ts';
import type { CollectionState } from './collection.ts';
import { DROP_CONFIG, dropOdds } from './drops.ts';
import type { OwnedCounts } from './drops.ts';
import type { Card } from './types.ts';
import { localeTag, t } from '../i18n/index.ts';

/*
 * SOBRE DIARIO. Cada `intervalMs` (8 horas, contadas con el reloj del SERVIDOR) se puede abrir un sobre de `size` cartas. Los sobres no se acumulan: lo que se guarda es la hora
 * del último sobre abierto (`packAt`), así que si pasan 24 horas sin abrirlo sigue habiendo un solo sobre esperando, y el siguiente llega 8 horas después de abrirlo.
 * Las cuatro primeras cartas salen igual que las de una victoria (`DROP_CONFIG.costWeights` y `cardMultipliers`). La última es especial: usa `lastCostWeights` (más peso a los costes altos)
 * y `lastRareBoost`, que acerca a 1 el multiplicador de las cartas difíciles (legendarios, singulares, líneas pseudolegendarias) para que salgan algo más.
 */
export const PACK_CONFIG = {
  intervalMs: 8 * 60 * 60 * 1000,
  size: 5,
  /** Probabilidad relativa de cada coste en la ÚLTIMA carta del sobre (las demás usan `DROP_CONFIG.costWeights`: 70/25/5). */
  lastCostWeights: { 1: 60, 2: 32, 3: 8 } as Readonly<Record<number, number>>,
  /** En la ÚLTIMA carta, las cartas con multiplicador < 1 en `DROP_CONFIG.cardMultipliers` se multiplican por esto (con tope 1): Mewtwo pasa de 0,1 a 0,125 y Dragonite de 0,4 a 0,5. */
  lastRareBoost: 1.25,
  /** Zona horaria con la que se enseña la hora a la que estará listo el siguiente sobre. */
  timeZone: 'Europe/Madrid',
};

/** Una carta del sobre, tal como se enseña al abrirlo. */
export interface PackCard {
  readonly card: Card;
  /** No la tenías antes de abrir el sobre (ni salió ya antes en el mismo sobre). */
  readonly isNew: boolean;
  /** Copias que tienes ahora de ella. */
  readonly copies: number;
  /** Es la carta final del sobre. */
  readonly last: boolean;
}

/** Hora del servidor (ms) a la que estará listo el siguiente sobre. 0 si todavía no has abierto ninguno (está listo ya). */
export const packReadyAt = (packAt: number | undefined): number => (packAt === undefined ? 0 : packAt + PACK_CONFIG.intervalMs);

/**
 * Si ya se puede abrir un sobre a la hora `serverNow` del servidor. `unlimited` es solo para la cuenta `admin`: no espera nunca. Es una comodidad de la pantalla; quien lo impone
 * de verdad es la regla de `packAt` en `database.rules.json`, que solo deja saltarse las 8 horas a la cuenta que tiene reservado el nombre `admin`.
 */
export const canOpenPack = (packAt: number | undefined, serverNow: number, unlimited = false): boolean => unlimited || serverNow >= packReadyAt(packAt);

/** Milisegundos que faltan para el siguiente sobre (0 si ya está listo). Nunca más de un intervalo, aunque la hora guardada esté en el futuro. */
export const packRemainingMs = (packAt: number | undefined, serverNow: number): number => Math.max(0, Math.min(PACK_CONFIG.intervalMs, packReadyAt(packAt) - serverNow));

/** «3 h 12 min», «45 min». Redondea hacia arriba para no decir «0 min» cuando todavía falta algo. */
export function formatRemaining(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60000));
  const hours = Math.floor(minutes / 60);
  return hours === 0 ? t('{minutes} min', { minutes: minutes }) : t('{hours} h {minutes} min', { hours: hours, minutes: minutes % 60 });
}

/** Hora (HH:MM) de una marca de tiempo en la hora de España, sea cual sea la zona del dispositivo. */
export function formatClock(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(localeTag(), { hour: '2-digit', minute: '2-digit', timeZone: PACK_CONFIG.timeZone }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toTimeString().slice(0, 5);
  }
}

function rollOne(catalog: readonly Card[], owned: OwnedCounts, weights: Readonly<Record<number, number>>, rareBoost: number, rng: () => number): Card | null {
  const odds = dropOdds(catalog, owned, 1, weights, rareBoost);
  if (odds.length === 0) return null;
  const sum = odds.reduce((total, entry) => total + entry.chance, 0);
  let target = rng() * sum;
  for (const entry of odds) {
    target -= entry.chance;
    if (target < 0) return entry.card;
  }
  return odds[odds.length - 1].card;
}

/**
 * Abre un sobre: tira sus cartas y las suma a la colección, anotando `at` (hora del servidor) como momento de apertura. Las cartas que ya tienes pierden peso
 * a medida que salen (como en un premio normal), así que un sobre rara vez repite. No toca la garantía de los premios de partida. `rng` devuelve valores en [0, 1).
 */
export function rollPack(state: CollectionState, catalog: readonly Card[], at: number, rng: () => number = Math.random): { readonly state: CollectionState; readonly cards: readonly PackCard[] } {
  const owned: Record<string, number> = { ...state.owned };
  const cards: PackCard[] = [];
  for (let slot = 0; slot < PACK_CONFIG.size; slot++) {
    const last = slot === PACK_CONFIG.size - 1;
    const card = rollOne(catalog, owned, last ? PACK_CONFIG.lastCostWeights : DROP_CONFIG.costWeights, last ? PACK_CONFIG.lastRareBoost : 1, rng);
    if (card === null) continue;
    const copies = Math.min(MAX_OWNED_COPIES, (owned[card.id] ?? 0) + 1);
    cards.push({ card, isNew: (owned[card.id] ?? 0) === 0, copies, last });
    owned[card.id] = copies;
  }
  return { state: { ...state, owned, packAt: at }, cards };
}

/** Lo que la nube necesita para abrir un sobre (en el juego es Firebase; en las pruebas, una nube simulada). */
export interface PackBackend {
  /** Guarda la colección con las cartas y anota la hora del servidor, todo a la vez. Rechaza si el servidor no deja (aún no toca). Devuelve la hora que fijó el servidor. */
  write(uid: string, state: CollectionState): Promise<number>;
  /** Avisa de la diferencia (ms) entre el reloj del servidor y el de este dispositivo. Devuelve la función que cancela la escucha. */
  watchOffset(onOffset: (offset: number) => void): () => void;
}

export type PackResult = { readonly ok: true; readonly cards: readonly PackCard[] } | { readonly ok: false; readonly message: string };
