import { BOARD_COLS } from './types.ts';
import type { Board, Position } from './types.ts';
import { t } from '../i18n/index.ts';

/**
 * Ventajas de tipo: tipo atacante -> tipos a los que gana (solo «supereficaz», según la tabla de los juegos).
 * Los tipos que no figuran como atacantes (volador, hada) también están para que ninguna carta quede sin tabla.
 */
export const TYPE_BEATS: Readonly<Record<string, readonly string[]>> = {
  normal: [],
  fire: ['grass', 'ice', 'bug', 'steel'],
  water: ['fire', 'ground', 'rock'],
  electric: ['water', 'flying'],
  grass: ['water', 'ground', 'rock'],
  ice: ['grass', 'ground', 'flying', 'dragon'],
  fighting: ['normal', 'ice', 'rock', 'dark', 'steel'],
  poison: ['grass', 'fairy'],
  ground: ['fire', 'electric', 'poison', 'rock', 'steel'],
  flying: ['grass', 'fighting', 'bug'],
  psychic: ['fighting', 'poison'],
  bug: ['grass', 'psychic', 'dark'],
  rock: ['fire', 'ice', 'flying', 'bug'],
  ghost: ['psychic', 'ghost'],
  dragon: ['dragon'],
  fairy: ['fighting', 'dragon', 'dark'],
  steel: ['ice', 'rock', 'fairy'],
  dark: ['psychic', 'ghost'],
};

export const TYPE_LABELS: Readonly<Record<string, string>> = {
  get normal() { return t('Normal'); },
  get fire() { return t('Fuego'); },
  get water() { return t('Agua'); },
  get electric() { return t('Eléctrico'); },
  get grass() { return t('Planta'); },
  get ice() { return t('Hielo'); },
  get fighting() { return t('Lucha'); },
  get poison() { return t('Veneno'); },
  get ground() { return t('Tierra'); },
  get flying() { return t('Volador'); },
  get psychic() { return t('Psíquico'); },
  get bug() { return t('Bicho'); },
  get rock() { return t('Roca'); },
  get ghost() { return t('Fantasma'); },
  get dragon() { return t('Dragón'); },
  get fairy() { return t('Hada'); },
  get steel() { return t('Acero'); },
  get dark() { return t('Siniestro'); },
};

/** Máximo de rivales que cuentan a favor, en contra y de aliadas del mismo tipo que cuentan por afinidad. */
export const TYPE_ADVANTAGE_CAP = 2;
export const TYPE_DISADVANTAGE_CAP = 2;
export const TYPE_AFFINITY_CAP = 2;

export const typeLabel = (type: string | undefined): string => (type === undefined ? '' : (TYPE_LABELS[type] ?? type));

/** `attacker` tiene ventaja sobre `defender`. Si se ganan mutuamente (fantasma contra fantasma, dragón contra dragón) se anulan. */
export function beats(attacker: string | undefined, defender: string | undefined): boolean {
  if (attacker === undefined || defender === undefined) return false;
  return (TYPE_BEATS[attacker]?.includes(defender) ?? false) && !(TYPE_BEATS[defender]?.includes(attacker) ?? false);
}

/** Tipos a los que `type` gana. */
export const strongAgainst = (type: string): string[] => (TYPE_BEATS[type] ?? []).filter((other) => beats(type, other));

/** Tipos que ganan a `type`. */
export const weakAgainst = (type: string): string[] => Object.keys(TYPE_BEATS).filter((other) => beats(other, type));

export interface TypeBreakdown {
  /** Cartas rivales de la fila a las que esta carta gana. */
  readonly advantage: readonly Position[];
  /** Cartas rivales de la fila que ganan a esta carta. */
  readonly disadvantage: readonly Position[];
  /** Otras cartas aliadas del mismo tipo en la fila. */
  readonly allies: readonly Position[];
  /** Modificación de poder resultante: ventajas - desventajas + afinidad, con sus máximos. */
  readonly delta: number;
}

const NONE: TypeBreakdown = { advantage: [], disadvantage: [], allies: [], delta: 0 };

/**
 * Modificación de poder por tipos de la carta de (row, col), calculada con las demás cartas de SU FILA. No se guarda en el tablero:
 * se recalcula siempre, así que desaparece si la carta que la causaba se destruye. Las cartas sin tipo o las casillas sin carta no cambian.
 */
export function typeBreakdown(board: Board, row: number, col: number): TypeBreakdown {
  const cell = board[row]?.[col];
  if (cell === undefined || cell.card === null || cell.owner === null) return NONE;
  const type = cell.card.primaryType;
  if (type === undefined) return NONE;
  const advantage: Position[] = [];
  const disadvantage: Position[] = [];
  const allies: Position[] = [];
  for (let other = 0; other < BOARD_COLS; other++) {
    if (other === col) continue;
    const next = board[row][other];
    if (next.card === null || next.owner === null || next.card.primaryType === undefined) continue;
    if (next.owner === cell.owner) {
      if (next.card.primaryType === type) allies.push({ row, col: other });
    } else if (beats(type, next.card.primaryType)) advantage.push({ row, col: other });
    else if (beats(next.card.primaryType, type)) disadvantage.push({ row, col: other });
  }
  const delta = Math.min(advantage.length, TYPE_ADVANTAGE_CAP) - Math.min(disadvantage.length, TYPE_DISADVANTAGE_CAP) + Math.min(allies.length, TYPE_AFFINITY_CAP);
  return { advantage, disadvantage, allies, delta };
}
