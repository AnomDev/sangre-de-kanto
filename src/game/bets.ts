import { DROP_CONFIG } from './drops.ts';
import { canFieldDeck } from './deckbuilder.ts';
import { DECK_COMPOSITION, pokedexId } from './pokemonCards.ts';
import type { CollectionState } from './collection.ts';
import { recordBet } from './stats.ts';
import type { Card } from './types.ts';
import { t } from '../i18n/index.ts';

/** Apuestas posibles de una sala: sin apuesta, una carta o cinco. Las elige quien crea la sala. */
export const BET_OPTIONS = [0, 1, 5] as const;
export type Bet = (typeof BET_OPTIONS)[number];

export const isBet = (value: unknown): value is Bet => typeof value === 'number' && (BET_OPTIONS as readonly number[]).includes(value);

export const betLabel = (bet: Bet): string => (bet === 0 ? t('Sin apuesta') : bet === 1 ? t('Apuesta: 1 carta') : t('Apuesta: {bet} cartas', { bet: bet }));

/** Cartas elegidas: número de Pokédex -> copias. */
export type Picks = Readonly<Record<string, number>>;
export type Owned = Readonly<Record<string, number>>;

/** Cuántas cartas suman unas elegidas (ignora lo que no sea un entero positivo). */
export const pickCount = (picks: Picks): number => Object.values(picks).reduce((total, count) => (Number.isInteger(count) && count > 0 ? total + count : total), 0);

/** Tope absoluto de cartas que puede costar una apuesta: la mayor de las opciones. */
const MAX_BET_CARDS: number = Math.max(...BET_OPTIONS);

/**
 * Acota una elección recibida de un igual a lo que de verdad se puede deber: solo cartas que el perdedor puso en juego (`stake`), sin pasarse de las copias
 * puestas y sin pasarse del total de la apuesta. Lo que sobre se descarta.
 */
export function boundPicks(stake: Owned, picks: Picks, bet: Bet): Record<string, number> {
  const result: Record<string, number> = {};
  let left: number = bet;
  for (const [id, count] of Object.entries(picks)) {
    if (left <= 0) break;
    if (!Number.isInteger(count) || count <= 0) continue;
    const take = Math.min(count, stake[id] ?? 0, left);
    if (take <= 0) continue;
    result[id] = take;
    left -= take;
  }
  return result;
}

/**
 * Cuántas cartas puede entregar como máximo quien tiene `owned` sin quedarse sin mazo posible (7 cartas distintas de coste 1, 5 de coste 2 y
 * 3 de coste 3). Las copias repetidas siempre se pueden dar; la última copia de una carta solo si sobran cartas distintas de su coste.
 */
export function maxGiveable(owned: Owned, catalog: readonly Card[], retain = true): number {
  if (!retain) return pickCount(owned);
  if (!canFieldDeck(owned, catalog)) return 0;
  let extraCopies = 0;
  const distinctByCost: Record<number, number> = {};
  for (const card of catalog) {
    const copies = owned[card.id] ?? 0;
    if (copies <= 0) continue;
    extraCopies += copies - 1;
    distinctByCost[card.cost] = (distinctByCost[card.cost] ?? 0) + 1;
  }
  let spareDistinct = 0;
  for (const [cost, distinct] of Object.entries(distinctByCost)) spareDistinct += Math.max(0, distinct - (DECK_COMPOSITION[Number(cost)] ?? 0));
  return extraCopies + spareDistinct;
}

/** Con esta colección se puede entrar en una sala con esa apuesta: hay al menos `bet` cartas que se pueden perder. */
export const canAffordBet = (owned: Owned, catalog: readonly Card[], bet: Bet): boolean => bet === 0 || maxGiveable(owned, catalog) >= bet;

/** Cuántas cartas debe elegir el ganador de la colección del perdedor: la apuesta, o todas las que pueda dar si tiene menos. */
export const requiredPicks = (owned: Owned, catalog: readonly Card[], bet: Bet, retain = true): number => Math.min(bet, maxGiveable(owned, catalog, retain));

function without(owned: Owned, picks: Picks): Record<string, number> {
  const result: Record<string, number> = { ...owned };
  for (const [id, count] of Object.entries(picks)) {
    if (!Number.isInteger(count) || count <= 0) continue;
    const left = (result[id] ?? 0) - count;
    if (left > 0) result[id] = left;
    else delete result[id];
  }
  return result;
}

/** Se puede añadir una copia más de `id` a la elección: el perdedor la tiene, no se pasa de la apuesta y no le deja sin mazo. */
export function canPick(owned: Owned, catalog: readonly Card[], picks: Picks, id: string, bet: Bet, retain = true): boolean {
  if ((owned[id] ?? 0) <= (picks[id] ?? 0)) return false;
  if (pickCount(picks) >= requiredPicks(owned, catalog, bet, retain)) return false;
  return !retain || canFieldDeck(without(owned, { ...picks, [id]: (picks[id] ?? 0) + 1 }), catalog);
}

export type PicksCheck = { readonly ok: true } | { readonly ok: false; readonly message: string };

/**
 * Por qué no se puede añadir una copia más de `card` a la elección (null si se puede). Sigue las mismas reglas que `canPick`, pero con el motivo para enseñárselo
 * al jugador: el rival no tiene más copias, ya se eligieron todas las que tocan, o dar esa carta le dejaría sin cartas distintas de su coste para armar el mazo.
 */
export function whyNotPick(owned: Owned, catalog: readonly Card[], picks: Picks, card: Pick<Card, 'id' | 'cost' | 'name'>, bet: Bet, retain = true): string | null {
  if ((owned[card.id] ?? 0) <= (picks[card.id] ?? 0)) {
    return (picks[card.id] ?? 0) > 0 ? t('Ya has elegido todas las copias que tiene tu rival de esta carta.') : t('Tu rival no tiene esta carta.');
  }
  const need = requiredPicks(owned, catalog, bet, retain);
  if (pickCount(picks) >= need) return t('Ya has elegido las {need} cartas que te tocan. Quita alguna para cambiar la elección.', { need: need });
  if (!retain || canFieldDeck(without(owned, { ...picks, [card.id]: (picks[card.id] ?? 0) + 1 }), catalog)) return null;
  const minimum = DECK_COMPOSITION[card.cost] ?? 0;
  return t('Tu rival se quedaría sin mazo: necesita al menos {minimum} cartas distintas de coste {cost} y, si te llevas {name}, no le llegarían.', { minimum: minimum, cost: card.cost, name: card.name });
}

/**
 * Comprueba la elección del ganador sobre la colección del perdedor: solo cartas que tiene, sin pasarse de las copias, justo el número
 * que toca (`requiredPicks`) y sin dejarle sin cartas para armar un mazo.
 */
export function validatePicks(owned: Owned, catalog: readonly Card[], picks: Picks, bet: Bet, retain = true): PicksCheck {
  const known = new Set(catalog.map((card) => card.id));
  for (const [id, count] of Object.entries(picks)) {
    if (!known.has(id) || !Number.isInteger(count) || count < 1) return { ok: false, message: t('La elección no es válida.') };
    if (count > (owned[id] ?? 0)) return { ok: false, message: t('Has elegido una carta que tu rival no tiene.') };
  }
  const need = requiredPicks(owned, catalog, bet, retain);
  const have = pickCount(picks);
  if (have > need) return { ok: false, message: t('Solo puedes elegir {need} {v2}.', { need: need, v2: need === 1 ? t('carta') : t('cartas') }) };
  if (have < need) return { ok: false, message: t('Te faltan {v1} por elegir.', { v1: need - have }) };
  if (retain && !canFieldDeck(without(owned, picks), catalog)) return { ok: false, message: t('Con esa elección tu rival se quedaría sin cartas para armar un mazo.') };
  return { ok: true };
}

/**
 * Lo que un jugador pone en juego en una sala con apuesta: SOLO cartas del mazo con el que juega (número de Pokédex -> copias), nunca el resto de su
 * colección. Se reparte de forma que, aunque el rival se lleve todo lo publicado, a este jugador le siga quedando un mazo posible: por eso quien cobra
 * valida su elección sobre esta lista sin tener que conocer la colección entera (`retain = false` en `validatePicks`, `canPick` y `requiredPicks`).
 */
export function deckStake(deck: readonly Card[], owned: Owned, catalog: readonly Card[]): Record<string, number> {
  const inDeck: Record<string, number> = {};
  for (const card of deck) {
    const number = pokedexId(card);
    if (number !== null) inDeck[String(number)] = (inDeck[String(number)] ?? 0) + 1;
  }
  const stake: Record<string, number> = {};
  const grant = (id: string): boolean => {
    if ((stake[id] ?? 0) >= (inDeck[id] ?? 0) || (stake[id] ?? 0) >= (owned[id] ?? 0)) return false;
    if (!canFieldDeck(without(owned, { ...stake, [id]: (stake[id] ?? 0) + 1 }), catalog)) return false;
    stake[id] = (stake[id] ?? 0) + 1;
    return true;
  };
  const ids = Object.keys(inDeck);
  for (const id of ids) while ((stake[id] ?? 0) < (owned[id] ?? 0) - 1 && grant(id));
  for (const id of ids) while (grant(id));
  return stake;
}

/** Códigos de sala cuya apuesta se recuerda, y cuánto tiempo (ms) antes de olvidarla si nadie la resuelve. */
export const OWES_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export interface Owe {
  readonly code: string;
  readonly at: number;
}

const withKey = (state: CollectionState, key: string): CollectionState => ({ ...state, claimed: [...state.claimed, key].slice(-DROP_CONFIG.rememberedClaims) });

/** Anota que este jugador puede deber cartas por una sala con apuesta (se resuelve cuando el ganador elija o la sala desaparezca). */
export function registerOwe(state: CollectionState, code: string, now: number): CollectionState {
  const owes = state.owes ?? [];
  if (owes.some((owe) => owe.code === code) || state.claimed.includes(`betlose:${code}`)) return state;
  return { ...state, owes: [...owes, { code, at: now }].slice(-10) };
}

/** Olvida las deudas de las salas indicadas (resueltas, desaparecidas o caducadas). */
export function clearOwes(state: CollectionState, codes: readonly string[]): CollectionState {
  const owes = (state.owes ?? []).filter((owe) => !codes.includes(owe.code));
  if (owes.length === (state.owes ?? []).length) return state;
  const { owes: _old, ...rest } = state;
  return owes.length === 0 ? rest : { ...rest, owes };
}

/** Deudas que ya no hay que esperar: demasiado antiguas. */
export const expiredOwes = (state: CollectionState, now: number): string[] => (state.owes ?? []).filter((owe) => now - owe.at > OWES_MAX_AGE_MS).map((owe) => owe.code);

/** El ganador recibe las cartas elegidas. Una sala solo se cobra una vez. Las cartas desconocidas se ignoran. */
export function applyBetWin(state: CollectionState, catalog: readonly Card[], code: string, picks: Picks): CollectionState {
  const key = `betwin:${code}`;
  if (state.claimed.includes(key)) return state;
  const known = new Set(catalog.map((card) => card.id));
  const owned: Record<string, number> = { ...state.owned };
  let won = 0;
  for (const [id, count] of Object.entries(picks)) {
    if (known.has(id) && Number.isInteger(count) && count > 0) {
      owned[id] = Math.min(99, (owned[id] ?? 0) + count);
      won += count;
    }
  }
  return withKey({ ...state, owned, stats: recordBet(state.stats, true, won) }, key);
}

/**
 * El perdedor entrega las cartas que eligió el ganador. Una sala solo se cobra una vez. Si ya no tiene alguna (la cambió en la tienda) o dándola se
 * quedaría sin mazo posible, esa copia no se entrega: nunca pierde más de lo elegido ni se queda sin poder jugar. Devuelve también lo que entregó.
 */
export function applyBetLoss(state: CollectionState, catalog: readonly Card[], code: string, picks: Picks): { readonly state: CollectionState; readonly given: Picks } {
  const key = `betlose:${code}`;
  if (state.claimed.includes(key)) return { state: clearOwes(state, [code]), given: {} };
  const owned: Record<string, number> = { ...state.owned };
  const given: Record<string, number> = {};
  let handed = 0;
  for (const [id, count] of Object.entries(picks)) {
    for (let copy = 0; copy < (Number.isInteger(count) ? count : 0) && handed < MAX_BET_CARDS; copy++) {
      if ((owned[id] ?? 0) <= 0) break;
      const trial = { ...owned, [id]: owned[id] - 1 };
      if (trial[id] === 0) delete trial[id];
      if (!canFieldDeck(trial, catalog)) break;
      Object.keys(owned).forEach((k) => delete owned[k]);
      Object.assign(owned, trial);
      given[id] = (given[id] ?? 0) + 1;
      handed++;
    }
  }
  const lost = Object.values(given).reduce((sum, count) => sum + count, 0);
  return { state: clearOwes(withKey({ ...state, owned, stats: recordBet(state.stats, false, lost) }, key), [code]), given };
}
