import { DROP_CONFIG } from './drops.ts';
import { MAX_COPIES, canFieldDeck } from './deckbuilder.ts';
import { EVOLUTIONS } from './evolution.ts';
import { pokedexId } from './pokemonCards.ts';
import { MAX_OWNED_COPIES, MAX_SPENT } from './collection.ts';
import type { CollectionState } from './collection.ts';
import type { Card } from './types.ts';
import { t } from '../i18n/index.ts';

/*
 * EL RASTRO. Se cambian cartas por otras cartas, valoradas en euros (€): lo que das «vale» menos de lo que recibes (se pierde una parte en cada cambio),
 * así que cambiar nunca sale gratis y no se puede ganar valor dando vueltas. Se pueden comprar varias cartas (y varias copias de la misma) en un solo cambio,
 * para aprovechar el valor de una carta cara. Todo lo ajustable está en `TRADE_CONFIG`.
 *
 * Valor de una carta = base por coste + ajuste por poder + ajuste por área de influencia + bonus de habilidad, multiplicado por lo rara que es según la tabla de drops
 * (`DROP_CONFIG.cardMultipliers`: Mewtwo, que casi no sale, vale mucho más que un Pidgey). Comprar una carta cuesta su valor; venderla da
 * `sellRate` de su valor (redondeado hacia abajo, mínimo 1). También se puede pagar con el dinero del monedero (`CollectionState.coins`, que dan las partidas contra la IA):
 * cada euro del monedero vale un euro, sin pérdida, pero el dinero no se puede sacar ni cambiar por cartas que das: solo se gasta.
 */
export const TRADE_CONFIG = {
  /** Valor base según el coste. Sigue la rareza medida de los drops: una carta de coste 3 tarda ~7 veces más en salir que una de coste 1. */
  costBase: { 1: 4, 2: 10, 3: 28 } as Readonly<Record<number, number>>,
  /** Poder «normal» de cada coste: por encima la carta vale más y por debajo, menos. */
  typicalPower: { 1: 3, 2: 5, 3: 6 } as Readonly<Record<number, number>>,
  /** € de valor por cada punto de poder sobre (o bajo) el normal de su coste. */
  powerStep: 1,
  /**
   * Casillas de influencia «normales» de cada coste. Medido con 200 000 partidas simuladas, el área es lo que más pesa en ganar (una casilla más rinde más que
   * un punto de poder) y antes no contaba nada: Kakuna y Metapod (4 casillas por coste 1) valían lo mismo que un Squirtle.
   */
  typicalCells: { 1: 2, 2: 4, 3: 5 } as Readonly<Record<number, number>>,
  /** € de valor por cada casilla de influencia sobre (o bajo) la normal de su coste. Menos de lo medido (~2,5 poderes) para no desordenar la economía de golpe. */
  areaStep: 1.5,
  /** € extra si la carta tiene habilidad. */
  abilityBonus: 2,
  /** Valor mínimo de cualquier carta. */
  minValue: 2,
  /** Cuánto pesa la rareza del drop: valor × (1 / multiplicador)^exponente. Con 1 el precio es proporcional a lo que tardarías en sacarla (Mewtwo, que sale 10 veces menos, cuesta 10 veces más); con 0 la rareza no pesa. */
  rarityExponent: 1,
  /** Tope del factor de rareza, para que una carta rarísima no cueste un número absurdo. */
  maxRarityFactor: 10,
  /**
   * Valor fijado a mano por número de Pokédex (manda sobre la fórmula). Ditto (132) cuesta como una carta de coste 2 normal (la mediana, 10 €): por 2 peones se
   * convierte en cualquier carta de su fila (incluidas las legendarias), con su área y su habilidad, y la fórmula, que solo ve su poder 2, le daba 6 €.
   * Las cuatro cartas más caras de la tienda (Mewtwo, Ho-Oh, Rayquaza y Arceus) valen 400 € y Mew 220 €.
   */
  cardValues: { '132': 10, '150': 400, '250': 400, '384': 400, '493': 400, '151': 220 } as Readonly<Record<string, number>>,
  /** Fracción del valor que recibes al dar una carta: 0,8 = pierdes un 20 % en cada cambio. Siempre < 1. */
  sellRate: 0.8,
} as const;

/** Lo que vale una carta (lo que cuesta comprarla). */
export function tradeValue(card: Card): number {
  const fixed = TRADE_CONFIG.cardValues[card.id];
  if (fixed !== undefined) return Math.max(1, Math.round(fixed));
  const base = TRADE_CONFIG.costBase[card.cost] ?? TRADE_CONFIG.costBase[3];
  const normal = TRADE_CONFIG.typicalPower[card.cost] ?? TRADE_CONFIG.typicalPower[3];
  const cells = TRADE_CONFIG.typicalCells[card.cost] ?? TRADE_CONFIG.typicalCells[3];
  const area = (card.influencePattern.length - cells) * TRADE_CONFIG.areaStep;
  const raw = Math.max(TRADE_CONFIG.minValue, base + (card.power - normal) * TRADE_CONFIG.powerStep + area + (card.ability === undefined ? 0 : TRADE_CONFIG.abilityBonus));
  const multiplier = DROP_CONFIG.cardMultipliers[card.id] ?? 1;
  const rarity = multiplier >= 1 ? 1 : Math.min(TRADE_CONFIG.maxRarityFactor, (1 / Math.max(multiplier, 0.01)) ** TRADE_CONFIG.rarityExponent);
  return Math.max(1, Math.round(raw * rarity));
}

/** Una cantidad de euros para enseñar al jugador: «28 €». */
export const euros = (amount: number): string => `${amount} €`;

/** Lo que cuesta comprar la carta, en euros. */
export const buyPrice = (card: Card): number => tradeValue(card);

/** Lo que se recibe por dar una copia de la carta, en euros. Siempre menos que su valor. */
export const sellValue = (card: Card): number => Math.max(1, Math.floor(tradeValue(card) * TRADE_CONFIG.sellRate));

/** Número de Pokédex -> cuántas copias (de lo que se compra o de lo que se da). */
export type Basket = Readonly<Record<string, number>>;

/**
 * Un cambio: qué compras y qué das a cambio. Se puede comprar más de una carta y más de una copia de cada una (`buy`); `buyId` es la forma antigua de
 * comprar una sola copia de una carta y se sigue admitiendo.
 */
export interface TradeRequest {
  readonly buy?: Basket;
  readonly buyId?: string;
  readonly pay: Basket;
  /** Euros del monedero que se gastan en este cambio (ausente = 0). Suma, junto con las cartas, al precio. */
  readonly coins?: number;
}

/** Lo que se compra, como cesta: `buy` o, si no, la carta suelta de `buyId`. */
export const basketOf = (request: Pick<TradeRequest, 'buy' | 'buyId'>): Basket => request.buy ?? (request.buyId === undefined ? {} : { [request.buyId]: 1 });

export type TradeError = 'UNKNOWN_CARD' | 'EMPTY_BASKET' | 'ENOUGH_COPIES' | 'BAD_PAYMENT' | 'NOT_ENOUGH_COPIES' | 'NOT_ENOUGH_MONEY' | 'PAY_WITH_TARGET' | 'NOT_ENOUGH_VALUE' | 'OVERPAY' | 'BREAKS_DECK';

/** Una línea de la cesta: la carta y cuántas copias. */
export interface BasketLine {
  readonly card: Card;
  readonly count: number;
}

/** Precio total de una cesta (las cartas que no existen no suman). */
export function basketPrice(basket: Basket, catalog: readonly Card[]): number {
  const byId = new Map(catalog.map((card) => [card.id, card]));
  let total = 0;
  for (const [id, count] of Object.entries(basket)) {
    const card = byId.get(id);
    if (card !== undefined && Number.isInteger(count) && count > 0) total += buyPrice(card) * count;
  }
  return total;
}

export type TradeCheck =
  | { readonly ok: true; readonly price: number; readonly offered: number; readonly coins: number; readonly owned: Readonly<Record<string, number>> }
  | { readonly ok: false; readonly error: TradeError; readonly message: string; readonly price: number | null; readonly offered: number };

export type TradeResult =
  | { readonly ok: true; readonly state: CollectionState; readonly bought: Card; readonly items: readonly BasketLine[]; readonly price: number; readonly offered: number; readonly coins: number }
  | { readonly ok: false; readonly error: TradeError; readonly message: string; readonly price: number | null; readonly offered: number };

/** Cuántos euros suman las cartas ofrecidas. Ignora lo que no existe o no es un número válido (la validación lo rechaza aparte). */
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
 * Comprueba un cambio sin hacerlo. Reglas: todas las cartas de la compra existen y no pasan del máximo de copias que admite la colección (`MAX_OWNED_COPIES`; el
 * límite de 2 es solo del mazo, así que se pueden comprar todas las copias que se quiera, y varias cartas y varias copias a la vez); lo ofrecido son copias que
 * tienes (no cartas que estás comprando); suma al menos el precio total; no sobra ninguna carta (si quitando una ya llegas, no se regala: añade más cartas
 * a la compra para aprovecharla); y después del cambio tienes cartas distintas de sobra para armar un mazo.
 * El dinero (`request.coins`, hasta lo que haya en el monedero: `wallet`) suma al precio igual que las cartas, sin pérdida; tampoco puede sobrar: ni un euro de más de lo que falta.
 */
export function validateTrade(owned: Readonly<Record<string, number>>, catalog: readonly Card[], request: TradeRequest, wallet = 0): TradeCheck {
  const byId = new Map(catalog.map((card) => [card.id, card]));
  const basket = basketOf(request);
  const lines: BasketLine[] = [];
  for (const [id, count] of Object.entries(basket)) {
    if (count === 0) continue;
    const card = byId.get(id);
    if (card === undefined) return { ok: false, error: 'UNKNOWN_CARD', message: t('Esa carta no existe.'), price: null, offered: 0 };
    if (!Number.isInteger(count) || count < 0) return { ok: false, error: 'BAD_PAYMENT', message: t('La compra no es válida.'), price: null, offered: 0 };
    lines.push({ card, count });
  }
  if (lines.length === 0) return { ok: false, error: 'EMPTY_BASKET', message: t('Elige al menos una carta para comprar.'), price: null, offered: 0 };
  const price = lines.reduce((total, line) => total + buyPrice(line.card) * line.count, 0);
  const label = lines.length === 1 && lines[0].count === 1 ? lines[0].card.name : t('tu compra');
  const fail = (error: TradeError, message: string, offered: number): TradeCheck => ({ ok: false, error, message, price, offered });

  for (const { card, count } of lines) {
    const have = owned[card.id] ?? 0;
    if (have >= MAX_OWNED_COPIES) return fail('ENOUGH_COPIES', t('Ya tienes el máximo de copias de {name} ({MAX_OWNED_COPIES}).', { name: card.name, MAX_OWNED_COPIES: MAX_OWNED_COPIES }), 0);
    if (have + count > MAX_OWNED_COPIES) return fail('ENOUGH_COPIES', t('Solo te caben {v1} copias más de {name} (máximo {MAX_OWNED_COPIES}).', { v1: MAX_OWNED_COPIES - have, name: card.name, MAX_OWNED_COPIES: MAX_OWNED_COPIES }), 0);
  }

  const pay: [Card, number][] = [];
  for (const [id, count] of Object.entries(request.pay)) {
    if (count === 0) continue;
    const card = byId.get(id);
    if (card === undefined || !Number.isInteger(count) || count < 0) return fail('BAD_PAYMENT', t('La oferta no es válida.'), 0);
    if ((basket[id] ?? 0) > 0) return fail('PAY_WITH_TARGET', t('No puedes pagar {name} con {name}.', { name: card.name }), 0);
    if (count > (owned[id] ?? 0)) return fail('NOT_ENOUGH_COPIES', t('No tienes {count} copias de {name}.', { count: count, name: card.name }), 0);
    pay.push([card, count]);
  }
  const offered = pay.reduce((total, [card, count]) => total + sellValue(card) * count, 0);
  const coins = request.coins ?? 0;
  if (!Number.isInteger(coins) || coins < 0) return fail('BAD_PAYMENT', t('La oferta no es válida.'), offered);
  if (coins > wallet) return fail('NOT_ENOUGH_MONEY', t('No tienes tanto dinero: te quedan {v1}.', { v1: euros(wallet) }), offered);
  const total = offered + coins;
  if (total < price) return fail('NOT_ENOUGH_VALUE', pay.length === 0 && coins === 0 ? t('Ofrece cartas a cambio: {label} cuesta {v2}.', { label: label, v2: euros(price) }) : t('Te faltan {v1}: ofreces {v2} y {label} cuesta {v4}.', { v1: euros(price - total), v2: euros(total), label: label, v4: euros(price) }), offered);
  if (coins > 0 && total - 1 >= price) return fail('OVERPAY', t('Te sobra dinero: con {v1} menos ya llegas al precio.', { v1: euros(total - price) }), offered);
  for (const [card] of pay) {
    if (total - sellValue(card) >= price) return fail('OVERPAY', t('Te sobra {name}: sin esa carta ya llegas al precio. Quítala del cambio o añade más cartas a la compra.', { name: card.name }), offered);
  }

  const next: Record<string, number> = { ...owned };
  for (const [card, count] of pay) {
    const left = (next[card.id] ?? 0) - count;
    if (left > 0) next[card.id] = left;
    else delete next[card.id];
  }
  for (const { card, count } of lines) next[card.id] = (owned[card.id] ?? 0) + count;
  if (!canFieldDeck(next, catalog)) return fail('BREAKS_DECK', t('Con ese cambio te quedarías sin cartas distintas para armar un mazo (7 de coste 1, 5 de coste 2 y 3 de coste 3).'), offered);
  return { ok: true, price, offered, coins, owned: next };
}

/** Hace el cambio: devuelve la colección con las cartas ofrecidas quitadas, las compradas añadidas y el dinero gastado descontado del monedero, o por qué no se puede. No toca el estado original. */
export function tradeCards(state: CollectionState, catalog: readonly Card[], request: TradeRequest): TradeResult {
  const check = validateTrade(state.owned, catalog, request, state.coins ?? 0);
  if (!check.ok) return check;
  const byId = new Map(catalog.map((card) => [card.id, card]));
  const items: BasketLine[] = Object.entries(basketOf(request))
    .filter(([, count]) => count > 0)
    .map(([id, count]) => ({ card: byId.get(id) as Card, count }));
  const { coins: _before, ...rest } = state;
  const left = (state.coins ?? 0) - check.coins;
  return { ok: true, state: { ...rest, owned: check.owned, spent: Math.min(MAX_SPENT, (state.spent ?? 0) + check.price), ...(left > 0 ? { coins: left } : {}) }, bought: items[0].card, items, price: check.price, offered: check.offered, coins: check.coins };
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

function sellableUnits(owned: Readonly<Record<string, number>>, catalog: readonly Card[], buying: Basket, reserved: Readonly<Record<string, number>>): Unit[] {
  const units: Unit[] = [];
  for (const card of catalog) {
    const have = owned[card.id] ?? 0;
    if ((buying[card.id] ?? 0) > 0 || have === 0) continue;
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
function greedyPayment(owned: Readonly<Record<string, number>>, catalog: readonly Card[], buying: Basket, price: number, units: readonly Unit[]): Record<string, number> | null {
  const sorted = [...units].sort((a, b) => a.klass - b.klass || b.sell - a.sell || a.card.id.localeCompare(b.card.id, 'en', { numeric: true }) || a.index - b.index);
  const pay: Record<string, number> = {};
  const next: Record<string, number> = { ...owned };
  for (const [id, count] of Object.entries(buying)) next[id] = (owned[id] ?? 0) + count;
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
 * Propone qué dar por una compra (`buy`: una carta suelta por su número de Pokédex, o una cesta con varias cartas y copias): la combinación que se pasa lo menos posible
 * del precio total (así no regalas valor) y, a igualdad, la que menos duele: primero las copias
 * sobrantes (las que pasan de las 2 que caben en un mazo), después el resto, luego romper una pareja que evoluciona y, por último, las que usa tu mazo guardado
 * (`reserved`: número de Pokédex -> copias en el mazo). Respeta poder armar un mazo. Devuelve null si con todo lo que tienes no llega.
 */
export function suggestPayment(owned: Readonly<Record<string, number>>, catalog: readonly Card[], buy: string | Basket, reserved: Readonly<Record<string, number>> = {}, coins = 0): Record<string, number> | null {
  const basket: Basket = typeof buy === 'string' ? { [buy]: 1 } : buy;
  const known = new Set(catalog.map((card) => card.id));
  let bought = 0;
  for (const [id, count] of Object.entries(basket)) {
    if (count === 0) continue;
    if (!known.has(id) || !Number.isInteger(count) || count < 0 || (owned[id] ?? 0) + count > MAX_OWNED_COPIES) return null;
    bought += count;
  }
  if (bought === 0) return null;
  const price = Math.max(0, basketPrice(basket, catalog) - Math.max(0, Math.floor(coins)));
  if (price === 0) return {};
  const units = sellableUnits(owned, catalog, basket, reserved);
  /** Cuánto se tolera pasarse del precio para no tocar lo que más duele (ver `TOLERANCE_RATIO`). */
  const tolerance = Math.max(2, Math.ceil(price * TOLERANCE_RATIO));
  for (let maxClass = 0; maxClass <= 3; maxClass++) {
    const chosen = cheapestPayment(units.filter((unit) => unit.klass <= maxClass), price);
    if (chosen === null) continue;
    if (maxClass < 3 && chosen.reduce((sum, unit) => sum + unit.sell, 0) - price > tolerance) continue;
    const pay: Record<string, number> = {};
    for (const unit of chosen) pay[unit.card.id] = (pay[unit.card.id] ?? 0) + 1;
    const after: Record<string, number> = { ...owned };
    for (const [id, count] of Object.entries(basket)) if (count > 0) after[id] = (owned[id] ?? 0) + count;
    for (const [id, count] of Object.entries(pay)) {
      after[id] -= count;
      if (after[id] <= 0) delete after[id];
    }
    if (canFieldDeck(after, catalog)) return prune(pay, chosen.reduce((sum, unit) => sum + unit.sell, 0), price, catalog);
  }
  return greedyPayment(owned, catalog, basket, price, units);
}
