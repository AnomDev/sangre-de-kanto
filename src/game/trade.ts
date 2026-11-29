import { DROP_CONFIG } from './drops.ts';
import { MAX_COPIES, canFieldDeck } from './deckbuilder.ts';
import { EVOLUTIONS } from './evolution.ts';
import { pokedexId } from './pokemonCards.ts';
import { MAX_OWNED_COPIES } from './collection.ts';
import type { CollectionState } from './collection.ts';
import type { Card } from './types.ts';

/*
 * TIENDA DE TRUEQUE. Se cambian cartas por otra carta, sin dinero: lo que das «vale» menos de lo que recibes (se pierde una parte en cada cambio),
 * así que cambiar nunca sale gratis y no se puede ganar valor dando vueltas. Todo lo ajustable está en `TRADE_CONFIG`.
 *
 * Valor de una carta = base por coste + ajuste por poder + bonus de habilidad, multiplicado por lo rara que es según la tabla de drops
 * (`DROP_CONFIG.cardMultipliers`: Mewtwo, que casi no sale, vale mucho más que un Pidgey). Comprar una carta cuesta su valor; venderla da
 * `sellRate` de su valor (redondeado hacia abajo, mínimo 1).
 */
export const TRADE_CONFIG = {
  /** Valor base según el coste. Sigue la rareza medida de los drops: una carta de coste 3 tarda ~7 veces más en salir que una de coste 1. */
  costBase: { 1: 4, 2: 10, 3: 28 } as Readonly<Record<number, number>>,
  /** Poder «normal» de cada coste: por encima la carta vale más y por debajo, menos. */
  typicalPower: { 1: 3, 2: 5, 3: 6 } as Readonly<Record<number, number>>,
  /** Puntos de valor por cada punto de poder sobre (o bajo) el normal de su coste. */
  powerStep: 1,
  /** Puntos extra si la carta tiene habilidad. */
  abilityBonus: 2,
  /** Valor mínimo de cualquier carta. */
  minValue: 2,
  /** Cuánto pesa la rareza del drop: valor × (1 / multiplicador)^exponente. Con 1 el precio es proporcional a lo que tardarías en sacarla (Mewtwo, que sale 10 veces menos, cuesta 10 veces más); con 0 la rareza no pesa. */
  rarityExponent: 1,
  /** Tope del factor de rareza, para que una carta rarísima no cueste un número absurdo. */
  maxRarityFactor: 10,
  /** Valor fijado a mano por número de Pokédex (manda sobre la fórmula). Vacío por defecto. */
  cardValues: {} as Readonly<Record<string, number>>,
  /** Fracción del valor que recibes al dar una carta: 0,8 = pierdes un 20 % en cada cambio. Siempre < 1. */
  sellRate: 0.8,
} as const;

/** Lo que vale una carta (lo que cuesta comprarla). */
export function tradeValue(card: Card): number {
  const fixed = TRADE_CONFIG.cardValues[card.id];
  if (fixed !== undefined) return Math.max(1, Math.round(fixed));
  const base = TRADE_CONFIG.costBase[card.cost] ?? TRADE_CONFIG.costBase[3];
  const normal = TRADE_CONFIG.typicalPower[card.cost] ?? TRADE_CONFIG.typicalPower[3];
  const raw = Math.max(TRADE_CONFIG.minValue, base + (card.power - normal) * TRADE_CONFIG.powerStep + (card.ability === undefined ? 0 : TRADE_CONFIG.abilityBonus));
  const multiplier = DROP_CONFIG.cardMultipliers[card.id] ?? 1;
  const rarity = multiplier >= 1 ? 1 : Math.min(TRADE_CONFIG.maxRarityFactor, (1 / Math.max(multiplier, 0.01)) ** TRADE_CONFIG.rarityExponent);
  return Math.max(1, Math.round(raw * rarity));
}

/** Lo que cuesta comprar la carta, en puntos. */
export const buyPrice = (card: Card): number => tradeValue(card);

/** Lo que se recibe por dar una copia de la carta, en puntos. Siempre menos que su valor. */
export const sellValue = (card: Card): number => Math.max(1, Math.floor(tradeValue(card) * TRADE_CONFIG.sellRate));

/** Una oferta: la carta que quieres y qué das a cambio (número de Pokédex -> cuántas copias). */
export interface TradeRequest {
  readonly buyId: string;
  readonly pay: Readonly<Record<string, number>>;
}

export type TradeError = 'UNKNOWN_CARD' | 'ENOUGH_COPIES' | 'BAD_PAYMENT' | 'NOT_ENOUGH_COPIES' | 'PAY_WITH_TARGET' | 'NOT_ENOUGH_VALUE' | 'OVERPAY' | 'BREAKS_DECK';

export type TradeCheck =
  | { readonly ok: true; readonly price: number; readonly offered: number; readonly owned: Readonly<Record<string, number>> }
  | { readonly ok: false; readonly error: TradeError; readonly message: string; readonly price: number | null; readonly offered: number };

export type TradeResult =
  | { readonly ok: true; readonly state: CollectionState; readonly bought: Card; readonly price: number; readonly offered: number }
  | { readonly ok: false; readonly error: TradeError; readonly message: string; readonly price: number | null; readonly offered: number };

/** Cuántos puntos suman las cartas ofrecidas. Ignora lo que no existe o no es un número válido (la validación lo rechaza aparte). */
export function offeredValue(pay: Readonly<Record<string, number>>, catalog: readonly Card[]): number {
  const byId = new Map(catalog.map((card) => [card.id, card]));
  let total = 0;
  for (const [id, count] of Object.entries(pay)) {
    const card = byId.get(id);
    if (card !== undefined && Number.isInteger(count) && count > 0) total += sellValue(card) * count;
  }
  return total;
}

/**
 * Comprueba un cambio sin hacerlo. Reglas: la carta existe y no tienes ya el máximo de copias que admite la colección (`MAX_OWNED_COPIES`; el límite de 2 es
 * solo del mazo, así que se pueden comprar todas las copias que se quiera); lo ofrecido son copias
 * que tienes (no la propia carta que compras); suma al menos el precio; no sobra ninguna carta (si quitando una ya llegas, no se regala);
 * y después del cambio tienes cartas distintas de sobra para armar un mazo.
 */
export function validateTrade(owned: Readonly<Record<string, number>>, catalog: readonly Card[], request: TradeRequest): TradeCheck {
  const byId = new Map(catalog.map((card) => [card.id, card]));
  const target = byId.get(request.buyId);
  if (target === undefined) return { ok: false, error: 'UNKNOWN_CARD', message: 'Esa carta no existe.', price: null, offered: 0 };
  const price = buyPrice(target);
  const fail = (error: TradeError, message: string, offered: number): TradeCheck => ({ ok: false, error, message, price, offered });

  const have = owned[target.id] ?? 0;
  if (have >= MAX_OWNED_COPIES) return fail('ENOUGH_COPIES', `Ya tienes el máximo de copias de ${target.name} (${MAX_OWNED_COPIES}).`, 0);

  const pay: [Card, number][] = [];
  for (const [id, count] of Object.entries(request.pay)) {
    if (count === 0) continue;
    const card = byId.get(id);
    if (card === undefined || !Number.isInteger(count) || count < 0) return fail('BAD_PAYMENT', 'La oferta no es válida.', 0);
    if (id === target.id) return fail('PAY_WITH_TARGET', `No puedes pagar ${target.name} con ${target.name}.`, 0);
    if (count > (owned[id] ?? 0)) return fail('NOT_ENOUGH_COPIES', `No tienes ${count} copias de ${card.name}.`, 0);
    pay.push([card, count]);
  }
  const offered = pay.reduce((total, [card, count]) => total + sellValue(card) * count, 0);
  if (offered < price) return fail('NOT_ENOUGH_VALUE', pay.length === 0 ? `Ofrece cartas a cambio: ${target.name} cuesta ${price} puntos.` : `Te faltan ${price - offered} puntos: ofreces ${offered} y ${target.name} cuesta ${price}.`, offered);
  for (const [card] of pay) {
    if (offered - sellValue(card) >= price) return fail('OVERPAY', `Te sobra ${card.name}: sin esa carta ya llegas al precio. Quítala del cambio.`, offered);
  }

  const next: Record<string, number> = { ...owned };
  for (const [card, count] of pay) {
    const left = (next[card.id] ?? 0) - count;
    if (left > 0) next[card.id] = left;
    else delete next[card.id];
  }
  next[target.id] = have + 1;
  if (!canFieldDeck(next, catalog)) return fail('BREAKS_DECK', 'Con ese cambio te quedarías sin cartas distintas para armar un mazo (7 de coste 1, 5 de coste 2 y 3 de coste 3).', offered);
  return { ok: true, price, offered, owned: next };
}

/** Hace el cambio: devuelve la colección con las cartas ofrecidas quitadas y la comprada añadida, o por qué no se puede. No toca el estado original. */
export function tradeCards(state: CollectionState, catalog: readonly Card[], request: TradeRequest): TradeResult {
  const check = validateTrade(state.owned, catalog, request);
  if (!check.ok) return check;
  const bought = catalog.find((card) => card.id === request.buyId) as Card;
  return { ok: true, state: { ...state, owned: check.owned }, bought, price: check.price, offered: check.offered };
}

/**
 * Cuánto duele dar una copia (menor = mejor): 0 = sobrante (te quedan al menos `MAX_COPIES`, las que caben en un mazo), 1 = normal, 2 = rompe una pareja que ya podría
 * evolucionar (te queda 1 de un Pokémon que evoluciona), 3 = la usa tu mazo guardado.
 */
export function sellClass(card: Pick<Card, 'id'>, have: number, sold: number, reserved: number): 0 | 1 | 2 | 3 {
  const left = have - sold - 1;
  if (left < reserved) return 3;
  if (left >= MAX_COPIES) return 0;
  const id = pokedexId(card);
  return left === 1 && id !== null && EVOLUTIONS[id] !== undefined ? 2 : 1;
}

interface Unit {
  readonly card: Card;
  readonly klass: number;
  readonly sell: number;
  readonly index: number;
}

/**
 * Proporción del precio que se tolera pasarse al proponer un pago "sin dolor" (sobrantes, cartas sueltas o fuera de tu mazo). Si la única opción sin dolor
 * se pasa más que eso (por ejemplo, la única carta libre es de coste 3 y lo que se compra cuesta 10), se prefiere un pago ajustado aunque toque una pareja o tu mazo:
 * la tienda lo avisa y el mazo se rehace en un momento, pero el valor regalado no se recupera.
 */
const TOLERANCE_RATIO = 0.5;

/** Cuánto "duele" dar una copia según su clase (ver `sellClass`): sobrante, normal, rompe una pareja que evoluciona, está en tu mazo. */
const PAIN = [0, 1, 4, 20] as const;

function sellableUnits(owned: Readonly<Record<string, number>>, catalog: readonly Card[], buyId: string, reserved: Readonly<Record<string, number>>): Unit[] {
  const units: Unit[] = [];
  for (const card of catalog) {
    const have = owned[card.id] ?? 0;
    if (card.id === buyId || have === 0) continue;
    for (let sold = 0; sold < have; sold++) units.push({ card, klass: sellClass(card, have, sold, reserved[card.id] ?? 0), sell: sellValue(card), index: sold });
  }
  return units;
}

/**
 * La combinación de copias que suma al menos `price` pasándose lo MENOS posible y, entre las que se pasan igual, la que menos duele. Es una mochila 0/1 exacta:
 * una solución mínima nunca se pasa de `price + (mayor valor de una copia) - 1`, así que basta con mirar esas sumas. Null si ni dando todo se llega.
 */
function cheapestPayment(units: readonly Unit[], price: number): Unit[] | null {
  const total = units.reduce((sum, unit) => sum + unit.sell, 0);
  if (total < price) return null;
  const cap = Math.min(total, price + Math.max(...units.map((unit) => unit.sell)) - 1);
  const cost = new Array<number>(cap + 1).fill(Infinity);
  cost[0] = 0;
  const took = units.map(() => new Uint8Array(cap + 1));
  units.forEach((unit, index) => {
    const pain = PAIN[unit.klass] ?? PAIN[3];
    for (let sum = cap; sum >= unit.sell; sum--) {
      const candidate = cost[sum - unit.sell] + pain;
      if (candidate < cost[sum]) {
        cost[sum] = candidate;
        took[index][sum] = 1;
      }
    }
  });
  let target = price;
  while (target <= cap && cost[target] === Infinity) target++;
  if (target > cap) return null;
  const chosen: Unit[] = [];
  for (let index = units.length - 1; index >= 0; index--) {
    if (took[index][target] === 1) {
      chosen.push(units[index]);
      target -= units[index].sell;
    }
  }
  return chosen;
}

/** Quita las copias que sobran (si sin una ya se llega al precio), empezando por las que menos valen. */
function prune(pay: Record<string, number>, offered: number, price: number, catalog: readonly Card[]): Record<string, number> {
  const byId = new Map(catalog.map((card) => [card.id, card]));
  for (;;) {
    let removable: string | null = null;
    for (const id of Object.keys(pay)) {
      const sell = sellValue(byId.get(id) as Card);
      if (offered - sell >= price && (removable === null || sell < sellValue(byId.get(removable) as Card))) removable = id;
    }
    if (removable === null) return pay;
    offered -= sellValue(byId.get(removable) as Card);
    if (pay[removable] === 1) delete pay[removable];
    else pay[removable] -= 1;
  }
}

/** Respaldo: el pago de siempre (primero lo que menos duele y, dentro de eso, lo más caro), comprobando en cada paso que queda un mazo posible. */
function greedyPayment(owned: Readonly<Record<string, number>>, catalog: readonly Card[], buyId: string, price: number, units: readonly Unit[]): Record<string, number> | null {
  const sorted = [...units].sort((a, b) => a.klass - b.klass || b.sell - a.sell || a.card.id.localeCompare(b.card.id, 'en', { numeric: true }) || a.index - b.index);
  const pay: Record<string, number> = {};
  const next: Record<string, number> = { ...owned, [buyId]: (owned[buyId] ?? 0) + 1 };
  let offered = 0;
  for (const unit of sorted) {
    if (offered >= price) break;
    const left = (next[unit.card.id] ?? 0) - 1;
    const trial = { ...next };
    if (left > 0) trial[unit.card.id] = left;
    else delete trial[unit.card.id];
    if (!canFieldDeck(trial, catalog)) continue;
    for (const key of Object.keys(next)) delete next[key];
    Object.assign(next, trial);
    pay[unit.card.id] = (pay[unit.card.id] ?? 0) + 1;
    offered += unit.sell;
  }
  return offered < price ? null : prune(pay, offered, price, catalog);
}

/**
 * Propone qué dar por `buyId`: la combinación que se pasa lo menos posible del precio (así no regalas valor) y, a igualdad, la que menos duele: primero las copias
 * sobrantes (las que pasan de las 2 que caben en un mazo), después el resto, luego romper una pareja que evoluciona y, por último, las que usa tu mazo guardado
 * (`reserved`: número de Pokédex -> copias en el mazo). Respeta poder armar un mazo. Devuelve null si con todo lo que tienes no llega.
 */
export function suggestPayment(owned: Readonly<Record<string, number>>, catalog: readonly Card[], buyId: string, reserved: Readonly<Record<string, number>> = {}): Record<string, number> | null {
  const target = catalog.find((card) => card.id === buyId);
  if (target === undefined || (owned[buyId] ?? 0) >= MAX_OWNED_COPIES) return null;
  const price = buyPrice(target);
  const units = sellableUnits(owned, catalog, buyId, reserved);
  /** Cuánto se tolera pasarse del precio para no tocar lo que más duele (ver `TOLERANCE_RATIO`). */
  const tolerance = Math.max(2, Math.ceil(price * TOLERANCE_RATIO));
  for (let maxClass = 0; maxClass <= 3; maxClass++) {
    const chosen = cheapestPayment(units.filter((unit) => unit.klass <= maxClass), price);
    if (chosen === null) continue;
    if (maxClass < 3 && chosen.reduce((sum, unit) => sum + unit.sell, 0) - price > tolerance) continue;
    const pay: Record<string, number> = {};
    for (const unit of chosen) pay[unit.card.id] = (pay[unit.card.id] ?? 0) + 1;
    const after: Record<string, number> = { ...owned, [buyId]: (owned[buyId] ?? 0) + 1 };
    for (const [id, count] of Object.entries(pay)) {
      after[id] -= count;
      if (after[id] <= 0) delete after[id];
    }
    if (canFieldDeck(after, catalog)) return prune(pay, chosen.reduce((sum, unit) => sum + unit.sell, 0), price, catalog);
  }
  return greedyPayment(owned, catalog, buyId, price, units);
}
