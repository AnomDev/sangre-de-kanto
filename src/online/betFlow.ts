import { boundPicks } from '../game/bets.ts';
import type { Bet } from '../game/bets.ts';
import type { PlayerId } from '../game/types.ts';
import type { BetInfo } from './lobbyModel.ts';

/** Resultado de la partida para quien la mira: ganó, perdió, empató o aún no hay resultado. */
export type BetOutcome = 'won' | 'lost' | 'draw' | 'open';

/**
 * Qué fase de la apuesta toca:
 * - none: la sala no tiene apuesta; undecided: la partida sigue; draw: empate, nadie paga;
 * - choose: has ganado y debes elegir cartas del rival; waiting: has perdido y el rival está eligiendo;
 * - done: ya se eligieron las cartas.
 */
export type BetPhase = 'none' | 'undecided' | 'draw' | 'choose' | 'waiting' | 'done';

export interface BetFlowInput {
  readonly bet: Bet;
  readonly playerId: string;
  readonly rivalId: string | null;
  /** Ganador de la partida en la vista del jugador: 'P1' es él mismo, 'AI' su rival. Null mientras se juega. */
  readonly gameWinner: PlayerId | 'draw' | null;
  readonly info: BetInfo | null;
}

/** Quién ha ganado. Un abandono manda sobre el tablero: quien abandona (o a quien se le reclamó la victoria) pierde. */
export function betOutcome({ playerId, rivalId, gameWinner, info }: BetFlowInput): BetOutcome {
  if (info !== null && info.forfeit !== null) {
    if (info.forfeit === playerId) return 'lost';
    if (rivalId !== null && info.forfeit === rivalId) return 'won';
  }
  if (gameWinner === 'P1') return 'won';
  if (gameWinner === 'AI') return 'lost';
  if (gameWinner === 'draw') return 'draw';
  return 'open';
}

export function betPhase(input: BetFlowInput): BetPhase {
  if (input.bet === 0) return 'none';
  const outcome = betOutcome(input);
  if (outcome === 'open') return 'undecided';
  if (outcome === 'draw') return 'draw';
  if (input.info !== null && input.info.settlement !== null) return 'done';
  return outcome === 'won' ? 'choose' : 'waiting';
}

export type DebtAction =
  | { readonly kind: 'clear' }
  | { readonly kind: 'pay'; readonly picks: Readonly<Record<string, number>> }
  | { readonly kind: 'keep' };

/**
 * Qué hacer con una deuda anotada de una sala, mirando cómo está ahora: si la sala desapareció, o la elección es mía (soy el ganador), se olvida;
 * si otro eligió cartas, se paga; si aún nadie eligió, se sigue esperando.
 */
export function debtAction(info: BetInfo | null, playerId: string): DebtAction {
  if (info === null) return { kind: 'clear' };
  if (info.settlement === null) return { kind: 'keep' };
  if (info.settlement.by === playerId) return { kind: 'clear' };
  // solo se paga lo que este jugador puso en juego y sin pasarse de la apuesta: una liquidación inventada no puede quitarle más
  const owed = boundPicks(info.stakes[playerId] ?? {}, info.settlement.picks, info.bet);
  return Object.keys(owed).length === 0 ? { kind: 'clear' } : { kind: 'pay', picks: owed };
}

/** Segundos que el rival tiene que llevar desconectado antes de poder reclamarle la victoria (para no castigar un simple recargo de página). */
export const CLAIM_AFTER_SECONDS = 45;
