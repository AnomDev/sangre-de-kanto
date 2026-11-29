import { BOARD_COLS, BOARD_ROWS } from '../game/types.ts';
import type { Board } from '../game/types.ts';
import { posKey } from '../game/preview.ts';
import type { DuelEvent } from '../hooks/useDuel.ts';
import { canonicalCol } from './matchView.ts';
import type { Seat } from './seats.ts';
import type { LastMove } from './syncCodec.ts';

/**
 * Casillas que han cambiado entre dos tableros (dueño, peones, carta o bonus), para resaltarlas un momento tras una jugada.
 * Sin tablero anterior no hay nada que resaltar.
 */
export function changedCells(before: Board | null, after: Board): ReadonlySet<string> {
  const changed = new Set<string>();
  if (before === null) return changed;
  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      const a = before[row][col];
      const b = after[row][col];
      if (a.owner !== b.owner || a.pawns !== b.pawns || a.card?.id !== b.card?.id || (a.bonus ?? 0) !== (b.bonus ?? 0)) changed.add(posKey(row, col));
    }
  }
  return changed;
}

/**
 * Convierte la última jugada publicada (en coordenadas canónicas y con asientos P1/P2) en el evento que ve el jugador de `seat`:
 * «player» es P1 si la hizo él y AI si la hizo su rival, y la columna se pasa a la vista de ese jugador.
 */
export function eventFromLast(last: LastMove | null, seat: Seat): DuelEvent | null {
  if (last === null) return null;
  const player = last.seat === seat ? 'P1' : 'AI';
  const powerChanges = last.effects.map((effect) => ({ kind: effect.kind, card: { name: effect.name }, row: effect.row, col: canonicalCol(seat, effect.col), delta: effect.delta }));
  if (last.kind === 'pass') return { player, kind: 'pass' };
  return { player, kind: 'play', cardName: last.cardName ?? '', row: last.row ?? 0, col: canonicalCol(seat, last.col ?? 0), powerChanges, ...(last.evolvedInto === undefined ? {} : { evolvedInto: last.evolvedInto }) };
}

/** Casilla de la jugada (en la vista del jugador) para resaltarla junto a las que cambiaron. */
export function playedCell(last: LastMove | null, seat: Seat): string | null {
  if (last === null || last.kind !== 'play') return null;
  return posKey(last.row ?? 0, canonicalCol(seat, last.col ?? 0));
}
