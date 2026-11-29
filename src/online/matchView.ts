import { INITIAL_HAND_SIZE } from '../game/types.ts';
import type { Board, Card, Cell, GameState, PlayerId } from '../game/types.ts';
import { BOARD_COLS } from '../game/types.ts';
import { createMatch, otherPlayer } from '../game/gameEngine.ts';
import { toEngine } from './seats.ts';
import type { Seat } from './seats.ts';
import type { DecodedPublicState } from './syncCodec.ts';

/*
 * Estado «canónico»: el del motor tal cual, con el anfitrión como P1 (ataca hacia la derecha) y el invitado como 'AI' (hacia la izquierda).
 * Vista: lo que ve cada jugador. El anfitrión ve el estado canónico; el invitado lo ve ESPEJADO (columnas invertidas y jugadores
 * intercambiados) para que siempre se sienta «P1, a la izquierda, atacando hacia la derecha». Es una simetría exacta del motor y
 * una involución: aplicarla dos veces devuelve el original, así que sirve para ir y volver.
 */

export function mirrorBoard(board: Board): Board {
  return board.map((row) => [...row].reverse().map((cell): Cell => (cell.owner === null ? cell : { ...cell, owner: otherPlayer(cell.owner) })));
}

export function mirrorState(state: GameState): GameState {
  return {
    board: mirrorBoard(state.board),
    hands: { P1: state.hands.AI, AI: state.hands.P1 },
    decks: { P1: state.decks.AI, AI: state.decks.P1 },
    current: otherPlayer(state.current),
    consecutivePasses: state.consecutivePasses,
    status: state.status,
    turn: state.turn,
  };
}

/** Estado tal y como lo ve el jugador de ese asiento (y, al revés, el canónico a partir de la vista). */
export const viewOf = (seat: Seat, state: GameState): GameState => (seat === 'P1' ? state : mirrorState(state));

export const mirrorCol = (col: number): number => BOARD_COLS - 1 - col;

/** Columna de una casilla de la vista en coordenadas canónicas (y al revés). */
export const canonicalCol = (seat: Seat, col: number): number => (seat === 'P1' ? col : mirrorCol(col));

/** Cartas de relleno para lo que no se conoce (la mano y el mazo del rival): cuentan, pero no tienen valor. */
export function placeholderCards(count: number, prefix: string): Card[] {
  return Array.from({ length: count }, (_, index) => ({ id: `?${prefix}${index}`, name: '?', cost: 1, power: 0, influencePattern: [[0, 1]] }));
}

/** Estado inicial de la partida con solo los tamaños de los mazos: el anfitrión (P1) empieza y roba, ambos con mano de 5. Sin cartas reales. */
export function initialCanonicalState(hostDeckSize: number, guestDeckSize: number, handSize: number = INITIAL_HAND_SIZE): GameState {
  return createMatch({ decks: { P1: placeholderCards(hostDeckSize, 'h'), AI: placeholderCards(guestDeckSize, 'g') }, firstPlayer: 'P1', handSize });
}

export interface PrivateCards {
  readonly hand: readonly Card[];
  readonly deck: readonly Card[];
}

/**
 * Pone al día la mano propia con lo que dice el estado público: cuando el rival termina su turno el motor «roba» por mí, pero mi mazo
 * real solo lo conozco yo; así que, si el público dice que tengo una carta más de las que tengo, la robo de mi propio mazo.
 * Devuelve null si no cuadra (más cartas de las anunciadas o un mazo de tamaño distinto): datos manipulados o desincronizados.
 */
export function reconcilePrivate(mine: PrivateCards, handCount: number, deckCount: number): PrivateCards | null {
  let hand = [...mine.hand];
  let deck = [...mine.deck];
  while (hand.length < handCount && deck.length > 0) {
    hand = [...hand, deck[0]];
    deck = deck.slice(1);
  }
  return hand.length === handCount && deck.length === deckCount ? { hand, deck } : null;
}

/** Une el estado público con mi mano real: el estado canónico completo, con relleno en la mano y el mazo del rival. Null si no cuadra. */
export function buildCanonicalState(pub: DecodedPublicState, seat: Seat, mine: PrivateCards): { readonly state: GameState; readonly mine: PrivateCards } | null {
  const me: PlayerId = toEngine(seat);
  const rival = otherPlayer(me);
  const own = reconcilePrivate(mine, pub.handCounts[me], pub.deckCounts[me]);
  if (own === null) return null;
  const hands: Record<PlayerId, readonly Card[]> = { P1: [], AI: [] };
  const decks: Record<PlayerId, readonly Card[]> = { P1: [], AI: [] };
  hands[me] = own.hand;
  decks[me] = own.deck;
  hands[rival] = placeholderCards(pub.handCounts[rival], 'r');
  decks[rival] = placeholderCards(pub.deckCounts[rival], 'd');
  const state: GameState = { board: pub.board, hands, decks, current: pub.current, consecutivePasses: pub.consecutivePasses, status: pub.status, turn: pub.turn };
  return { state, mine: own };
}
