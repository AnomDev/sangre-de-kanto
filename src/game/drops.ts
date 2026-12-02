import type { Card } from './types.ts';

/*
 * TABLA DE DROPS. Todo lo que se puede ajustar del sistema de premios está en este objeto: sube o baja los números y listo.
 * Cada victoria da una carta de las 493 (Kanto, Johto, Hoenn y Sinnoh, todas desde el primer día). Primero se elige el COSTE con `costWeights` y después una carta de ese coste, con más o menos
 * suerte según `cardMultipliers` y `unownedMultiplier`.
 *
 * Ojo: el coste NO es la rareza. Hay cartas de coste 3 flojas (Blastoise, poder 4) y de coste 1 buenas (Abra, poder 5); por eso cada carta
 * puede ajustarse a mano en `cardMultipliers` (1 = normal, 0.3 = tres veces más difícil, 0 = no sale nunca, 2 = el doble de fácil).
 */
export const DROP_CONFIG = {
  /** Probabilidad relativa de cada coste (no hace falta que sumen 100). 70/25/5 = un 70 % de comunes, 25 % de coste 2 y 5 % de coste 3. */
  costWeights: { 1: 70, 2: 25, 3: 5 } as Readonly<Record<number, number>>,
  /** Ajuste fino por número de Pokédex dentro de su coste. Las que no figuran valen 1. */
  cardMultipliers: {
    '137': 2,
    // Kanto
    '144': 0.3,
    '145': 0.3,
    '146': 0.3,
    '147': 0.6,
    '149': 0.4,
    '150': 0.1,
    '151': 0.15,
    // Johto: perros legendarios, Lugia y Ho-Oh, Celebi y la línea de Larvitar (el «pseudolegendario» de la región)
    '243': 0.3,
    '244': 0.3,
    '245': 0.3,
    '246': 0.6,
    '248': 0.4,
    '249': 0.15,
    '250': 0.15,
    '251': 0.15,
    // Hoenn: Regis, Latias y Latios, los tres grandes, Jirachi, Deoxys, Slaking (poder 8: al nivel de Dragonite y Tyranitar) y las líneas de Bagon y Beldum.
    // Shedinja (coste 1 con poder 5 y 4 casillas) y Vibrava (coste 1 con poder 6, el único de su coste) se salen de su coste y salen menos.
    '289': 0.4,
    '292': 0.6,
    '329': 0.6,
    '371': 0.6,
    '373': 0.4,
    '374': 0.6,
    '376': 0.4,
    '377': 0.3,
    '378': 0.3,
    '379': 0.3,
    '380': 0.25,
    '381': 0.25,
    '382': 0.1,
    '383': 0.1,
    '384': 0.1,
    '385': 0.15,
    '386': 0.1,
    // Sinnoh: el trío de los lagos como los perros legendarios, Dialga y Palkia como los tres grandes de Hoenn, Arceus como Mewtwo, Heatran y Cresselia como Latias y Latios,
    // los singulares (Manaphy, Darkrai, Shaymin) como Mew y Celebi, y las líneas de Gible y Cranidos (coste 1 con poder 6) y Porygon-Z, que salen menos.
    '408': 0.6,
    '409': 0.4,
    '443': 0.6,
    '445': 0.4,
    '474': 0.6,
    '480': 0.3,
    '481': 0.3,
    '482': 0.3,
    '483': 0.1,
    '484': 0.1,
    '485': 0.25,
    '486': 0.15,
    '487': 0.15,
    '488': 0.25,
    '489': 0.4,
    '490': 0.15,
    '491': 0.15,
    '492': 0.15,
    '493': 0.1,
  } as Readonly<Record<string, number>>,
  /** Las cartas que aún no tienes salen esta cantidad de veces más a menudo, para que la colección avance (1 = sin ayuda). */
  unownedMultiplier: 1.5,
  /**
   * Garantía anti mala suerte. Cada victoria sin carta de coste >= 2 suma `winPoints` al contador; cada derrota suma `lossPoints`
   * (perder también acerca el premio). Al llegar a `uncommonAfter` la siguiente carta es de coste 2 o 3 seguro; al llegar a `rareAfter`,
   * de coste 3 seguro. Sacar una carta de ese nivel pone el contador a cero.
   */
  pity: { uncommonAfter: 5, rareAfter: 15, winPoints: 1, lossPoints: 0.5, drawPoints: 0.25 },
  /** Cuántos premios ya entregados se recuerdan para no darlos dos veces si se recarga la página. */
  rememberedClaims: 30,
  /**
   * Dificultad de la IA. Su mazo solo lleva cartas de poder <= tope (el tope sube con las cartas distintas que has conseguido), y al principio
   * se equivoca a propósito: con probabilidad `mistakeStart` juega una jugada legal al azar en vez de la mejor. Ese error baja en línea recta
   * hasta 0 al ganar `mistakeFadeCards` cartas distintas por encima de las iniciales. Medido con partidas simuladas: sin error, un jugador casual
   * gana solo un 14-26 % con la colección inicial; con 0,5, un 33-46 %.
   */
  ai: { baseCap: 4, extraCapEvery: 20, maxCap: 8, mistakeStart: 0.5, mistakeFadeCards: 80 },
} as const;

/**
 * Colección con la que empieza todo el mundo (número de Pokédex -> copias). Los tres iniciales de Kanto, Pidgey y Eevee vienen por duplicado: con dos
 * copias ya se puede evolucionar (Eevee, además, enseña a elegir la forma). Lleva cartas de las tres regiones, incluidos los dos tipos nuevos (Sneasel es
 * Siniestro y Steelix, Acero). Tiene que permitir armar un mazo 7/5/3: 16 cartas distintas de coste 1, 7 de coste 2 y 6 de coste 3.
 */
export const STARTER_COLLECTION: Readonly<Record<string, number>> = {
  '1': 2, '4': 2, '7': 2, '16': 2, '10': 1, '13': 1, '19': 1, '21': 1, '25': 1,
  '77': 1, '95': 1, '108': 1, '113': 1, '137': 1,
  '38': 1, '73': 1, '126': 1, '131': 1,
  '133': 2, '152': 1, '155': 1, '158': 1, '252': 1, '255': 1, '258': 1,
  '215': 1, '315': 1,
  '208': 1, '344': 1,
};

export type Outcome = 'win' | 'loss' | 'draw';

export interface Pity {
  readonly uncommon: number;
  readonly rare: number;
}

export const NO_PITY: Pity = { uncommon: 0, rare: 0 };

export interface DropResult {
  readonly card: Card;
  /** Era una carta que no tenías. */
  readonly isNew: boolean;
  /** Copias que tienes ahora de ella. */
  readonly copies: number;
  /** La garantía anti mala suerte forzó el nivel de esta carta. */
  readonly guaranteed: 'uncommon' | 'rare' | null;
  /** Probabilidad (0 a 1) que tenía esta carta en la tirada que se hizo: con garantía, dentro del nivel forzado. */
  readonly chance: number;
}

/** Probabilidad como porcentaje corto para mostrar: `12 %`, `3,4 %` o `0,08 %` (más decimales cuanto más rara). */
export function formatChance(chance: number): string {
  const percent = chance * 100;
  const digits = percent >= 10 ? 0 : percent >= 1 ? 1 : 2;
  return `${percent.toFixed(digits).replace('.', ',')} %`;
}

export type OwnedCounts = Readonly<Record<string, number>>;

/** Mazo 7/5/3 de la IA: solo cartas de poder <= tope. Si el tope deja pocas cartas de algún coste, lo sube hasta que haya suficientes. */
export function aiCap(distinctOwned: number): number {
  const { baseCap, extraCapEvery, maxCap } = DROP_CONFIG.ai;
  return Math.min(maxCap, baseCap + Math.floor(Math.max(0, distinctOwned) / extraCapEvery));
}

/** Probabilidad (0 a 1) de que la IA juegue una jugada al azar en vez de la mejor. Alta con la colección inicial y 0 cuando ya tienes muchas cartas. */
export function aiMistakeRate(distinctOwned: number): number {
  const { mistakeStart, mistakeFadeCards } = DROP_CONFIG.ai;
  const starter = Object.keys(STARTER_COLLECTION).length;
  const progress = Math.min(1, Math.max(0, (distinctOwned - starter) / mistakeFadeCards));
  return mistakeStart * (1 - progress);
}

export function aiPool(catalog: readonly Card[], distinctOwned: number, needed: Readonly<Record<number, number>>): Card[] {
  for (let cap = aiCap(distinctOwned); cap <= DROP_CONFIG.ai.maxCap + 1; cap++) {
    const pool = catalog.filter((card) => card.power <= cap);
    if (Object.entries(needed).every(([cost, amount]) => pool.filter((card) => card.cost === Number(cost)).length >= amount)) return pool;
  }
  return [...catalog];
}

/** Con `rareBoost` > 1, las cartas que el ajuste fino hace más difíciles (multiplicador < 1: legendarios, singulares, líneas pseudolegendarias) suben hacia 1 sin pasarse. */
function weightOf(card: Card, owned: OwnedCounts, rareBoost = 1): number {
  const configured = DROP_CONFIG.cardMultipliers[card.id] ?? 1;
  const base = configured < 1 ? Math.min(1, configured * rareBoost) : configured;
  return Math.max(0, base) * ((owned[card.id] ?? 0) === 0 ? DROP_CONFIG.unownedMultiplier : 1);
}

/** Probabilidad de que la siguiente carta sea de cada coste y de cada carta, ya normalizada. Con `minCost` solo cuentan los costes altos. */
export function dropOdds(catalog: readonly Card[], owned: OwnedCounts, minCost = 1, costWeights: Readonly<Record<number, number>> = DROP_CONFIG.costWeights, rareBoost = 1): { readonly card: Card; readonly chance: number }[] {
  const costs = Object.keys(costWeights).map(Number).filter((cost) => cost >= minCost);
  const groups = costs
    .map((cost) => ({ cost, cards: catalog.filter((card) => card.cost === cost && weightOf(card, owned, rareBoost) > 0), weight: costWeights[cost] ?? 0 }))
    .filter((group) => group.cards.length > 0 && group.weight > 0);
  const total = groups.reduce((sum, group) => sum + group.weight, 0);
  const odds: { card: Card; chance: number }[] = [];
  for (const group of groups) {
    const inside = group.cards.reduce((sum, card) => sum + weightOf(card, owned, rareBoost), 0);
    for (const card of group.cards) odds.push({ card, chance: (group.weight / total) * (weightOf(card, owned, rareBoost) / inside) });
  }
  return odds;
}

/** Elige la carta de una victoria. `rng` devuelve valores en [0, 1). Aplica la garantía según el contador `pity`. */
export function rollDrop(catalog: readonly Card[], owned: OwnedCounts, pity: Pity, rng: () => number = Math.random): { readonly card: Card; readonly guaranteed: 'uncommon' | 'rare' | null; readonly chance: number } | null {
  const forcedRare = pity.rare >= DROP_CONFIG.pity.rareAfter;
  const forcedUncommon = !forcedRare && pity.uncommon >= DROP_CONFIG.pity.uncommonAfter;
  const tiers: readonly (readonly [number, 'rare' | 'uncommon' | null])[] = [
    [forcedRare ? 3 : forcedUncommon ? 2 : 1, forcedRare ? 'rare' : forcedUncommon ? 'uncommon' : null],
    [1, null],
  ];
  for (const [minCost, guaranteed] of tiers) {
    const odds = dropOdds(catalog, owned, minCost);
    if (odds.length === 0) continue;
    const sum = odds.reduce((total, entry) => total + entry.chance, 0);
    let target = rng() * sum;
    for (const entry of odds) {
      target -= entry.chance;
      if (target < 0) return { card: entry.card, guaranteed, chance: entry.chance / sum };
    }
    const last = odds[odds.length - 1];
    return { card: last.card, guaranteed, chance: last.chance / sum };
  }
  return null;
}

/** Contador de garantía tras una partida: suma los puntos de la partida y, si salió una carta de nivel alto, lo pone a cero. */
export function advancePity(pity: Pity, outcome: Outcome, dropped: Card | null): Pity {
  const { winPoints, lossPoints, drawPoints } = DROP_CONFIG.pity;
  const points = outcome === 'win' ? winPoints : outcome === 'loss' ? lossPoints : drawPoints;
  const uncommon = dropped !== null && dropped.cost >= 2 ? 0 : pity.uncommon + points;
  const rare = dropped !== null && dropped.cost >= 3 ? 0 : pity.rare + points;
  return { uncommon, rare };
}
