import { pokedexId } from './pokemonCards.ts';
import type { Card, Offset } from './types.ts';

/**
 * Siguiente forma de cada Pokémon de la primera generación (número de Pokédex -> número de Pokédex). Eevee (133) no figura:
 * tiene tres evoluciones posibles y no hay un criterio único para elegir una.
 */
export const EVOLUTIONS: Readonly<Record<number, number>> = {
  1: 2, 2: 3, 4: 5, 5: 6, 7: 8, 8: 9, 10: 11, 11: 12, 13: 14, 14: 15, 16: 17, 17: 18, 19: 20, 21: 22, 23: 24, 25: 26, 27: 28,
  29: 30, 30: 31, 32: 33, 33: 34, 35: 36, 37: 38, 39: 40, 41: 42, 43: 44, 44: 45, 46: 47, 48: 49, 50: 51, 52: 53, 54: 55, 56: 57,
  58: 59, 60: 61, 61: 62, 63: 64, 64: 65, 66: 67, 67: 68, 69: 70, 70: 71, 72: 73, 74: 75, 75: 76, 77: 78, 79: 80, 81: 82, 84: 85,
  86: 87, 88: 89, 90: 91, 92: 93, 93: 94, 96: 97, 98: 99, 100: 101, 102: 103, 104: 105, 109: 110, 111: 112, 116: 117, 118: 119,
  120: 121, 129: 130, 138: 139, 140: 141, 147: 148, 148: 149,
};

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

/** Carta en la que evoluciona `card` (la del catálogo, no una copia), o null si no evoluciona o no está en el catálogo. */
export function evolvedForm(card: Pick<Card, 'id'>): Card | null {
  const id = pokedexId(card);
  const next = id === null ? undefined : EVOLUTIONS[id];
  return next === undefined ? null : (catalog.get(String(next)) ?? null);
}

/** Poder mínimo que gana una carta al evolucionar: evolucionar nunca deja el poder igual (hay Pokémon cuya forma evolucionada tiene el mismo ataque base). */
export const EVOLUTION_POWER_GAIN = 1;

/** La carta que queda en el tablero al evolucionar `from`: su forma evolucionada, con al menos `EVOLUTION_POWER_GAIN` más de poder base que antes. */
export function evolveCard(from: Pick<Card, 'id' | 'power'>): Card | null {
  const form = evolvedForm(from);
  return form === null ? null : { ...form, power: Math.max(form.power, from.power + EVOLUTION_POWER_GAIN) };
}

/** Se puede jugar `inHand` sobre `onBoard` para evolucionarla: es el mismo Pokémon (aunque sea otra copia) y tiene forma evolucionada. */
export function canEvolveOnto(onBoard: Pick<Card, 'id'>, inHand: Pick<Card, 'id'>): boolean {
  const board = pokedexId(onBoard);
  return board !== null && board === pokedexId(inHand) && evolvedForm(inHand) !== null;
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

/**
 * Una evolución nunca es peor que su forma anterior. Las estadísticas de la Pokédex no siempre lo cumplen (Kakuna tiene menos ataque que Weedle), y
 * como el poder, el coste y el área salen de ellas, una carta evolucionada podía ser más débil que la que se evoluciona. Recorre cada línea evolutiva
 * de menor a mayor y, si hace falta, sube la forma evolucionada hasta: poder >= el anterior + `EVOLUTION_POWER_GAIN` (lo mismo que ya exige `evolveCard`
 * en el tablero), coste >= el anterior y área con al menos tantas casillas como la anterior. Devuelve cartas nuevas sin tocar las recibidas; si
 * ya cumplen, devuelve las mismas cartas.
 */
export function harmonizeEvolutions(cards: readonly Card[]): Card[] {
  const result = [...cards];
  const indexOf = new Map(result.map((card, index) => [pokedexId(card), index]));
  for (const [fromText, toId] of Object.entries(EVOLUTIONS).sort(([a], [b]) => Number(a) - Number(b))) {
    const fromIndex = indexOf.get(Number(fromText));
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
