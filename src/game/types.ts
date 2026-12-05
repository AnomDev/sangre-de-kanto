export const BOARD_ROWS = 3;
export const BOARD_COLS = 5;
export const MAX_PAWNS = 3;
export const MIN_COST = 1;
export const MAX_COST = 3;
export const PASSES_TO_END = 2;
export const INITIAL_HAND_SIZE = 5;

export const PLAYERS = ['P1', 'AI'] as const;
export type PlayerId = (typeof PLAYERS)[number];

/** Coordenada relativa [dRow, dCol] vista desde el jugador 1 (que ataca hacia la derecha). */
export type Offset = readonly [dRow: number, dCol: number];

/**
 * Habilidades que se ejecutan al colocar la carta (`onPlay`), después de resolver su influencia:
 * - BUFF_ALLIES: suma `value` de poder a las cartas aliadas situadas en las casillas de su patrón.
 * - DEBUFF_ENEMIES: resta `value` de poder a las cartas rivales de su patrón; si llegan a 0 o menos se destruyen.
 * - ROW_COMMANDER: suma `value` de poder a todas las demás cartas aliadas de su misma fila.
 * - ROW_BLAST: resta `value` de poder a todas las cartas rivales de su fila, estén donde estén (a 0 o menos se destruyen).
 * - GLOBAL_BUFF: suma `value` de poder a todas tus demás cartas del tablero.
 * - GLOBAL_DEBUFF: resta `value` de poder a todas las cartas rivales del tablero (a 0 o menos se destruyen).
 * - SMITE: resta `value` de poder a la carta rival más fuerte del tablero (a 0 o menos se destruye).
 * - DRAIN: como SMITE, y la propia carta gana `value` de poder.
 * - SELF_SURGE: la propia carta gana `value` de poder por cada otra carta tuya que haya en el tablero.
 * - BACKLASH: resta `value` de poder a tus propias cartas de las demás filas (la fila de la carta queda a salvo); a 0 o menos se destruyen. Es un handicap: Mewtwo.
 * - BLESSING: suma `value` de poder a tus propias cartas de las demás filas (la fila de la carta queda sin mejora). Es el espejo de BACKLASH: Mew.
 * - CLEAR_SKY: destruye tus propias cartas de las `value` columnas más cercanas a ti (la de más a la izquierda para el jugador, la de más a la derecha para el rival), sin contar a la propia carta; sus casillas vuelven a ti con 1 peón. Es un handicap: Rayquaza.
 * - PHOENIX_PACT: destruye tu carta más fuerte del tablero (sin contar a esta) y su casilla pasa al rival con 1 peón. `value` no se usa. Es un handicap: Ho-Oh.
 * - RESET: si al jugarla vas perdiendo alguna fila, destruye todas las cartas de coste >= `value` (tuyas y rivales, menos ella) y ella queda con poder 4. Si no, no hace nada y conserva su poder. Es un handicap condicional: Arceus.
 * - TRANSFORM: Ditto. Al jugarla se elige una carta de su misma fila y se transforma en ella (con `value` menos de poder, mínimo 1).
 */
export const ABILITY_TYPES = ['BUFF_ALLIES', 'DEBUFF_ENEMIES', 'ROW_COMMANDER', 'ROW_BLAST', 'GLOBAL_BUFF', 'GLOBAL_DEBUFF', 'SMITE', 'DRAIN', 'SELF_SURGE', 'TRANSFORM', 'BACKLASH', 'BLESSING', 'CLEAR_SKY', 'PHOENIX_PACT', 'RESET'] as const;
export type AbilityType = (typeof ABILITY_TYPES)[number];

export interface Ability {
  readonly type: AbilityType;
  readonly value: number;
}

export interface Card {
  readonly id: string;
  readonly name: string;
  readonly cost: number;
  readonly power: number;
  readonly influencePattern: readonly Offset[];
  readonly description?: string;
  readonly ability?: Ability;
  /** Tipo principal (Pokémon); colorea el marco de la carta. */
  readonly primaryType?: string;
  /** Ilustración de la carta. */
  readonly imageUrl?: string;
  /** Solo en una carta que ha sido Ditto: el nombre del Pokémon en el que se transformó. */
  readonly copyOf?: string;
  /** Solo en una carta que ha sido Ditto: el número de Pokédex del Pokémon en el que se transformó (para mostrar su ilustración). */
  readonly copyId?: string;
}

export interface Cell {
  readonly owner: PlayerId | null;
  readonly pawns: number;
  readonly card: Card | null;
  /** Modificador de poder acumulado por habilidades (solo en casillas con carta; ausente equivale a 0). */
  readonly bonus?: number;
}

export type Board = readonly (readonly Cell[])[];

export interface Position {
  readonly row: number;
  readonly col: number;
}

export interface Move extends Position {
  readonly cardId: string;
  /** Solo con Ditto: la carta del tablero (suya o rival) en la que se transforma. Sin ella, se juega como Ditto. */
  readonly copy?: Position;
  /** Solo al evolucionar un Pokémon con varias formas posibles: el número de Pokédex (como texto) de la que se elige. Sin él, la primera. */
  readonly into?: string;
}

export interface CellChange extends Position {
  readonly before: Cell;
  readonly after: Cell;
}

export type PowerChangeKind = 'buff' | 'debuff' | 'destroy';

/** Efecto de una habilidad sobre una carta ya colocada. */
export interface PowerChange extends Position {
  readonly kind: PowerChangeKind;
  /** Variación aplicada al poder (positiva en un buff, negativa en un debuff o una destrucción). */
  readonly delta: number;
  readonly before: number;
  /** Poder resultante; en una destrucción es <= 0. */
  readonly after: number;
  readonly card: Card;
  readonly owner: PlayerId;
}

/** Una carta que evoluciona al jugar otra copia encima: la que había en el tablero y la forma evolucionada que la sustituye. */
export interface Evolution {
  readonly from: Card;
  readonly to: Card;
}

export type GameStatus = 'playing' | 'finished';

export interface GameState {
  readonly board: Board;
  readonly hands: Readonly<Record<PlayerId, readonly Card[]>>;
  /** Cartas por robar de cada jugador; la primera de la lista es la siguiente en robarse. */
  readonly decks: Readonly<Record<PlayerId, readonly Card[]>>;
  readonly current: PlayerId;
  readonly consecutivePasses: number;
  readonly status: GameStatus;
  readonly turn: number;
}

export type EngineErrorCode =
  | 'GAME_OVER'
  | 'CARD_NOT_IN_HAND'
  | 'OUT_OF_BOUNDS'
  | 'CELL_OCCUPIED'
  | 'NOT_OWNER'
  | 'NOT_ENOUGH_PAWNS'
  | 'INVALID_COPY'
  | 'INVALID_EVOLUTION'
  | 'EVOLUTION_BLOCKED';

export type ActionResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly changes: readonly CellChange[];
      /** Efectos de la habilidad de la carta jugada sobre otras cartas (vacío si no tiene o no afectó a nadie). */
      readonly powerChanges: readonly PowerChange[];
      /** Carta que roba el jugador al que le toca ahora (null si su mazo está vacío o la partida terminó). */
      readonly drawn: Card | null;
      /** Presente solo si la jugada fue una evolución. */
      readonly evolution?: Evolution;
    }
  | { readonly ok: false; readonly error: EngineErrorCode };

export type PreviewResult =
  | { readonly ok: true; readonly board: Board; readonly changes: readonly CellChange[]; readonly powerChanges: readonly PowerChange[]; readonly evolution?: Evolution }
  | { readonly ok: false; readonly error: EngineErrorCode };

export interface RowScore {
  readonly row: number;
  readonly P1: number;
  readonly AI: number;
  readonly winner: PlayerId | null;
  /** Puntos que esta fila suma al marcador global (el poder del ganador; 0 si hay empate). */
  readonly points: number;
}

export interface Score {
  readonly rows: readonly RowScore[];
  readonly totals: Readonly<Record<PlayerId, number>>;
}

export interface GameOptions {
  readonly hands?: Partial<Record<PlayerId, readonly Card[]>>;
  readonly firstPlayer?: PlayerId;
}

export interface MatchOptions {
  /** Mazo del que se saca una copia barajada por jugador. Por defecto, el mazo básico (`CARD_LIBRARY`). */
  readonly deck?: readonly Card[];
  /** Mazo propio de cada jugador; tiene prioridad sobre `deck` para el jugador indicado. */
  readonly decks?: Partial<Record<PlayerId, readonly Card[]>>;
  readonly firstPlayer?: PlayerId;
  readonly handSize?: number;
  /** Generador en [0, 1) para barajar; inyectable para partidas reproducibles. Por defecto Math.random. */
  readonly rng?: () => number;
}
