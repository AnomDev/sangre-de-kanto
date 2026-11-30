import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from './roomCode.ts';
import { sanitizeName } from './identity.ts';
import { sanitizeRoomName } from './lobbyModel.ts';
import type { Bet } from '../game/bets.ts';
import { t } from '../i18n/index.ts';

export type RoomStatus = 'waiting' | 'playing' | 'finished';

/**
 * Nodo `rooms/{roomCode}`. Realtime Database no guarda `null` ni objetos vacíos: un campo a null (como `guestId` antes de que entre
 * el rival) simplemente no existe al leerlo, así que al leer una sala hay que tratar «ausente» como null.
 */
export interface RoomData {
  readonly status: RoomStatus;
  /** Jugador 1 (azul): quien crea la sala. */
  readonly hostId: string;
  readonly hostName?: string;
  /** Jugador 2 (rojo): quien se une. Ausente mientras la sala espera. */
  readonly guestId?: string | null;
  readonly guestName?: string;
  /** Nombre que el anfitrión le puso a la sala (opcional). */
  readonly roomName?: string;
  /** Cartas que pierde quien pierda la partida (ausente = sin apuesta). */
  readonly bet?: Bet;
  /** Marcador de «aún no hay partida»; la partida real vive en `publicState` y en las manos privadas (`hands/{código}`) y la crea el invitado al unirse. */
  readonly gameState: { readonly started: boolean };
  /** Marca de tiempo: número, o el valor `serverTimestamp()` de Firebase al escribir. */
  readonly updatedAt: number | object;
}

/** Opciones de una sala nueva: su nombre y la apuesta. */
export interface RoomOptions {
  readonly name?: string;
  readonly bet?: Bet;
}

/** Sala recién creada: esperando rival, sin invitado y con el estado de partida vacío. El nombre solo se incluye si lo hay (Firebase rechaza `undefined`). */
export function buildNewRoom(hostId: string, hostName: string, updatedAt: number | object, options: RoomOptions = {}): RoomData {
  const name = sanitizeName(hostName);
  const roomName = sanitizeRoomName(options.name ?? '');
  return {
    status: 'waiting',
    hostId,
    ...(name === '' ? {} : { hostName: name }),
    ...(roomName === '' ? {} : { roomName }),
    ...(options.bet === undefined || options.bet === 0 ? {} : { bet: options.bet }),
    guestId: null,
    gameState: { started: false },
    updatedAt,
  };
}

/** Sala tal y como la ve la interfaz: los campos que Firebase no guarda (null, vacío) ya vienen normalizados. */
export interface RoomView {
  readonly status: RoomStatus;
  readonly hostId: string;
  readonly hostName: string;
  readonly guestId: string | null;
  readonly guestName: string;
}

const STATUSES: readonly RoomStatus[] = ['waiting', 'playing', 'finished'];
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Interpreta lo que devuelve Firebase para `rooms/{código}`. Devuelve null si no es una sala válida (no existe o está corrupta). */
export function parseRoom(value: unknown): RoomView | null {
  if (!isRecord(value)) return null;
  const { status, hostId, guestId } = value;
  if (typeof status !== 'string' || !(STATUSES as readonly string[]).includes(status)) return null;
  if (typeof hostId !== 'string' || hostId === '') return null;
  return {
    status: status as RoomStatus,
    hostId,
    hostName: sanitizeName(textOf(value.hostName)),
    guestId: typeof guestId === 'string' && guestId !== '' ? guestId : null,
    guestName: sanitizeName(textOf(value.guestName)),
  };
}

export type JoinFailure = 'INVALID_CODE' | 'NOT_FOUND' | 'OWN_ROOM' | 'ROOM_FULL' | 'NOT_WAITING';

export const JOIN_ERROR_MESSAGES: Readonly<Record<JoinFailure, string>> = {
  get INVALID_CODE() { return t('El código debe tener 5 caracteres (letras y números).'); },
  get NOT_FOUND() { return t('No existe ninguna sala con ese código.'); },
  get OWN_ROOM() { return t('Esa sala la creaste tú: compártela con tu rival para que se una.'); },
  get ROOM_FULL() { return t('La sala ya tiene a dos jugadores.'); },
  get NOT_WAITING() { return t('Esa partida ya no admite jugadores.'); },
};

export type JoinTransition = { readonly ok: true; readonly rejoin: boolean; readonly next: Record<string, unknown> } | { readonly ok: false; readonly reason: JoinFailure };

/**
 * Decide qué pasa si `guestId` intenta entrar en la sala `current` (el valor crudo de Firebase):
 * - sala inexistente o corrupta: NOT_FOUND; el propio anfitrión: OWN_ROOM; ya hay otro invitado: ROOM_FULL; no está en `waiting`: NOT_WAITING;
 * - el mismo invitado que vuelve a entrar (p. ej. al recargar): se acepta sin cambiar nada;
 * - si no, asigna `guestId` (y su nombre) y pasa la sala a `playing`, conservando el resto de campos.
 */
export function joinRoomTransition(current: unknown, guestId: string, guestName: string, updatedAt: number | object): JoinTransition {
  const room = parseRoom(current);
  if (room === null || !isRecord(current)) return { ok: false, reason: 'NOT_FOUND' };
  if (room.hostId === guestId) return { ok: false, reason: 'OWN_ROOM' };
  if (room.guestId === guestId) return { ok: true, rejoin: true, next: current };
  if (room.guestId !== null) return { ok: false, reason: 'ROOM_FULL' };
  if (room.status !== 'waiting') return { ok: false, reason: 'NOT_WAITING' };
  const name = sanitizeName(guestName);
  const { guestName: _previous, ...rest } = current;
  return { ok: true, rejoin: false, next: { ...rest, status: 'playing', guestId, ...(name === '' ? {} : { guestName: name }), updatedAt } };
}

export class JoinRoomError extends Error {
  readonly reason: JoinFailure;
  constructor(reason: JoinFailure) {
    super(JOIN_ERROR_MESSAGES[reason]);
    this.name = 'JoinRoomError';
    this.reason = reason;
  }
}

/**
 * Lo que necesita unirse a una sala. Se separa de Firebase para poder probarlo:
 * - `read`: el valor actual de `rooms/{código}` (null si no existe);
 * - `claimSeat`: reserva el asiento de invitado con una transacción sobre `rooms/{código}/guestId` solo (así dos invitados a la vez no pueden entrar los
 *   dos). Devuelve true si el asiento queda a nombre de `guestId` (lo reservó ahora o ya era suyo) y false si lo tiene otro.
 *
 * Deliberadamente NO es una transacción sobre la sala entera: Firebase reescribiría y volvería a validar todo lo que hay en ella con la identidad del invitado,
 * incluida la colección que el anfitrión puso en juego en una sala con apuesta, y las reglas la comparan con la del que escribe (la del invitado), así que
 * las salas con apuesta se rechazaban siempre. El resto del cambio (`status`, `guestName`...) lo escribe el invitado en su actualización de inicio.
 */
export interface JoinPort {
  readonly read: (code: string) => Promise<unknown>;
  readonly claimSeat: (code: string, guestId: string) => Promise<boolean>;
}

/**
 * Entra en la sala `rawCode` como invitado. Valida el código, decide con `joinRoomTransition`, reserva el asiento y devuelve el código normalizado y la sala
 * ya en `playing`. Lanza `JoinRoomError` con el motivo. Si el invitado ya tenía el asiento (recarga) devuelve `rejoin`; la sala puede seguir en `waiting` si
 * la primera vez no llegó a escribir su inicio, y quien llama debe completarlo.
 */
export async function joinRoomWith(port: JoinPort, rawCode: string, guestId: string, guestName: string, updatedAt: number | object): Promise<{ readonly code: string; readonly room: RoomView; readonly rejoin: boolean }> {
  const code = normalizeRoomCode(rawCode);
  if (!isValidRoomCode(code)) throw new JoinRoomError('INVALID_CODE');
  const transition = joinRoomTransition(await port.read(code), guestId, guestName, updatedAt);
  if (!transition.ok) throw new JoinRoomError(transition.reason);
  if (!transition.rejoin && !(await port.claimSeat(code, guestId))) throw new JoinRoomError('ROOM_FULL');
  const room = parseRoom(transition.next);
  if (room === null) throw new JoinRoomError('NOT_FOUND');
  return { code, room, rejoin: transition.rejoin };
}

/** Intenta reservar `code` con esa sala. Devuelve false, sin escribir nada, si ya existía una sala con ese código. */
export type ClaimRoom = (code: string, room: RoomData) => Promise<boolean>;

export class RoomCreateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoomCreateError';
  }
}

export interface CreateRoomOptions extends RoomOptions {
  readonly random?: () => number;
  /** Intentos con códigos distintos antes de rendirse (por defecto 8). */
  readonly maxAttempts?: number;
}

/** Crea la sala probando códigos hasta encontrar uno libre. Devuelve el código y los datos escritos. */
export async function createRoomWith(
  claim: ClaimRoom,
  hostId: string,
  hostName: string,
  updatedAt: number | object,
  options: CreateRoomOptions = {},
): Promise<{ readonly code: string; readonly room: RoomData }> {
  const attempts = options.maxAttempts ?? 8;
  const room = buildNewRoom(hostId, hostName, updatedAt, options);
  for (let attempt = 0; attempt < attempts; attempt++) {
    const code = generateRoomCode(options.random);
    if (await claim(code, room)) return { code, room };
  }
  throw new RoomCreateError(t('No se pudo encontrar un código de sala libre. Inténtalo de nuevo.'));
}
