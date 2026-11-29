import type { PlayerId } from '../game/types.ts';

export const SEATS = ['P1', 'P2'] as const;
/** Asiento de una sala online: P1 (azul, el anfitrión) o P2 (rojo, el invitado). */
export type Seat = (typeof SEATS)[number];

export interface RoomPlayers {
  readonly hostId: string | null;
  readonly guestId: string | null;
}

/** El motor solo conoce 'P1' y 'AI': en una partida online el segundo asiento (P2) juega como 'AI'. */
export function toEngine(seat: Seat): PlayerId {
  return seat === 'P1' ? 'P1' : 'AI';
}

export function toSeat(player: PlayerId): Seat {
  return player === 'P1' ? 'P1' : 'P2';
}

export function otherSeat(seat: Seat): Seat {
  return seat === 'P1' ? 'P2' : 'P1';
}

/** Asiento que ocupa `playerId` en la sala (anfitrión = P1, invitado = P2), o null si no es ninguno de los dos. */
export function seatOf(playerId: string, room: RoomPlayers): Seat | null {
  if (room.hostId === playerId) return 'P1';
  if (room.guestId === playerId) return 'P2';
  return null;
}

/** Id del jugador que ocupa un asiento, o null si está vacío. */
export function playerAt(seat: Seat, room: RoomPlayers): string | null {
  return seat === 'P1' ? room.hostId : room.guestId;
}
