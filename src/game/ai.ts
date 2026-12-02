import { getLegalMoves, previewPlay, scoreBoard } from './gameEngine.ts';
import type { GameState, Move, PlayerId, Position, RowScore } from './types.ts';

/** Pesos de la evaluación heurística. */
export const AI_WEIGHTS = {
  /** Por cada casilla neutral conquistada. */
  conquer: 10,
  /** Por cada casilla robada al rival. */
  steal: 20,
  /** Por cada nivel de peón ganado en casillas propias. */
  pawn: 5,
  /** Por cada punto de poder neto ganado en la fila donde se juega (incluye buffs y debuffs). */
  power: 3,
  /** Si la jugada pasa a ir ganando una fila que se estaba perdiendo o empatando. */
  rowFlipBonus: 15,
} as const;

/**
 * Si la mejor jugada vale menos que esto, la IA pasa turno. Una carta de poder 1 sin ningún otro efecto vale 3 puntos,
 * así que 4 solo descarta jugadas casi inútiles. Medido en 400 partidas por umbral: de 1 a 7 rinde igual y a partir de
 * ~16 la IA empeora (88,5 % frente a 90,8 % contra un jugador aleatorio) porque deja de colocar cartas útiles.
 */
export const AI_PASS_THRESHOLD = 4;

export interface MoveEvaluation {
  readonly move: Move;
  readonly score: number;
  readonly breakdown: {
    readonly conquered: number;
    readonly stolen: number;
    readonly pawnLevels: number;
    readonly netPower: number;
    readonly flippedRows: number;
    /** Poder que la jugada le quita a sus propias cartas (solo Mewtwo): una carta destruida cuenta con todo su poder. */
    readonly selfHarm: number;
    /** Filas que iba ganando y la jugada le hace perder o empatar (solo puede pasar por el handicap de Mewtwo). */
    readonly lostRows: number;
  };
}

function rowDiff(row: RowScore, player: PlayerId): number {
  return player === 'P1' ? row.P1 - row.AI : row.AI - row.P1;
}

/** Filas que la jugada toca: la de la carta y las de las casillas o cartas que afecta. */
function touchedRows(position: Position, extra: readonly Position[]): Set<number> {
  return new Set([position.row, ...extra.map((cell) => cell.row)]);
}

/**
 * Puntuación de una jugada concreta simulando el estado resultante (`previewPlay` trabaja sobre una copia):
 * +10 por casilla neutral conquistada, +20 por casilla robada, +5 por nivel de peón ganado en casillas propias,
 * +3 por punto de poder neto ganado en la fila de la carta y +15 por cada fila que pasa de perderse o empatarse a ganarse.
 * Lo único que puede hacerle daño a la propia IA es Mewtwo (`BACKLASH`): por eso resta 3 por cada punto de poder que pierdan sus cartas y 15 por cada fila que
 * iba ganando y deja de ganar.
 *
 * El poder neto es la ventaja de la IA sobre el rival en esa fila después de la jugada menos la de antes, de modo que
 * un buff aliado o un debuff al rival cuentan igual que el poder de la propia carta. Las demás filas afectadas por
 * una habilidad solo cuentan para el bonus de cambio de fila.
 */
export function evaluateMove(state: GameState, move: Move): MoveEvaluation | null {
  const preview = previewPlay(state, move.cardId, move.row, move.col, move.copy, move.into);
  if (!preview.ok) return null;
  const player = state.current;
  let conquered = 0;
  let stolen = 0;
  let pawnLevels = 0;
  for (const change of preview.changes) {
    if (change.before.owner === null) conquered++;
    else if (change.before.owner !== player) stolen++;
    else pawnLevels += change.after.pawns - change.before.pawns;
  }
  const before = scoreBoard(state.board).rows;
  const after = scoreBoard(preview.board).rows;
  const rows = touchedRows(move, [...preview.changes, ...preview.powerChanges]);
  const netPower = rowDiff(after[move.row], player) - rowDiff(before[move.row], player);
  let flippedRows = 0;
  for (const row of rows) if (rowDiff(before[row], player) <= 0 && rowDiff(after[row], player) > 0) flippedRows++;
  let selfHarm = 0;
  for (const change of preview.powerChanges) if (change.owner === player && change.delta < 0) selfHarm += change.kind === 'destroy' ? change.before : -change.delta;
  let lostRows = 0;
  for (let row = 0; row < before.length; row++) if (rowDiff(before[row], player) > 0 && rowDiff(after[row], player) <= 0) lostRows++;
  const score =
    conquered * AI_WEIGHTS.conquer +
    stolen * AI_WEIGHTS.steal +
    pawnLevels * AI_WEIGHTS.pawn +
    netPower * AI_WEIGHTS.power +
    flippedRows * AI_WEIGHTS.rowFlipBonus -
    selfHarm * AI_WEIGHTS.power -
    lostRows * AI_WEIGHTS.rowFlipBonus;
  return { move, score, breakdown: { conquered, stolen, pawnLevels, netPower, flippedRows, selfHarm, lostRows } };
}

/** Evalúa todas las jugadas legales (carta de la mano + casilla válida) ordenadas de mejor a peor. */
export function evaluateMoves(state: GameState): MoveEvaluation[] {
  const evaluations: MoveEvaluation[] = [];
  for (const move of getLegalMoves(state)) {
    const evaluation = evaluateMove(state, move);
    if (evaluation !== null) evaluations.push(evaluation);
  }
  return evaluations.sort((a, b) => b.score - a.score);
}

/**
 * Elige la mejor jugada del jugador en turno o null si debe pasar (sin jugadas legales o con la mejor por debajo
 * del umbral). Los empates se resuelven por orden de mano y de casilla, así que la elección es determinista.
 */
export function chooseBestMove(state: GameState, threshold: number = AI_PASS_THRESHOLD): Move | null {
  const best = evaluateMoves(state)[0];
  return best === undefined || best.score < threshold ? null : best.move;
}

/**
 * Jugada de una IA que se equivoca: con probabilidad `mistakeRate` juega una jugada legal al azar (o pasa si no tiene ninguna) y, el resto de las
 * veces, la mejor (`chooseBestMove`). Con 0 es exactamente `chooseBestMove`. `rng` devuelve valores en [0, 1).
 */
export function chooseMoveWithMistakes(state: GameState, mistakeRate: number, rng: () => number = Math.random): Move | null {
  if (mistakeRate > 0 && rng() < mistakeRate) {
    const legal = getLegalMoves(state);
    return legal.length === 0 ? null : legal[Math.min(legal.length - 1, Math.floor(rng() * legal.length))];
  }
  return chooseBestMove(state);
}

/** IA de la fase 2, conservada como referencia: primera jugada legal o pasar. */
export function chooseFirstValidMove(state: GameState): Move | null {
  return getLegalMoves(state)[0] ?? null;
}
