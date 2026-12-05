import type { Ability, Card } from './types.ts';
import { patternFor } from './patterns.ts';
import { BABY_NUMBERS } from './pokedexData.ts';
import { t } from '../i18n/index.ts';

export { patternFor } from './patterns.ts';

/** Cuántos Pokémon hay: Kanto, Johto, Hoenn y Sinnoh (las cuatro primeras generaciones). */
export const POKEDEX_SIZE = 493;

export const officialArtworkUrl = (id: number | string): string =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;

/** Ruta base de la compilación (`/cartas/` en la web, `./` en Android; sin Vite, como en los tests, `/`). Siempre termina en `/`. */
const BASE_URL = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';

/**
 * Sprite de 96 px de un Pokémon. Va empaquetado con la app (`public/sprites/{id}.png`, unos 384 KB los 493; se bajan con `scripts/descargar-sprites.mjs`), así que se ve
 * sin conexión y sin depender de GitHub. Solo la ilustración grande (`officialArtworkUrl`, ~130 KB cada una) sigue viniendo de internet.
 */
export const spriteUrl = (id: number | string): string => `${BASE_URL}sprites/${id}.png`;

/** Extrae el id numérico de una carta Pokémon (su `id` es el número de la Pokédex como texto; la segunda copia de un mazo lleva `#2`). */
export function pokedexId(card: Pick<Card, 'id'>): number | null {
  const match = /^(\d{1,3})(?:#\d+)?$/.exec(card.id);
  return match === null ? null : Number(match[1]);
}

/** Lo único que se conserva de cada respuesta de la API: id, nombre, estadísticas base y tipos. */
export interface PokemonSummary {
  readonly id: number;
  readonly name: string;
  readonly stats: readonly { readonly base_stat: number; readonly stat: { readonly name: string } }[];
  readonly types: readonly { readonly slot: number; readonly type: { readonly name: string } }[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reduce la respuesta cruda de /pokemon/{id} a `PokemonSummary`. Construye un objeto nuevo copiando solo
 * `id`, `name`, `stats` y `types`: `moves`, `game_indices`, `past_abilities`, `held_items`,
 * `location_area_encounters`, `sprites` y el resto de campos pesados no se copian nunca. Lanza un Error
 * si la respuesta no tiene la forma esperada.
 */
export function summarizePokemon(raw: unknown): PokemonSummary {
  if (!isRecord(raw)) throw new Error(t('Respuesta de PokéAPI no válida'));
  const { id, name, stats, types } = raw;
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) throw new Error(t('Pokémon sin id válido'));
  if (typeof name !== 'string' || name === '') throw new Error(t('Pokémon {id} sin nombre', { id: id }));
  if (!Array.isArray(stats) || !Array.isArray(types) || types.length === 0) throw new Error(t('Pokémon {id} sin estadísticas o tipos', { id: id }));
  return {
    id,
    name,
    stats: stats.map((entry) => {
      const statName = isRecord(entry) && isRecord(entry.stat) ? entry.stat.name : undefined;
      const base = isRecord(entry) ? entry.base_stat : undefined;
      if (typeof statName !== 'string' || typeof base !== 'number' || !Number.isFinite(base)) throw new Error(t('Pokémon {id} con estadísticas no válidas', { id: id }));
      return { base_stat: base, stat: { name: statName } };
    }),
    types: types.map((entry, index) => {
      const typeName = isRecord(entry) && isRecord(entry.type) ? entry.type.name : undefined;
      const slot = isRecord(entry) && typeof entry.slot === 'number' ? entry.slot : index + 1;
      if (typeof typeName !== 'string') throw new Error(t('Pokémon {id} con tipos no válidos', { id: id }));
      return { slot, type: { name: typeName } };
    }),
  };
}

const STAT_NAMES = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'] as const;

function statsOf(summary: PokemonSummary): Record<(typeof STAT_NAMES)[number], number> {
  const result = { hp: 0, attack: 0, defense: 0, 'special-attack': 0, 'special-defense': 0, speed: 0 };
  for (const entry of summary.stats) if ((STAT_NAMES as readonly string[]).includes(entry.stat.name)) result[entry.stat.name as (typeof STAT_NAMES)[number]] = entry.base_stat;
  return result;
}

/** Suma de las 6 estadísticas base (BST). */
export const baseStatTotal = (summary: PokemonSummary): number => {
  const stats = statsOf(summary);
  return STAT_NAMES.reduce((total, name) => total + stats[name], 0);
};

/** Los bebés (Pichu, Munchlax...) cuestan siempre 1, aunque sus estadísticas den más: evolucionan hacia delante y empiezan baratos. */
const BABY: ReadonlySet<number> = new Set(BABY_NUMBERS);

/** Coste en peones: BST < 380 -> 1; BST < 495 -> 2; el resto -> 3. */
export const costFromBst = (bst: number): number => (bst < 380 ? 1 : bst < 495 ? 2 : 3);

/**
 * Coste fijado a mano por número de Pokédex (manda sobre `costFromBst`). Ditto (132) cuesta 2: con coste 1 y pudiendo copiar cualquier carta del tablero era de las mejores del
 * juego (+7 puntos de % de victoria sobre una carta media, medido en 18.000 pares de partidas); a coste 2 y limitado a su fila queda en la media.
 */
const COST_OVERRIDES: Readonly<Record<number, number>> = { 132: 2 };

/** Poder (1 a 8): el mayor entre ataque y ataque especial dividido entre 20. */
export const powerFromAttack = (attack: number, specialAttack: number): number => Math.min(8, Math.max(1, Math.round(Math.max(attack, specialAttack) / 20)));

/**
 * Poder fijado a mano por número de Pokédex (manda sobre `powerFromAttack`):
 * - Mewtwo (150): 11, la carta más fuerte del juego, a cambio del handicap de su habilidad (`BACKLASH` -1: tus cartas de las otras filas pierden poder al jugarla). Medido en
 *   12.000 partidas simuladas, con -2 solo compensaba el 4 % de las veces (menos que una carta normal de coste 3, un 13 %); con -1 compensa un 12 %, y un 54 % con pocas cartas propias.
 * - Mew (151): 3, porque su fuerza está en la habilidad (`BLESSING`: tus cartas de las otras filas ganan poder).
 * - Slaking (289): 5, lo mínimo que permite la regla de evoluciones (nunca peor que Vigoroth, 4). Su Furia (+1 por cada carta tuya que haya al jugarlo) es lo que pesa:
 *   con +2 y 5 cartas propias valía 15, más que Mewtwo; con +1 vale 10.
 * - Ho-Oh (250), Rayquaza (384) y Arceus (493): 11, como Mewtwo, cada uno con su handicap (`PHOENIX_PACT`, `CLEAR_SKY` y `RESET`).
 */
export const POWER_OVERRIDES: Readonly<Record<number, number>> = { 150: 11, 151: 3, 289: 5, 250: 11, 384: 11, 493: 11 };

/** Descripción breve del efecto de una habilidad, para mostrarla en la carta. */
export function describeAbility(ability: Ability): string {
  const { type, value } = ability;
  if (type === 'BUFF_ALLIES') return t('Al jugarla: +{value} de poder a tus cartas de su patrón.', { value: value });
  if (type === 'DEBUFF_ENEMIES') return t('Al jugarla: -{value} de poder a las cartas rivales de su patrón (a 0, se destruyen).', { value: value });
  if (type === 'ROW_COMMANDER') return t('Al jugarla: +{value} de poder a tus demás cartas de su fila.', { value: value });
  if (type === 'ROW_BLAST') return t('Al jugarla: -{value} de poder a todas las cartas rivales de su fila (a 0, se destruyen).', { value: value });
  if (type === 'GLOBAL_BUFF') return t('Al jugarla: +{value} de poder a todas tus demás cartas del tablero.', { value: value });
  if (type === 'GLOBAL_DEBUFF') return t('Al jugarla: -{value} de poder a todas las cartas rivales del tablero (a 0, se destruyen).', { value: value });
  if (type === 'SMITE') return t('Al jugarla: -{value} de poder a la carta rival más fuerte del tablero (a 0, se destruye).', { value: value });
  if (type === 'DRAIN') return t('Al jugarla: -{value} de poder a la carta rival más fuerte del tablero (a 0, se destruye) y ella gana +{value}.', { value: value });
  if (type === 'SELF_SURGE') return t('Al jugarla: gana +{value} de poder por cada otra carta tuya que haya en el tablero.', { value: value });
  if (type === 'BACKLASH') return t('Al jugarla: -{value} de poder a tus cartas de las otras filas (a 0, se destruyen). La fila de esta carta queda a salvo.', { value: value });
  if (type === 'BLESSING') return t('Al jugarla: +{value} de poder a tus cartas de las otras filas. La fila de esta carta no se mejora.', { value: value });
  if (type === 'CLEAR_SKY') return value === 1 ? t('Al jugarla: destruye tus demás cartas de la columna más cercana a ti (la primera que se rellena) y sus casillas vuelven a ti con 1 Pokéball.') : t('Al jugarla: destruye tus demás cartas de las {value} columnas más cercanas a ti (las primeras que se rellenan) y sus casillas vuelven a ti con 1 Pokéball.', { value: value });
  if (type === 'PHOENIX_PACT') return t('Al jugarla: destruye tu carta más fuerte del tablero y su casilla pasa a tu rival con 1 Pokéball.');
  if (type === 'RESET') return t('Al jugarla, si vas perdiendo alguna fila: destruye todas las cartas de coste {value} o más (tuyas y rivales) y ella queda con poder 4. Si no, conserva su poder.', { value: value });
  return t('Al jugarla: elige una carta de su misma fila (tuya o rival) y se transforma en ella, con {value} menos de poder.', { value: value });
}

/**
 * Habilidades a medida (por número de Pokédex) que sustituyen a las de `abilityFor`: las evoluciones finales de las líneas de tres etapas (sin contar al bebé),
 * los legendarios y singulares y Ditto. En Johto, Hoenn y Sinnoh también llevan una las cartas gordas de coste 3 y los finales fuertes de coste 2 (valor 1 o 2). Son las más potentes del juego. Siguen el patrón de Kanto: los iniciales y las bestias de combate golpean (`SMITE`,
 * `ROW_BLAST`), los de apoyo mejoran (`GLOBAL_BUFF`, `ROW_COMMANDER`) y los más oscuros roban (`DRAIN`) o debilitan (`GLOBAL_DEBUFF`); el valor sube con
 * el poder y la rareza (1 a 3 para las evoluciones, 2 a 4 para los legendarios).
 */
export const SIGNATURE_ABILITIES: Readonly<Record<number, Ability>> = {
  3: { type: 'GLOBAL_BUFF', value: 1 },
  6: { type: 'ROW_BLAST', value: 2 },
  9: { type: 'SMITE', value: 3 },
  12: { type: 'ROW_COMMANDER', value: 2 },
  15: { type: 'SMITE', value: 2 },
  18: { type: 'ROW_BLAST', value: 1 },
  31: { type: 'DRAIN', value: 2 },
  34: { type: 'SMITE', value: 3 },
  45: { type: 'GLOBAL_DEBUFF', value: 1 },
  62: { type: 'SELF_SURGE', value: 1 },
  65: { type: 'ROW_COMMANDER', value: 2 },
  68: { type: 'SELF_SURGE', value: 2 },
  71: { type: 'DRAIN', value: 2 },
  76: { type: 'GLOBAL_BUFF', value: 1 },
  94: { type: 'DRAIN', value: 3 },
  132: { type: 'TRANSFORM', value: 1 },
  144: { type: 'ROW_BLAST', value: 3 },
  145: { type: 'SMITE', value: 4 },
  146: { type: 'DRAIN', value: 4 },
  149: { type: 'ROW_COMMANDER', value: 3 },
  150: { type: 'BACKLASH', value: 1 },
  151: { type: 'BLESSING', value: 2 },
  // Johto: evoluciones finales
  154: { type: 'GLOBAL_BUFF', value: 1 },
  157: { type: 'ROW_BLAST', value: 2 },
  160: { type: 'SMITE', value: 3 },
  169: { type: 'DRAIN', value: 2 },
  181: { type: 'ROW_BLAST', value: 2 },
  182: { type: 'ROW_COMMANDER', value: 1 },
  186: { type: 'GLOBAL_DEBUFF', value: 1 },
  189: { type: 'ROW_COMMANDER', value: 1 },
  230: { type: 'SMITE', value: 3 },
  248: { type: 'DRAIN', value: 3 },
  // Johto: cartas gordas de coste 3 y finales de coste 2 que se quedaban sin habilidad
  166: { type: 'BUFF_ALLIES', value: 2 },
  168: { type: 'DEBUFF_ENEMIES', value: 1 },
  178: { type: 'ROW_COMMANDER', value: 1 },
  192: { type: 'BUFF_ALLIES', value: 2 },
  198: { type: 'DEBUFF_ENEMIES', value: 1 },
  205: { type: 'BUFF_ALLIES', value: 2 },
  208: { type: 'SMITE', value: 2 },
  210: { type: 'SELF_SURGE', value: 1 },
  212: { type: 'ROW_BLAST', value: 2 },
  213: { type: 'ROW_COMMANDER', value: 2 },
  214: { type: 'SELF_SURGE', value: 1 },
  215: { type: 'DEBUFF_ENEMIES', value: 1 },
  217: { type: 'SELF_SURGE', value: 1 },
  219: { type: 'DEBUFF_ENEMIES', value: 1 },
  224: { type: 'ROW_BLAST', value: 1 },
  229: { type: 'GLOBAL_DEBUFF', value: 1 },
  232: { type: 'ROW_BLAST', value: 1 },
  233: { type: 'GLOBAL_BUFF', value: 1 },
  // Smeargle: poder 1 y coste 1 era de las peores cartas (-2,3 puntos de % de victoria frente a una carta media; ver tests/_sim-smeargle.ts); con este Himno pasa a +1,8.
  235: { type: 'GLOBAL_BUFF', value: 1 },
  237: { type: 'SELF_SURGE', value: 1 },
  // Johto: legendarios y singulares
  243: { type: 'SMITE', value: 4 },
  244: { type: 'DRAIN', value: 4 },
  245: { type: 'ROW_BLAST', value: 3 },
  249: { type: 'GLOBAL_DEBUFF', value: 2 },
  250: { type: 'PHOENIX_PACT', value: 1 },
  251: { type: 'ROW_COMMANDER', value: 3 },
  // Hoenn: evoluciones finales
  254: { type: 'SELF_SURGE', value: 1 },
  257: { type: 'SELF_SURGE', value: 2 },
  260: { type: 'ROW_BLAST', value: 2 },
  267: { type: 'ROW_BLAST', value: 1 },
  269: { type: 'SMITE', value: 2 },
  272: { type: 'ROW_COMMANDER', value: 2 },
  275: { type: 'DRAIN', value: 2 },
  282: { type: 'ROW_COMMANDER', value: 2 },
  289: { type: 'SELF_SURGE', value: 1 },
  295: { type: 'ROW_BLAST', value: 1 },
  306: { type: 'GLOBAL_BUFF', value: 1 },
  330: { type: 'ROW_COMMANDER', value: 2 },
  365: { type: 'GLOBAL_DEBUFF', value: 1 },
  // Hoenn: cartas gordas de coste 3 y finales de coste 2 que se quedaban sin habilidad
  262: { type: 'SELF_SURGE', value: 1 },
  277: { type: 'ROW_BLAST', value: 1 },
  279: { type: 'ROW_BLAST', value: 1 },
  291: { type: 'SELF_SURGE', value: 1 },
  302: { type: 'DEBUFF_ENEMIES', value: 1 },
  310: { type: 'SELF_SURGE', value: 1 },
  319: { type: 'SMITE', value: 1 },
  323: { type: 'SMITE', value: 1 },
  326: { type: 'ROW_COMMANDER', value: 1 },
  332: { type: 'DEBUFF_ENEMIES', value: 1 },
  334: { type: 'ROW_COMMANDER', value: 1 },
  335: { type: 'SELF_SURGE', value: 1 },
  342: { type: 'SMITE', value: 1 },
  344: { type: 'DEBUFF_ENEMIES', value: 2 },
  346: { type: 'DRAIN', value: 2 },
  348: { type: 'ROW_BLAST', value: 2 },
  358: { type: 'ROW_COMMANDER', value: 1 },
  359: { type: 'DEBUFF_ENEMIES', value: 1 },
  362: { type: 'DEBUFF_ENEMIES', value: 1 },
  367: { type: 'SMITE', value: 1 },
  368: { type: 'ROW_COMMANDER', value: 1 },
  373: { type: 'ROW_COMMANDER', value: 3 },
  376: { type: 'DRAIN', value: 3 },
  // Hoenn: legendarios y singulares
  377: { type: 'SMITE', value: 3 },
  378: { type: 'ROW_BLAST', value: 3 },
  379: { type: 'GLOBAL_BUFF', value: 2 },
  380: { type: 'ROW_COMMANDER', value: 3 },
  381: { type: 'DRAIN', value: 3 },
  382: { type: 'GLOBAL_DEBUFF', value: 2 },
  383: { type: 'SMITE', value: 4 },
  384: { type: 'CLEAR_SKY', value: 3 },
  385: { type: 'GLOBAL_BUFF', value: 2 },
  386: { type: 'SELF_SURGE', value: 2 },
  // Sinnoh: evoluciones finales de las líneas de tres etapas
  389: { type: 'GLOBAL_BUFF', value: 1 },
  392: { type: 'SELF_SURGE', value: 2 },
  395: { type: 'SMITE', value: 2 },
  398: { type: 'ROW_COMMANDER', value: 1 },
  405: { type: 'ROW_BLAST', value: 2 },
  445: { type: 'SMITE', value: 3 },
  462: { type: 'GLOBAL_DEBUFF', value: 1 },
  464: { type: 'ROW_BLAST', value: 2 },
  473: { type: 'SELF_SURGE', value: 2 },
  474: { type: 'DRAIN', value: 2 },
  475: { type: 'SMITE', value: 2 },
  477: { type: 'DRAIN', value: 2 },
  // Sinnoh: cartas gordas de coste 3 y finales de coste 2 que se quedaban sin habilidad
  407: { type: 'GLOBAL_DEBUFF', value: 1 },
  414: { type: 'SELF_SURGE', value: 1 },
  416: { type: 'ROW_COMMANDER', value: 1 },
  419: { type: 'SELF_SURGE', value: 1 },
  424: { type: 'SELF_SURGE', value: 1 },
  430: { type: 'DEBUFF_ENEMIES', value: 2 },
  437: { type: 'ROW_COMMANDER', value: 1 },
  411: { type: 'ROW_COMMANDER', value: 1 },
  441: { type: 'ROW_COMMANDER', value: 1 },
  448: { type: 'ROW_COMMANDER', value: 2 },
  455: { type: 'SELF_SURGE', value: 1 },
  460: { type: 'ROW_COMMANDER', value: 1 },
  461: { type: 'SMITE', value: 2 },
  466: { type: 'ROW_BLAST', value: 2 },
  467: { type: 'SMITE', value: 2 },
  468: { type: 'GLOBAL_BUFF', value: 1 },
  469: { type: 'SELF_SURGE', value: 1 },
  470: { type: 'SELF_SURGE', value: 1 },
  471: { type: 'ROW_COMMANDER', value: 1 },
  472: { type: 'SELF_SURGE', value: 1 },
  476: { type: 'ROW_COMMANDER', value: 1 },
  479: { type: 'SELF_SURGE', value: 1 },
  // Sinnoh: legendarios y singulares
  480: { type: 'GLOBAL_BUFF', value: 2 },
  481: { type: 'ROW_COMMANDER', value: 2 },
  482: { type: 'SMITE', value: 3 },
  483: { type: 'SMITE', value: 4 },
  484: { type: 'ROW_BLAST', value: 3 },
  485: { type: 'DRAIN', value: 3 },
  486: { type: 'SELF_SURGE', value: 2 },
  487: { type: 'GLOBAL_DEBUFF', value: 2 },
  488: { type: 'ROW_COMMANDER', value: 3 },
  489: { type: 'GLOBAL_BUFF', value: 1 },
  490: { type: 'GLOBAL_BUFF', value: 2 },
  491: { type: 'DRAIN', value: 3 },
  492: { type: 'SELF_SURGE', value: 2 },
  493: { type: 'RESET', value: 2 },
};

/**
 * Habilidad especial según el tipo principal, el coste y los puntos de vida. Si se indica el número de Pokédex y tiene una habilidad
 * a medida (`SIGNATURE_ABILITIES`), esa gana sobre todo lo demás. Si no, las reglas se comprueban en este orden y gana la primera que se cumpla:
 * 1. poison o ghost con coste >= 2: DEBUFF_ENEMIES de 2 (3 si el coste es 3).
 * 2. hp base >= 95 con coste >= 2: BUFF_ALLIES de 2.
 * 3. psychic o dragon con coste 3: ROW_COMMANDER de 1.
 */
export function abilityFor(primaryType: string, cost: number, hp: number, pokedexNumber?: number): Ability | undefined {
  const signature = pokedexNumber === undefined ? undefined : SIGNATURE_ABILITIES[pokedexNumber];
  if (signature !== undefined) return signature;
  if ((primaryType === 'poison' || primaryType === 'ghost') && cost >= 2) return { type: 'DEBUFF_ENEMIES', value: cost === 3 ? 3 : 2 };
  if (hp >= 95 && cost >= 2) return { type: 'BUFF_ALLIES', value: 2 };
  if ((primaryType === 'psychic' || primaryType === 'dragon') && cost === 3) return { type: 'ROW_COMMANDER', value: 1 };
  return undefined;
}

const NAME_EXCEPTIONS: Readonly<Record<string, string>> = {
  'nidoran-f': 'Nidoran ♀',
  'nidoran-m': 'Nidoran ♂',
  'mr-mime': 'Mr. Mime',
  farfetchd: "Farfetch'd",
  'ho-oh': 'Ho-Oh',
  'deoxys-normal': 'Deoxys',
  'wormadam-plant': 'Wormadam',
  'giratina-altered': 'Giratina',
  'shaymin-land': 'Shaymin',
  'mime-jr': 'Mime Jr.',
  'porygon-z': 'Porygon-Z',
};

/** Nombre para mostrar: capitalizado y con las excepciones de las cuatro primeras generaciones. */
export function displayName(apiName: string): string {
  const exception = NAME_EXCEPTIONS[apiName];
  if (exception !== undefined) return exception;
  return apiName
    .split('-')
    .map((word) => (word === '' ? word : word[0].toUpperCase() + word.slice(1)))
    .join(' ');
}

/** Convierte un Pokémon en una carta ligera `{ id, name, primaryType, cost, power, influencePattern, ability, imageUrl }`. */
export function pokemonToCard(summary: PokemonSummary): Card {
  const stats = statsOf(summary);
  const primary = [...summary.types].sort((a, b) => a.slot - b.slot)[0].type.name;
  const cost = COST_OVERRIDES[summary.id] ?? (BABY.has(summary.id) ? 1 : costFromBst(baseStatTotal(summary)));
  const ability = abilityFor(primary, cost, stats.hp, summary.id);
  return {
    id: String(summary.id),
    name: displayName(summary.name),
    primaryType: primary,
    cost,
    power: POWER_OVERRIDES[summary.id] ?? powerFromAttack(stats.attack, stats['special-attack']),
    influencePattern: patternFor(primary, cost, summary.id),
    ...(ability === undefined ? {} : { ability }),
    imageUrl: officialArtworkUrl(summary.id),
  };
}

/** Composición de cada mazo de partida: curva equilibrada de 15 cartas. */
export const DECK_COMPOSITION: Readonly<Record<number, number>> = { 1: 7, 2: 5, 3: 3 };
export const DECK_SIZE = 15;

/**
 * Peso de Porygon al armar un mazo (1 = como cualquier otra carta de su coste). Con 151 cartas bastaba un 3 para que saliera en uno de cada cuatro mazos;
 * con 493 hay muchas más cartas de coste 2 entre las que repartir y hace falta un 10 para mantener esa misma presencia (~24 % de los mazos, ~8 % de las manos iniciales).
 */
export const PORYGON_WEIGHT = 10;

/**
 * Peso de cada carta al armar un mazo (por número de Pokédex; las que no figuran pesan 1). Un peso de N hace que una carta salga
 * N veces más a menudo que una normal de su mismo coste, sin garantizarla nunca: sigue dependiendo del azar.
 * Porygon (137) tiene un cariño especial.
 */
export const DECK_WEIGHTS: Readonly<Record<string, number>> = { '137': PORYGON_WEIGHT };

/**
 * Mazo aleatorio de 15 cartas sin repetidas: 7 de coste 1, 5 de coste 2 y 3 de coste 3. Dentro de cada coste las cartas se sacan al azar
 * con su peso (`DECK_WEIGHTS`). `rng` debe devolver valores en [0, 1). Lanza un Error si la colección no tiene cartas suficientes de un coste.
 */
export function buildPokemonDeck(collection: readonly Card[], rng: () => number = Math.random, weights: Readonly<Record<string, number>> = DECK_WEIGHTS): Card[] {
  const deck: Card[] = [];
  for (const [costText, amount] of Object.entries(DECK_COMPOSITION)) {
    const pool = collection.filter((card) => card.cost === Number(costText));
    if (pool.length < amount) throw new Error(t('La colección solo tiene {length} cartas de coste {costText} y se necesitan {amount}', { length: pool.length, costText: costText, amount: amount }));
    for (let picked = 0; picked < amount; picked++) {
      const weightOf = (card: Card): number => Math.max(0, weights[card.id] ?? 1);
      let target = rng() * pool.reduce((sum, card) => sum + weightOf(card), 0);
      let index = pool.length - 1;
      for (let candidate = 0; candidate < pool.length; candidate++) {
        target -= weightOf(pool[candidate]);
        if (target < 0) { index = candidate; break; }
      }
      deck.push(pool.splice(index, 1)[0]);
    }
  }
  return deck;
}
