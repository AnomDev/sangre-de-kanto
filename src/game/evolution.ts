import { EVOLUTION_LINKS } from './pokedexData.ts';
import { pokedexId } from './pokemonCards.ts';
import type { Board, Card, Offset } from './types.ts';

/**
 * Formas a las que puede evolucionar cada Pokémon (número de Pokédex -> números de Pokédex), deducidas de PokéAPI (`scripts/generar-pokedex.mjs`).
 * Casi todos tienen una sola; unos pocos tienen varias (Eevee, Tyrogue, Gloom, Poliwhirl, Slowpoke, Wurmple, Nincada, Clamperl) y el jugador elige
 * cuál al evolucionar. Los bebés (Pichu, Cleffa...) evolucionan hacia delante como cualquier otro: Pichu -> Pikachu -> Raichu.
 */
export const EVOLUTIONS: Readonly<Record<number, readonly number[]>> = (() => {
  const forms: Record<number, number[]> = {};
  for (const [from, to] of EVOLUTION_LINKS) (forms[from] ??= []).push(to);
  for (const list of Object.values(forms)) list.sort((a, b) => a - b);
  return forms;
})();

/** El Pokémon tiene alguna forma a la que evolucionar. */
export const hasEvolution = (id: number): boolean => EVOLUTIONS[id] !== undefined;

let catalog: ReadonlyMap<string, Card> = new Map();
let catalogSource: readonly Card[] | null = null;

/**
 * Registra la colección de la que salen las formas evolucionadas (las cartas de la Pokédex). Sin colección, o con el mazo básico,
 * no hay evoluciones. Es idempotente: se puede llamar en cada render con la misma colección.
 */
export function setEvolutionCatalog(cards: readonly Card[] | null): void {
  if (cards === catalogSource) return;
  catalogSource = cards;
  catalog = new Map((cards ?? []).map((card) => [card.id, card]));
}

/** Las cartas (las del catálogo, no copias) en las que puede evolucionar `card`, por orden de Pokédex. Vacío si no evoluciona o no están en el catálogo. */
export function evolutionOptions(card: Pick<Card, 'id'>): Card[] {
  const id = pokedexId(card);
  const next = id === null ? undefined : EVOLUTIONS[id];
  if (next === undefined) return [];
  return next.map((form) => catalog.get(String(form))).filter((form): form is Card => form !== undefined);
}

/**
 * Pokémon (número de Pokédex) cuya evolución está condicionada al entorno: solo puede evolucionar a una forma cuyo tipo YA haya en su fila (en una carta de cualquier jugador).
 * Es Eevee (133): pasa de coste 1 a coste 3 gratis y puede elegir entre siete formas; sin esta condición era de las mejores cartas del juego (+17,5 puntos de % de victoria
 * con su pareja, frente a +8,9 de media en las demás que saltan de coste 1 a 3; con ella, +10,1; ver `tests/_sim-eevee.ts`).
 */
export const TYPE_BOUND_EVOLUTIONS: ReadonlySet<number> = new Set([133]);

/** La evolución de esta carta exige que el tipo de la forma ya esté en su fila. */
export function isTypeBound(card: Pick<Card, 'id'>): boolean {
  const id = pokedexId(card);
  return id !== null && TYPE_BOUND_EVOLUTIONS.has(id);
}

/**
 * Las formas a las que `card` puede evolucionar ahora sobre la casilla (`row`, `col`): todas, salvo en los Pokémon de `TYPE_BOUND_EVOLUTIONS`, donde solo
 * las que tienen el tipo de alguna otra carta de esa misma fila (de cualquier jugador). Vacío = ahora no puede evolucionar.
 */
export function allowedEvolutions(card: Pick<Card, 'id'>, board: Board, row: number, col: number): Card[] {
  const options = evolutionOptions(card);
  if (!isTypeBound(card)) return options;
  const cells = board[row] ?? [];
  return options.filter((form) => form.primaryType !== undefined && cells.some((cell, index) => index !== col && cell.card?.primaryType === form.primaryType));
}

/** `into` es una de las formas a las que puede evolucionar `card` (número de Pokédex como texto). */
export const isEvolutionOf = (card: Pick<Card, 'id'>, into: string): boolean => evolutionOptions(card).some((form) => form.id === into);

/**
 * Carta en la que evoluciona `card`: la forma `into` si se indica (y es válida) o, si no, la primera (la de menor número de Pokédex; la única si no hay
 * ramas). null si no evoluciona, no está en el catálogo o `into` no es una de sus formas.
 */
export function evolvedForm(card: Pick<Card, 'id'>, into?: string): Card | null {
  const options = evolutionOptions(card);
  if (into === undefined) return options[0] ?? null;
  return options.find((form) => form.id === into) ?? null;
}

/** Poder que gana una carta con cada evolución que se hace sobre el tablero, además del que ya tenga su nueva forma en el catálogo. */
export const EVOLUTION_POWER_GAIN = 1;

/**
 * Poder de más que lleva una carta del tablero respecto a la de su Pokémon en el catálogo por las evoluciones que se le han hecho (0 si no ha evolucionado,
 * si es una copia de Ditto o si no está en el catálogo).
 */
export function evolutionBonus(card: Pick<Card, 'id' | 'power' | 'copyOf'>): number {
  if (card.copyOf !== undefined) return 0;
  const own = catalog.get(card.id);
  return own === undefined ? 0 : Math.max(0, card.power - own.power);
}

/**
 * La carta que queda en el tablero al evolucionar `from`: su forma evolucionada (la elegida con `into`), con el poder de esa forma más `EVOLUTION_POWER_GAIN` por
 * esta evolución más lo que `from` ya hubiera ganado por las anteriores. Así recorrer la línea entera (Charmander, Charmeleon, Charizard) da +2, y jugar
 * directamente la forma intermedia y evolucionarla solo +1. Nunca queda por debajo de `from` más `EVOLUTION_POWER_GAIN`.
 */
export function evolveCard(from: Pick<Card, 'id' | 'power' | 'copyOf'>, into?: string): Card | null {
  const form = evolvedForm(from, into);
  if (form === null) return null;
  return { ...form, power: Math.max(form.power + evolutionBonus(from) + EVOLUTION_POWER_GAIN, from.power + EVOLUTION_POWER_GAIN) };
}

/** Se puede jugar `inHand` sobre `onBoard` para evolucionarla: es el mismo Pokémon (aunque sea otra copia) y tiene forma evolucionada. */
export function canEvolveOnto(onBoard: Pick<Card, 'id'>, inHand: Pick<Card, 'id'>): boolean {
  const board = pokedexId(onBoard);
  return board !== null && board === pokedexId(inHand) && evolutionOptions(inHand).length > 0;
}

/** Casillas, por orden de preferencia, con las que crece el área de una evolución que habría quedado más pequeña que la de su forma anterior. */
const GROWTH_CELLS: readonly Offset[] = [[0, 1], [0, 2], [-1, 1], [1, 1], [-1, 0], [1, 0], [0, -1], [-1, 2], [1, 2], [-2, 1], [2, 1]];

/** Área de la evolución: la suya si no es más pequeña que la anterior; si lo es, la anterior con una casilla más (la primera libre de `GROWTH_CELLS`). */
function grownPattern(previous: readonly Offset[], own: readonly Offset[]): readonly Offset[] {
  if (own.length >= previous.length) return own;
  const taken = new Set(previous.map(([dRow, dCol]) => `${dRow},${dCol}`));
  const extra = GROWTH_CELLS.find(([dRow, dCol]) => !taken.has(`${dRow},${dCol}`));
  return extra === undefined ? previous : [...previous, extra];
}

/** Pasos que hay desde el principio de la línea evolutiva hasta cada Pokémon (los bebés y los que no evolucionan de nadie, 0). */
function chainDepths(): Map<number, number> {
  const parents = new Map<number, number>();
  for (const [from, to] of EVOLUTION_LINKS) parents.set(to, from);
  const depth = new Map<number, number>();
  const of = (id: number): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const parent = parents.get(id);
    const value = parent === undefined ? 0 : of(parent) + 1;
    depth.set(id, value);
    return value;
  };
  for (const [, to] of EVOLUTION_LINKS) of(to);
  return depth;
}

/**
 * Una evolución nunca es peor que su forma anterior. Las estadísticas de la Pokédex no siempre lo cumplen (Kakuna tiene menos ataque que Weedle), y
 * como el poder, el coste y el área salen de ellas, una carta evolucionada podía ser más débil que la que se evoluciona. Recorre cada línea evolutiva
 * de menor a mayor (primero los bebés, aunque tengan un número de Pokédex mayor que su evolución) y, si hace falta, sube la forma evolucionada hasta:
 * poder >= el anterior + `EVOLUTION_POWER_GAIN` (lo mismo que ya exige `evolveCard` en el tablero), coste >= el anterior y área con al menos tantas
 * casillas como la anterior. Con ramas, cada forma se compara con la anterior por separado. Devuelve cartas nuevas sin tocar las recibidas; si ya
 * cumplen, devuelve las mismas cartas.
 */
export function harmonizeEvolutions(cards: readonly Card[]): Card[] {
  const result = [...cards];
  const indexOf = new Map(result.map((card, index) => [pokedexId(card), index]));
  const depth = chainDepths();
  const ordered = [...EVOLUTION_LINKS].sort(([fromA, toA], [fromB, toB]) => (depth.get(fromA) ?? 0) - (depth.get(fromB) ?? 0) || fromA - fromB || toA - toB);
  for (const [fromId, toId] of ordered) {
    const fromIndex = indexOf.get(fromId);
    const toIndex = indexOf.get(toId);
    if (fromIndex === undefined || toIndex === undefined) continue;
    const previous = result[fromIndex];
    const next = result[toIndex];
    const power = Math.max(next.power, previous.power + EVOLUTION_POWER_GAIN);
    const cost = Math.max(next.cost, previous.cost);
    const influencePattern = grownPattern(previous.influencePattern, next.influencePattern);
    if (power !== next.power || cost !== next.cost || influencePattern !== next.influencePattern) result[toIndex] = { ...next, power, cost, influencePattern };
  }
  return result;
}
