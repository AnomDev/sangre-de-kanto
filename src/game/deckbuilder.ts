import { hasEvolution } from './evolution.ts';
import { DECK_COMPOSITION, DECK_SIZE, pokedexId } from './pokemonCards.ts';
import type { Ability, Card } from './types.ts';
import { t } from '../i18n/index.ts';

/** Máximo de cartas iguales (el mismo Pokémon) que puede llevar un mazo. */
export const MAX_COPIES = 2;

/** Cartas únicas: un mazo solo puede llevar una copia, aunque tengas más. Mewtwo (150): es la más fuerte del juego y su handicap no compensa si se repite. */
export const UNIQUE_CARDS: ReadonlySet<string> = new Set(['150']);

export const DECK_STORAGE_KEY = 'sangre_de_kanto_mazo_v1';
const STORAGE_VERSION = 1;

/** Subconjunto de `Storage` que usa el constructor de mazos (permite probarlo sin navegador). */
export interface DeckStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Un mazo en construcción es la lista de números de Pokédex (como texto) de sus cartas, con repeticiones: ['25', '25', '4'] lleva dos
 * Pikachu y un Charmander. El orden no importa.
 */
export type DeckSelection = readonly string[];

export type AddBlock = 'MAX_COPIES' | 'COST_FULL' | 'DECK_FULL' | 'UNKNOWN_CARD' | 'NOT_OWNED';
export type AddCheck = { readonly ok: true } | { readonly ok: false; readonly reason: AddBlock; readonly message: string };

/** Copias que tienes de cada carta (número de Pokédex -> copias). Sin este dato, se puede llevar cualquier carta. */
export type OwnedLimits = Readonly<Record<string, number>>;

/** Copias de `id` que puede llevar el mazo: `MAX_COPIES` (1 si es una carta única) o, si se conoce la colección, las que se tienen si son menos. */
export const copyLimit = (id: string, owned?: OwnedLimits): number => {
  const cap = UNIQUE_CARDS.has(id) ? 1 : MAX_COPIES;
  return owned === undefined ? cap : Math.min(cap, owned[id] ?? 0);
};

export const copiesOf = (selection: DeckSelection, id: string): number => selection.reduce((total, item) => (item === id ? total + 1 : total), 0);

/**
 * Con estas cartas se puede jugar: hay cartas DISTINTAS de sobra para el mazo aleatorio (7 de coste 1, 5 de coste 2 y 3 de coste 3).
 * Es lo que hay que garantizar siempre (al cargar la colección y al cambiar cartas): si no, el mazo aleatorio no se puede armar.
 */
export function canFieldDeck(owned: OwnedLimits, collection: readonly Card[]): boolean {
  return Object.entries(DECK_COMPOSITION).every(([cost, amount]) => collection.filter((card) => card.cost === Number(cost) && (owned[card.id] ?? 0) > 0).length >= amount);
}

/** Cuántas cartas de cada coste lleva el mazo. */
export function curveOf(selection: DeckSelection, collection: readonly Card[]): Record<number, number> {
  const costs = new Map(collection.map((card) => [card.id, card.cost]));
  const curve: Record<number, number> = {};
  for (const cost of Object.keys(DECK_COMPOSITION)) curve[Number(cost)] = 0;
  for (const id of selection) {
    const cost = costs.get(id);
    if (cost !== undefined) curve[cost] = (curve[cost] ?? 0) + 1;
  }
  return curve;
}

/** Si se puede añadir una copia más de `card` al mazo, y si no, por qué. */
export function canAdd(selection: DeckSelection, card: Card, collection: readonly Card[], owned?: OwnedLimits): AddCheck {
  if (!collection.some((item) => item.id === card.id)) return { ok: false, reason: 'UNKNOWN_CARD', message: t('«{name}» no está en la colección.', { name: card.name }) };
  if (owned !== undefined && (owned[card.id] ?? 0) === 0) return { ok: false, reason: 'NOT_OWNED', message: t('Aún no tienes «{name}»: consigue cartas ganando partidas.', { name: card.name }) };
  const limit = copyLimit(card.id, owned);
  if (copiesOf(selection, card.id) >= limit) {
    if (UNIQUE_CARDS.has(card.id) && (owned?.[card.id] ?? 1) >= 1) return { ok: false, reason: 'MAX_COPIES', message: t('{name} es una carta única: solo puedes llevar una copia en el mazo.', { name: card.name }) };
    return { ok: false, reason: 'MAX_COPIES', message: limit < MAX_COPIES ? t('Solo tienes {limit} {v2} de {name}.', { limit: limit, v2: limit === 1 ? t('copia') : t('copias'), name: card.name }) : t('Solo puedes llevar {MAX_COPIES} copias de {name}.', { MAX_COPIES: MAX_COPIES, name: card.name }) };
  }
  const costLimit = DECK_COMPOSITION[card.cost] ?? 0;
  if ((curveOf(selection, collection)[card.cost] ?? 0) >= costLimit) return { ok: false, reason: 'COST_FULL', message: t('Ya tienes las {costLimit} cartas de coste {cost}.', { costLimit: costLimit, cost: card.cost }) };
  if (selection.length >= DECK_SIZE) return { ok: false, reason: 'DECK_FULL', message: t('El mazo ya tiene {DECK_SIZE} cartas.', { DECK_SIZE: DECK_SIZE }) };
  return { ok: true };
}

/** Mazo con una copia más de `card`; si no se puede añadir, devuelve el mismo mazo sin cambios. */
export function addCard(selection: DeckSelection, card: Card, collection: readonly Card[], owned?: OwnedLimits): DeckSelection {
  return canAdd(selection, card, collection, owned).ok ? [...selection, card.id] : selection;
}

/** Mazo sin una copia de `id` (si no lleva ninguna, el mismo mazo). */
export function removeCard(selection: DeckSelection, id: string): DeckSelection {
  const index = selection.lastIndexOf(id);
  return index < 0 ? selection : [...selection.slice(0, index), ...selection.slice(index + 1)];
}

/** Problemas de un mazo para poder jugarlo (vacía si es válido): cartas desconocidas o que no tienes, más copias de las permitidas y la curva 7/5/3. */
export function validateDeck(selection: DeckSelection, collection: readonly Card[], owned?: OwnedLimits): string[] {
  const problems: string[] = [];
  const known = new Set(collection.map((card) => card.id));
  const names = new Map(collection.map((card) => [card.id, card.name]));
  const unknown = selection.filter((id) => !known.has(id));
  if (unknown.length > 0) problems.push(t('Cartas que no están en la colección: {v1}.', { v1: [...new Set(unknown)].join(', ') }));
  for (const id of new Set(selection)) {
    if (!known.has(id)) continue;
    const limit = copyLimit(id, owned);
    if (owned !== undefined && (owned[id] ?? 0) === 0) problems.push(t('Aún no tienes {v1}.', { v1: names.get(id) ?? id }));
    else if (copiesOf(selection, id) > limit) problems.push(UNIQUE_CARDS.has(id) && (owned?.[id] ?? 1) >= 1 ? t('{v1} es una carta única: solo puedes llevar una copia.', { v1: names.get(id) ?? id }) : limit < MAX_COPIES ? t('{v1} lleva más copias de las que tienes ({limit}).', { v1: names.get(id) ?? id, limit: limit }) : t('{v1} lleva más de {MAX_COPIES} copias.', { v1: names.get(id) ?? id, MAX_COPIES: MAX_COPIES }));
  }
  const curve = curveOf(selection, collection);
  for (const [costText, amount] of Object.entries(DECK_COMPOSITION)) {
    const have = curve[Number(costText)] ?? 0;
    if (have < amount) problems.push(t('Faltan {v1} cartas de coste {costText}.', { v1: amount - have, costText: costText }));
    else if (have > amount) problems.push(t('Sobran {v1} cartas de coste {costText}.', { v1: have - amount, costText: costText }));
  }
  return problems;
}

export const isDeckComplete = (selection: DeckSelection, collection: readonly Card[], owned?: OwnedLimits): boolean => validateDeck(selection, collection, owned).length === 0;

/** Identificador de una copia concreta: la primera conserva el número de Pokédex y la segunda lleva `#2`. */
export const copyId = (id: string, copy: number): string => (copy <= 1 ? id : `${id}#${copy}`);

/**
 * Convierte un mazo válido en las 15 cartas que se juegan. Cada copia es una carta distinta (la segunda de Pikachu se llama `25#2`), porque el
 * motor identifica las cartas por su id: así dos copias iguales en la mano se eligen, se juegan y se cuentan por separado.
 * Lanza un Error si el mazo no es válido.
 */
export function materializeDeck(selection: DeckSelection, collection: readonly Card[], owned?: OwnedLimits): Card[] {
  const problems = validateDeck(selection, collection, owned);
  if (problems.length > 0) throw new Error(t('Mazo no válido: {v1}', { v1: problems.join(' ') }));
  const byId = new Map(collection.map((card) => [card.id, card]));
  const seen = new Map<string, number>();
  return selection.map((id) => {
    const copy = (seen.get(id) ?? 0) + 1;
    seen.set(id, copy);
    const card = byId.get(id) as Card;
    return copy === 1 ? card : { ...card, id: copyId(id, copy) };
  });
}

/** Habilidades que perjudican a quien juega la carta (el precio de las cartas legendarias). */
const HANDICAPS: ReadonlySet<string> = new Set(['BACKLASH', 'CLEAR_SKY', 'PHOENIX_PACT', 'RESET']);

/**
 * Valor de la habilidad de una carta para armar un mazo, en puntos de poder equivalentes. Las que afectan a muchas cartas (todo el ejército, toda la fila rival)
 * valen más que las de un solo objetivo, y los handicaps restan.
 */
function abilityWorth(ability: Ability | undefined): number {
  if (ability === undefined) return 0;
  const { type, value } = ability;
  switch (type) {
    case 'GLOBAL_DEBUFF': return value * 1.8;
    case 'GLOBAL_BUFF': return value * 1.6;
    case 'SELF_SURGE': return value * 2;
    case 'DRAIN': return value * 1.5;
    case 'ROW_BLAST': return value * 1.4;
    case 'ROW_COMMANDER':
    case 'BLESSING': return value * 1.2;
    case 'SMITE': return value;
    case 'BUFF_ALLIES':
    case 'DEBUFF_ENEMIES': return value * 0.8;
    case 'TRANSFORM': return 1.5;
    case 'BACKLASH': return -value * 3;
    case 'CLEAR_SKY': return -value * 2.5;
    case 'PHOENIX_PACT': return -4;
    case 'RESET': return -3;
    default: return 0;
  }
}

/** Valor propio de una carta, sin mirar el resto del mazo: poder, habilidad y alcance de su área de influencia. */
const baseWorth = (card: Card): number => card.power + abilityWorth(card.ability) + card.influencePattern.length * 0.35;

/**
 * Cuánto mejora el mazo `deck` si se le añade `card`: su valor propio más las sinergias con lo que ya lleva.
 * - Afinidad de tipo: las aliadas del mismo tipo en una fila dan poder (el juego cuenta hasta 2), pero un mazo casi de un solo tipo es fácil de contrarrestar.
 * - Habilidades variadas: repetir el mismo tipo de habilidad rinde menos que cubrir varias.
 * - Evolución: con dos copias de un Pokémon que evoluciona se puede evolucionar sobre el tablero (+1 de poder y una forma mejor).
 * - Una copia repetida sin evolución pierde un poco frente a una carta distinta de valor parecido.
 * - Handicaps: más de una carta con handicap en el mismo mazo se castiga mucho (se estorban entre ellas).
 */
function deckWorth(card: Card, deck: DeckSelection, byId: ReadonlyMap<string, Card>): number {
  let worth = baseWorth(card);
  const copies = copiesOf(deck, card.id);
  if (hasEvolution(pokedexId(card) ?? -1)) worth += copies === 1 ? 1.5 : 0.3;
  else if (copies > 0) worth -= 0.75;
  const risky = card.ability !== undefined && HANDICAPS.has(card.ability.type);
  let sameType = 0;
  let sameAbility = 0;
  let risks = 0;
  for (const id of deck) {
    const other = byId.get(id);
    if (other === undefined) continue;
    if (card.primaryType !== undefined && other.primaryType === card.primaryType) sameType++;
    if (card.ability !== undefined && other.ability?.type === card.ability.type) sameAbility++;
    if (other.ability !== undefined && HANDICAPS.has(other.ability.type)) risks++;
  }
  worth += Math.min(sameType, 2) * 0.3 - Math.max(0, sameType - 3) * 0.4;
  worth -= sameAbility * 0.6;
  if (risky) worth -= risks * 6;
  return worth;
}

/**
 * Rellena los huecos libres del mazo con las mejores cartas de las que tienes, buscando que el conjunto esté equilibrado y tenga sinergias (ver `deckWorth`),
 * sin importar si repite cartas (hasta `copyLimit` copias). Respeta lo que ya hay y la curva 7/5/3: puede añadir desde una carta hasta las 15.
 * Es determinista: con el mismo mazo y la misma colección da siempre el mismo resultado (los empates se deshacen por número de Pokédex).
 */
export function autoComplete(selection: DeckSelection, collection: readonly Card[], owned?: OwnedLimits): DeckSelection {
  const result = [...selection];
  const byId = new Map(collection.map((card) => [card.id, card]));
  const costs = Object.keys(DECK_COMPOSITION).map(Number).sort((a, b) => b - a);
  for (const cost of costs) {
    let missing = (DECK_COMPOSITION[cost] ?? 0) - (curveOf(result, collection)[cost] ?? 0);
    while (missing > 0 && result.length < DECK_SIZE) {
      let best: Card | null = null;
      let bestWorth = Number.NEGATIVE_INFINITY;
      for (const card of collection) {
        if (card.cost !== cost || copiesOf(result, card.id) >= copyLimit(card.id, owned)) continue;
        const worth = deckWorth(card, result, byId);
        if (worth > bestWorth || (worth === bestWorth && best !== null && Number(card.id) < Number(best.id))) {
          best = card;
          bestWorth = worth;
        }
      }
      if (best === null) break;
      result.push(best.id);
      missing--;
    }
  }
  return result;
}

function browserStorage(): DeckStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Mazo guardado en este navegador, o null si no hay ninguno o ya no es válido (cartas desconocidas, demasiadas copias, curva rota...). */
export function loadSavedDeck(collection: readonly Card[], storage: DeckStorage | null = browserStorage(), owned?: OwnedLimits): DeckSelection | null {
  if (storage === null) return null;
  try {
    const raw = storage.getItem(DECK_STORAGE_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || (parsed as { v?: unknown }).v !== STORAGE_VERSION) return null;
    const ids = (parsed as { ids?: unknown }).ids;
    if (!Array.isArray(ids) || ids.length !== DECK_SIZE || !ids.every((id) => typeof id === 'string')) return null;
    return isDeckComplete(ids, collection, owned) ? ids : null;
  } catch {
    return null;
  }
}

/** Guarda el mazo en este navegador. Devuelve false si el mazo no es válido o no se pudo escribir. */
export function saveDeck(selection: DeckSelection, collection: readonly Card[], storage: DeckStorage | null = browserStorage(), owned?: OwnedLimits): boolean {
  if (storage === null || !isDeckComplete(selection, collection, owned)) return false;
  try {
    storage.setItem(DECK_STORAGE_KEY, JSON.stringify({ v: STORAGE_VERSION, ids: selection }));
    return true;
  } catch {
    return false;
  }
}

/** Olvida el mazo guardado: las partidas vuelven a empezar con un mazo aleatorio. */
export function clearSavedDeck(storage: DeckStorage | null = browserStorage()): void {
  try {
    storage?.removeItem(DECK_STORAGE_KEY);
  } catch {
    // sin almacenamiento disponible no hay nada que olvidar
  }
}
