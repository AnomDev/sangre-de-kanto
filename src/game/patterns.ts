import type { Offset } from './types.ts';
import { t } from '../i18n/index.ts';

/**
 * Biblioteca de áreas de influencia de las cartas Pokémon. Todos los patrones están escritos para el jugador 1 (ataca hacia la derecha,
 * `dCol` positivo = hacia el rival); el motor los espeja para la IA. Se limitan a +-2 casillas para que quepan en el diagrama de 5x5.
 *
 * Cada tipo pertenece a una familia con su propia personalidad y cada familia tiene tres variantes por nivel de coste. Las cartas más caras
 * tienen áreas más grandes (coste 1: 2-3 casillas, coste 2: 3-4, coste 3: 4-5), de modo que el coste se paga con alcance.
 */
export type PatternFamily = 'striker' | 'wave' | 'grove' | 'bastion' | 'mystic';
export type PatternTier = 1 | 2 | 3;

type Shape = readonly Offset[];

export const PATTERN_FAMILIES: readonly PatternFamily[] = ['striker', 'wave', 'grove', 'bastion', 'mystic'];

export const FAMILY_LABELS: Readonly<Record<PatternFamily, string>> = {
  get striker() { return t('Embestida'); },
  get wave() { return t('Oleada'); },
  get grove() { return t('Arboleda'); },
  get bastion() { return t('Bastión'); },
  get mystic() { return t('Alcance místico'); },
};

/**
 * - striker (fuego, eléctrico, lucha): líneas hacia delante y ataques con punta.
 * - wave (agua, hielo): arcos y pinzas frontales.
 * - grove (planta, bicho, volador): cruces que crecen en vertical.
 * - bastion (roca, tierra, normal, acero): columnas y casillas de retaguardia.
 * - mystic (psíquico, fantasma, dragón, veneno, hada, siniestro): saltos a distancia 2 sin tocar lo de en medio.
 */
export const PATTERN_LIBRARY: Readonly<Record<PatternFamily, Readonly<Record<PatternTier, readonly Shape[]>>>> = {
  striker: {
    1: [[[0, 1], [0, 2]], [[0, 1], [-1, 2]], [[0, 1], [1, 2]]],
    2: [[[0, 1], [0, 2], [-1, 1]], [[0, 1], [0, 2], [1, 1]], [[0, 1], [0, 2], [1, 1], [-1, 2]]],
    3: [[[0, 1], [0, 2], [-1, 1], [1, 2]], [[0, 1], [0, 2], [-1, 2], [1, 2], [0, -1]], [[0, 1], [0, 2], [1, 1], [1, 2], [-1, 1]]],
  },
  wave: {
    1: [[[-1, 1], [1, 1]], [[-1, 1], [0, 1], [1, 1]], [[-1, 1], [0, 1]]],
    2: [[[-1, 1], [0, 1], [1, 1], [0, 2]], [[-1, 1], [0, 1], [1, 1], [0, -1]], [[-1, 1], [1, 1], [-1, 2], [1, 2]]],
    3: [[[-1, 1], [0, 1], [1, 1], [-1, 2], [1, 2]], [[-1, 1], [0, 1], [1, 1], [0, 2], [0, -1]], [[-1, 1], [0, 1], [1, 1], [-1, -1], [1, -1]]],
  },
  grove: {
    1: [[[-1, 0], [1, 0], [0, 1]], [[-1, 0], [1, 0]], [[-1, 0], [0, 1]]],
    2: [[[-1, 0], [1, 0], [0, 1], [0, -1]], [[-1, 0], [1, 0], [0, 1], [0, 2]], [[-1, 0], [1, 0], [-1, 1], [1, 1]]],
    3: [[[-1, 0], [1, 0], [0, 1], [0, -1], [0, 2]], [[-1, 0], [1, 0], [-1, 1], [1, 1], [0, 1]], [[-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1]]],
  },
  bastion: {
    1: [[[-1, 0], [1, 0], [0, -1]], [[-1, 0], [0, -1]], [[1, 0], [0, -1]]],
    2: [[[-1, 0], [1, 0], [0, -1], [-1, -1]], [[-2, 0], [-1, 0], [1, 0], [2, 0]], [[-1, 0], [1, 0], [-1, -1], [1, -1]]],
    3: [[[-2, 0], [-1, 0], [1, 0], [2, 0], [0, -1]], [[-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1]], [[-2, 0], [-1, 0], [1, 0], [2, 0], [0, 1]]],
  },
  mystic: {
    1: [[[-1, 2], [1, 2]], [[-1, 2], [1, 2], [0, 1]], [[0, 2], [1, 1]]],
    2: [[[-1, 2], [1, 2], [0, 1], [0, 2]], [[-1, 2], [0, 2], [1, 2]], [[-2, 1], [2, 1], [0, 1], [0, 2]]],
    3: [[[-1, 2], [0, 2], [1, 2], [-2, 1], [2, 1]], [[-1, 2], [1, 2], [-1, 1], [1, 1], [0, 2]], [[-2, 1], [2, 1], [-1, 2], [1, 2], [0, 1]]],
  },
};

const FAMILY_BY_TYPE: Readonly<Record<string, PatternFamily>> = {
  fire: 'striker',
  electric: 'striker',
  fighting: 'striker',
  water: 'wave',
  ice: 'wave',
  grass: 'grove',
  bug: 'grove',
  flying: 'grove',
  rock: 'bastion',
  ground: 'bastion',
  normal: 'bastion',
  steel: 'bastion',
  psychic: 'mystic',
  ghost: 'mystic',
  dragon: 'mystic',
  poison: 'mystic',
  fairy: 'mystic',
  dark: 'mystic',
};

/** Familia de un tipo; los tipos desconocidos usan la de roca, tierra y normal. */
export const familyOfType = (primaryType: string | undefined): PatternFamily => (primaryType === undefined ? 'bastion' : (FAMILY_BY_TYPE[primaryType] ?? 'bastion'));

/** Nivel de área de una carta según su coste (1 a 3). */
export const tierOfCost = (cost: number): PatternTier => (cost >= 3 ? 3 : cost <= 1 ? 1 : 2);

/** Posición estable en [0, count) para un número de Pokédex: reparto uniforme y distinto para los números consecutivos (las líneas evolutivas no repiten forma). */
export const variantIndex = (id: number, count: number): number => Math.min(count - 1, Math.floor(((id * 0.6180339887498949) % 1) * count));

/**
 * Áreas a medida de algunos Pokémon, por número de Pokédex: ignoran la familia, el coste y la variante. Porygon (137) solo conquista las dos casillas de delante.
 * Los legendarios y singulares de Sinnoh y siete de sus evoluciones más emblemáticas llevan una forma propia, distinta de las 45 de la biblioteca.
 */
export const PATTERN_OVERRIDES: Readonly<Record<number, Shape>> = {
  137: [[0, 1], [0, 2]],
  // Sinnoh: evoluciones emblemáticas
  445: [[0, 1], [0, 2], [-1, 1], [1, 1], [-1, -1]],
  448: [[0, 1], [0, 2], [-1, 1], [0, -1], [1, -1]],
  462: [[-1, 0], [1, 0], [0, 1], [-1, 2], [1, 2]],
  464: [[-2, 0], [2, 0], [0, 1], [0, 2], [0, -1]],
  474: [[0, 1], [0, 2], [-1, 1], [1, 1], [2, 1]],
  475: [[-1, 1], [-1, 2], [1, 1], [1, 2], [0, -1]],
  477: [[-1, 0], [1, 0], [-1, 2], [1, 2], [0, -1]],
  // Sinnoh: legendarios y singulares
  480: [[-1, 1], [1, 1], [0, 2], [-2, 0], [2, 0]],
  481: [[-1, 1], [1, 1], [-1, -1], [1, -1], [0, 2]],
  482: [[0, 1], [0, 2], [-2, 1], [2, 1], [0, -1]],
  483: [[0, 1], [0, 2], [0, -1], [0, -2], [-1, 1]],
  484: [[-2, 1], [2, 1], [0, 2], [-1, 1], [1, 1]],
  485: [[0, 1], [0, 2], [1, 1], [1, 2], [-1, 2]],
  486: [[-2, 0], [2, 0], [-1, 1], [1, 1], [0, 1]],
  487: [[-2, 1], [2, 1], [-1, 2], [1, 2], [0, -1]],
  488: [[-1, 1], [1, 1], [0, 1], [-2, 2], [2, 2]],
  489: [[-1, 1], [1, 1], [0, 2], [0, -1]],
  490: [[-1, 0], [1, 0], [-1, 1], [1, 1], [0, 2]],
  491: [[-1, 2], [1, 2], [0, 1], [0, -1], [-2, 0]],
  492: [[-1, 1], [1, 1], [-1, 0], [1, 0], [0, -1]],
  493: [[0, 1], [0, 2], [-1, 0], [1, 0], [0, -2]],
};

/**
 * Área de influencia de una carta: depende de la familia de su tipo, de su coste y de su número de Pokédex, así que es siempre la misma
 * para el mismo Pokémon y no necesita guardarse. Algunos Pokémon tienen un área a medida (`PATTERN_OVERRIDES`).
 */
export function patternFor(primaryType: string | undefined, cost: number, id: number): readonly Offset[] {
  const custom = PATTERN_OVERRIDES[id];
  if (custom !== undefined) return custom;
  const variants = PATTERN_LIBRARY[familyOfType(primaryType)][tierOfCost(cost)];
  return variants[variantIndex(id, variants.length)];
}

/** Todas las formas de la biblioteca, en una lista plana. */
export function allPatterns(): readonly { readonly family: PatternFamily; readonly tier: PatternTier; readonly index: number; readonly shape: Shape }[] {
  const list: { family: PatternFamily; tier: PatternTier; index: number; shape: Shape }[] = [];
  for (const family of PATTERN_FAMILIES) for (const tier of [1, 2, 3] as const) PATTERN_LIBRARY[family][tier].forEach((shape, index) => list.push({ family, tier, index, shape }));
  return list;
}
