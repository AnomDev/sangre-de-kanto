import { INITIAL_HAND_SIZE } from '../game/types.ts';
import type { Card, GameState } from '../game/types.ts';
import { DECK_SIZE } from '../game/pokemonCards.ts';
import { shuffle } from '../game/deck.ts';
import { initialCanonicalState } from './matchView.ts';
import type { PrivateCards } from './matchView.ts';
import { decodeCard, encodeCard, encodePrivateHand, encodePublicState } from './syncCodec.ts';
import type { LastMove } from './syncCodec.ts';
import type { Owned, Picks } from '../game/bets.ts';
import { t } from '../i18n/index.ts';

/** Rutas de una sala en Realtime Database. */
export const roomRoot = (code: string): string => `rooms/${code}`;
export const publicStatePath = (code: string): string => `${roomRoot(code)}/publicState`;
/**
 * Mano y mazo restante de un jugador. Viven FUERA de la sala (`hands/{código}/{playerId}`) a propósito: la sala la puede leer cualquier
 * jugador con sesión (hace falta para unirse con el código), pero cada mano solo la puede leer su dueño.
 */
export const privateHandPath = (code: string, playerId: string): string => `hands/${code}/${playerId}`;
export const presencePath = (code: string, playerId: string): string => `${roomRoot(code)}/presence/${playerId}`;
/** Último mensaje rápido (emote) de un jugador: un único nodo que se sobrescribe, así que no crece. */
export const emotePath = (code: string, playerId: string): string => `${roomRoot(code)}/emotes/${playerId}`;
/** Colección que un jugador pone en juego en una sala con apuesta (el ganador elige las cartas entre las del perdedor). */
export const stakePath = (code: string, playerId: string): string => `${roomRoot(code)}/stakes/${playerId}`;
/** Entrada de la sala en el lobby público. */
export const lobbyPath = (code: string): string => `lobby/${code}`;
export const LOBBY_ROOT = 'lobby';

/** Problema de un mazo para jugar online (null si es válido): 15 cartas distintas que sobrevivan al viaje por Firebase. */
export function onlineDeckProblem(deck: readonly Card[]): string | null {
  if (deck.length !== DECK_SIZE) return t('El mazo online debe tener {DECK_SIZE} cartas (tiene {length}).', { DECK_SIZE: DECK_SIZE, length: deck.length });
  if (new Set(deck.map((card) => card.id)).size !== deck.length) return t('El mazo tiene cartas repetidas.');
  const bad = deck.find((card) => decodeCard(encodeCard(card)) === null);
  return bad === undefined ? null : t('La carta «{name}» no se puede enviar a la sala.', { name: bad.name });
}

/** Baraja el mazo y reparte la mano inicial (5 cartas): el resto queda como mazo de robo. */
export function dealOpeningHand(deck: readonly Card[], rng?: () => number): PrivateCards {
  const shuffled = shuffle(deck, rng);
  return { hand: shuffled.slice(0, INITIAL_HAND_SIZE), deck: shuffled.slice(INITIAL_HAND_SIZE) };
}

/** Mapa «ruta -> valor» para `update(ref(db), mapa)`: todo se escribe de una vez o no se escribe nada. */
export type MultiPathUpdate = Readonly<Record<string, unknown>>;

/** Extras de los escritos de inicio: la colección en juego (solo salas con apuesta) y la entrada del lobby público (solo el anfitrión y si la sala es pública). */
export interface StartExtras {
  readonly stake?: Owned;
  readonly lobby?: Record<string, unknown>;
  /** Solo en el invitado: su nombre ya saneado (vacío = sin nombre). */
  readonly guestName?: string;
}

/** El anfitrión guarda su mano y su mazo al crear la sala (y, si hay apuesta, su colección; y, si es pública, la anuncia en el lobby). */
export function hostStartUpdate(code: string, hostId: string, cards: PrivateCards, extras: StartExtras = {}): MultiPathUpdate {
  return {
    [privateHandPath(code, hostId)]: encodePrivateHand(cards.hand, cards.deck),
    ...(extras.stake === undefined ? {} : { [stakePath(code, hostId)]: extras.stake }),
    ...(extras.lobby === undefined ? {} : { [lobbyPath(code)]: extras.lobby }),
  };
}

/**
 * El invitado, al entrar, guarda su mano y deja la partida lista: la sala pasa a `playing` (con su nombre), estado público inicial (el anfitrión empieza y roba)
 * y marca de partida iniciada. Los dos mazos tienen `DECK_SIZE` cartas, así que el invitado no necesita conocer el del anfitrión.
 */
export function guestStartUpdate(code: string, guestId: string, cards: PrivateCards, updatedAt: unknown, extras: Pick<StartExtras, 'stake' | 'guestName'> = {}): MultiPathUpdate {
  return {
    [`${roomRoot(code)}/status`]: 'playing',
    ...(extras.guestName === undefined || extras.guestName === '' ? {} : { [`${roomRoot(code)}/guestName`]: extras.guestName }),
    [privateHandPath(code, guestId)]: encodePrivateHand(cards.hand, cards.deck),
    [publicStatePath(code)]: encodePublicState(initialCanonicalState(DECK_SIZE, DECK_SIZE), null),
    [`${roomRoot(code)}/gameState`]: { started: true },
    [`${roomRoot(code)}/updatedAt`]: updatedAt,
    ...(extras.stake === undefined ? {} : { [stakePath(code, guestId)]: extras.stake }),
    [lobbyPath(code)]: null,
  };
}

/** Tras cada jugada o pase: el nuevo estado público, la mano propia y, si la partida terminó, el estado de la sala. */
export function turnUpdate(code: string, playerId: string, canonical: GameState, last: LastMove, mine: PrivateCards, updatedAt: unknown): MultiPathUpdate {
  return {
    [publicStatePath(code)]: encodePublicState(canonical, last),
    [privateHandPath(code, playerId)]: encodePrivateHand(mine.hand, mine.deck),
    ...(canonical.status === 'finished' ? { [`${roomRoot(code)}/status`]: 'finished' } : {}),
    [`${roomRoot(code)}/updatedAt`]: updatedAt,
  };
}

/** El ganador de una sala con apuesta elige las cartas que entrega el perdedor. */
export function settlementValue(winnerId: string, picks: Picks, at: unknown): Record<string, unknown> {
  return { by: winnerId, picks, at };
}

/** Quien abandona (o a quien se le reclama la victoria) pierde la partida: la sala queda terminada y se anota quién se rindió. */
export function forfeitUpdate(code: string, loserId: string, updatedAt: unknown): MultiPathUpdate {
  return {
    [`${roomRoot(code)}/forfeit`]: loserId,
    [`${roomRoot(code)}/status`]: 'finished',
    [`${roomRoot(code)}/updatedAt`]: updatedAt,
  };
}
