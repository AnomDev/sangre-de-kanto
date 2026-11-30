import { BOARD_COLS, BOARD_ROWS } from './types.ts';
import type { Card, Evolution, GameState, PlayerId, Position } from './types.ts';
import { TYPE_ADVANTAGE_CAP, TYPE_AFFINITY_CAP, TYPE_DISADVANTAGE_CAP, typeBreakdown, typeLabel } from './elements.ts';
import { getInfluenceCells, getPlacementError, previewPlay } from './gameEngine.ts';
import { joinList, t } from '../i18n/index.ts';

/**
 * - conquer: casilla neutral que pasa a ser tuya con 1 peón.
 * - reinforce: casilla tuya que sube un peón.
 * - steal: casilla rival que cambia de dueño conservando sus peones.
 * - buff: carta aliada que gana poder por la habilidad.
 * - debuff: carta rival que pierde poder por la habilidad (sigue en el tablero).
 * - destroy: carta rival que se destruye; su casilla vuelve a su dueño con 1 peón.
 * - none: el patrón llega, pero no cambia nada (hay una carta o ya tiene el máximo de peones).
 */
export type EffectKind = 'conquer' | 'reinforce' | 'steal' | 'buff' | 'debuff' | 'destroy' | 'none';

export interface TileEffect {
  readonly kind: EffectKind;
  readonly pawnsAfter: number;
  /** Variación de poder de la carta de la casilla (solo en buff, debuff y destroy). */
  readonly powerDelta?: number;
  /** Poder efectivo de la carta tras el efecto (solo en buff y debuff). */
  readonly powerAfter?: number;
}

/** Cambio del modificador de tipo de una carta de la fila por esta jugada (la carta jugada cuenta desde 0). */
export interface TypeShift {
  readonly before: number;
  readonly after: number;
  readonly name: string;
  readonly owner: PlayerId;
}

export interface TacticalPreview {
  readonly target: Position;
  readonly effects: ReadonlyMap<string, TileEffect>;
  /** Cartas cuyo poder por tipos cambia con esta jugada (incluida la propia carta si tiene ventaja, desventaja o afinidad). */
  readonly typeShifts: ReadonlyMap<string, TypeShift>;
  /** Resumen de una línea de lo que ocurre con los tipos al jugar aquí; null si no pasa nada. */
  readonly typeNote: string | null;
  /** Presente si jugar aquí evoluciona la carta que ya hay en la casilla. */
  readonly evolution: Evolution | null;
  /** La carta que quedaría en la casilla (la de la mano, o en lo que se transforma Ditto). */
  readonly placed: Card | null;
}

const signedValue = (value: number): string => (value > 0 ? `+${value}` : String(value));

function joinNames(names: readonly string[]): string {
  return joinList(names);
}

export const posKey = (row: number, col: number): string => `${row},${col}`;

/** Casillas donde el jugador en turno puede colocar esa carta (vacías, suyas y con peones >= coste). */
export function getValidCells(state: GameState, cardId: string): ReadonlySet<string> {
  const valid = new Set<string>();
  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      if (getPlacementError(state, cardId, row, col) === null) valid.add(posKey(row, col));
    }
  }
  return valid;
}

/** Qué pasaría en cada casilla alcanzada si se jugara `cardId` en (row, col) (y, con Ditto, transformándose en la carta de `copy`). Null si la jugada no es legal. */
export function getTacticalPreview(state: GameState, cardId: string, row: number, col: number, copy?: Position, into?: string): TacticalPreview | null {
  const result = previewPlay(state, cardId, row, col, copy, into);
  if (!result.ok) return null;
  const card = state.hands[state.current].find((item) => item.id === cardId);
  if (card === undefined) return null;
  const effects = new Map<string, TileEffect>();
  const placed = result.board[row][col].card;
  for (const cell of getInfluenceCells((placed ?? card).influencePattern, row, col, state.current)) {
    effects.set(posKey(cell.row, cell.col), { kind: 'none', pawnsAfter: state.board[cell.row][cell.col].pawns });
  }
  for (const change of result.changes) {
    const kind: EffectKind = change.before.owner === null ? 'conquer' : change.before.owner === state.current ? 'reinforce' : 'steal';
    effects.set(posKey(change.row, change.col), { kind, pawnsAfter: change.after.pawns });
  }
  for (const change of result.powerChanges) {
    effects.set(posKey(change.row, change.col), {
      kind: change.kind,
      pawnsAfter: result.board[change.row][change.col].pawns,
      powerDelta: change.delta,
      powerAfter: change.after,
    });
  }
  const typeShifts = new Map<string, TypeShift>();
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const after = result.board[r][c];
      if (after.card === null || after.owner === null) continue;
      const before = state.board[r][c].card === null ? 0 : typeBreakdown(state.board, r, c).delta;
      const now = typeBreakdown(result.board, r, c).delta;
      if (now !== before) typeShifts.set(posKey(r, c), { before, after: now, name: after.card.name, owner: after.owner });
    }
  }
  return { target: { row, col }, effects, typeShifts, typeNote: describeTypeNote(result.board, row, col), evolution: result.evolution ?? null, placed };
}

function describeTypeNote(board: GameState['board'], row: number, col: number): string | null {
  const placed = board[row][col].card;
  if (placed === null || placed.primaryType === undefined) return null;
  const breakdown = typeBreakdown(board, row, col);
  const names = (positions: readonly Position[]): string => joinNames(positions.map((position) => board[position.row][position.col].card?.name ?? ''));
  const parts: string[] = [];
  if (breakdown.advantage.length > 0) parts.push(t('gana a {v1} ({v2})', { v1: names(breakdown.advantage), v2: signedValue(Math.min(breakdown.advantage.length, TYPE_ADVANTAGE_CAP)) }));
  if (breakdown.disadvantage.length > 0) parts.push(t('pierde contra {v1} ({v2})', { v1: names(breakdown.disadvantage), v2: signedValue(-Math.min(breakdown.disadvantage.length, TYPE_DISADVANTAGE_CAP)) }));
  if (breakdown.allies.length > 0) parts.push(t('afinidad con {v1} ({v2})', { v1: names(breakdown.allies), v2: signedValue(Math.min(breakdown.allies.length, TYPE_AFFINITY_CAP)) }));
  if (parts.length === 0) return null;
  return t('Tipo {v1}: {v2} → {v3} de poder en esta fila.', { v1: typeLabel(placed.primaryType), v2: parts.join(', '), v3: signedValue(breakdown.delta) });
}
