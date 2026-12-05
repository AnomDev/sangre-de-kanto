import { get, onDisconnect, onValue, ref, runTransaction, serverTimestamp, set, update } from 'firebase/database';
import { getFirebaseDatabase, getPlayerId } from './firebaseService.ts';
import { createRoomWith, joinRoomWith, parseRoom } from './roomModel.ts';
import type { ClaimRoom, JoinPort, RoomData, RoomView } from './roomModel.ts';
import { sanitizeName } from './identity.ts';
import { LOBBY_ROOT, emotePath, forfeitUpdate, guestStartUpdate, hostStartUpdate, lobbyPath, presencePath, privateHandPath, publicStatePath, roomRoot, settlementValue, turnUpdate } from './matchUpdates.ts';
import { buildLobbyWire, parseBetInfo, parseLobby } from './lobbyModel.ts';
import type { BetInfo, LobbyEntry } from './lobbyModel.ts';
import { boundPicks, pickCount } from '../game/bets.ts';
import type { Bet, Owned, Picks } from '../game/bets.ts';
import type { PrivateCards } from './matchView.ts';
import type { GameState } from '../game/types.ts';
import { decodePrivateHand, decodePublicState } from './syncCodec.ts';
import { parseEmote } from './emotes.ts';
import type { EmoteSignal } from './emotes.ts';
import type { DecodedPublicState, LastMove } from './syncCodec.ts';

export const roomPath = roomRoot;

/** Reserva el código con una transacción: solo escribe si no hay ninguna sala con ese código, aunque dos jugadores lo intenten a la vez. */
const claimRoom: ClaimRoom = async (code, room) => {
  const result = await runTransaction(ref(getFirebaseDatabase(), roomPath(code)), (current: unknown) => (current === null ? room : undefined));
  return result.committed;
};

/** Lectura y reserva del asiento de invitado (ver `JoinPort`: la transacción es solo sobre `guestId`, nunca sobre la sala entera). */
const joinPort: JoinPort = {
  read: async (code) => (await get(ref(getFirebaseDatabase(), roomPath(code)))).val() as unknown,
  claimSeat: async (code, guestId) => {
    const result = await runTransaction(ref(getFirebaseDatabase(), `${roomPath(code)}/guestId`), (current: unknown) => (current === null || current === undefined || current === guestId ? guestId : undefined));
    return result.committed && result.snapshot.val() === guestId;
  },
};

/** Opciones al abrir una sala: su nombre, la apuesta, si aparece en el lobby público y (con apuesta) la colección que se pone en juego. */
export interface CreateRoomRequest {
  readonly name: string;
  readonly bet: Bet;
  readonly isPublic: boolean;
  readonly stake?: Owned;
}

/**
 * Crea una sala nueva con un código corto (p. ej. KNT42) y guarda la mano del anfitrión. La sala queda en espera de rival. Si es pública, también
 * se anuncia en el lobby, y Firebase la retira sola si el anfitrión se desconecta antes de que entre nadie.
 */
export async function createRoom(hostId: string, hostName: string, cards: PrivateCards, request: CreateRoomRequest = { name: '', bet: 0, isPublic: false }): Promise<{ readonly code: string; readonly room: RoomData }> {
  const created = await createRoomWith(claimRoom, hostId, hostName, serverTimestamp(), { name: request.name, bet: request.bet });
  const lobby = request.isPublic ? buildLobbyWire(hostId, hostName, request.name, request.bet, serverTimestamp()) : undefined;
  try {
    await update(ref(getFirebaseDatabase()), hostStartUpdate(created.code, hostId, cards, { ...(request.bet > 0 && request.stake !== undefined ? { stake: request.stake } : {}), ...(lobby === undefined ? {} : { lobby }) }));
    if (lobby !== undefined) await onDisconnect(ref(getFirebaseDatabase(), lobbyPath(created.code))).remove();
  } catch (error) {
    // la sala ya estaba reservada: si no se pudo completar, se borra para no dejar una sala vacía que nadie puede usar
    await leaveRoomData(created.code);
    throw error;
  }
  return created;
}

/** Retira la sala del lobby público (y cancela el aviso de desconexión). No falla si ya no estaba. */
export async function removeLobbyEntry(code: string): Promise<void> {
  try {
    const node = ref(getFirebaseDatabase(), lobbyPath(code));
    await onDisconnect(node).cancel();
    await set(node, null);
  } catch {
    // sin permiso o sin conexión: el servidor la retirará al desconectarse el anfitrión y el lobby ignora las antiguas
  }
}

/** Escucha las salas abiertas del lobby público (más nuevas primero, sin las propias). Devuelve la función que cancela la escucha. */
export function watchLobby(ownId: string, onList: (rooms: LobbyEntry[]) => void, onError?: (error: Error) => void): Unsubscribe {
  return onValue(
    ref(getFirebaseDatabase(), LOBBY_ROOT),
    (snapshot) => onList(parseLobby(snapshot.val(), Date.now(), ownId)),
    (error) => onError?.(error),
  );
}

/** Lee una vez la apuesta y la liquidación de una sala. Null si la sala no existe. */
export async function readBetInfo(code: string): Promise<BetInfo | null> {
  const snapshot = await get(ref(getFirebaseDatabase(), roomPath(code)));
  return parseBetInfo(snapshot.val());
}

/** Escucha la apuesta y la liquidación de una sala en tiempo real. */
export function watchBetInfo(code: string, onInfo: (info: BetInfo | null) => void, onError?: (error: Error) => void): Unsubscribe {
  return onValue(
    ref(getFirebaseDatabase(), roomPath(code)),
    (snapshot) => onInfo(parseBetInfo(snapshot.val())),
    (error) => onError?.(error),
  );
}

/** El ganador entrega su elección. Solo se escribe si todavía nadie ha elegido (transacción): devuelve false si ya había una elección. */
export async function writeSettlement(code: string, winnerId: string, picks: Picks): Promise<boolean> {
  // las reglas del servidor no pueden saber qué se puso en juego: aquí se acota la elección a lo que el perdedor apostó y al total de la apuesta
  const raw = (await get(ref(getFirebaseDatabase(), roomPath(code)))).val() as unknown;
  const info = parseBetInfo(raw);
  const seats = (typeof raw === 'object' && raw !== null ? raw : {}) as { hostId?: unknown; guestId?: unknown };
  const loserId = seats.hostId === winnerId ? seats.guestId : seats.guestId === winnerId ? seats.hostId : null;
  if (info === null || info.bet === 0 || typeof loserId !== 'string' || loserId === '' || info.forfeit === winnerId) throw new Error('La liquidación de la apuesta no es válida.');
  const bounded = boundPicks(info.stakes[loserId] ?? {}, picks, info.bet);
  if (pickCount(bounded) !== pickCount(picks)) throw new Error('La elección no corresponde a la apuesta.');
  const result = await runTransaction(ref(getFirebaseDatabase(), `${roomPath(code)}/settlement`), (current: unknown) => (current === null || current === undefined ? settlementValue(winnerId, bounded, serverTimestamp()) : undefined));
  return result.committed;
}

/** Anota que `loserId` abandonó (o se le reclama la victoria al rival): la sala queda terminada. */
export function declareForfeit(code: string, loserId: string): Promise<void> {
  return update(ref(getFirebaseDatabase()), forfeitUpdate(code, loserId, serverTimestamp()));
}

/**
 * Se une a una sala en espera como invitado (Jugador 2): reserva el asiento (transacción solo sobre `guestId`) y a continuación, en una única escritura,
 * pasa la sala a `playing` y guarda su mano y el estado público inicial. Lanza `JoinRoomError` si no puede entrar. Si el invitado vuelve a entrar
 * (recarga) y la partida ya está en marcha, no se reinicia nada; si la sala sigue en espera (la vez anterior no llegó a escribir el inicio), se completa.
 */
export async function joinRoom(rawCode: string, guestId: string, guestName: string, cards: PrivateCards, stake?: Owned): Promise<{ readonly code: string; readonly room: RoomView; readonly rejoin: boolean }> {
  const joined = await joinRoomWith(joinPort, rawCode, guestId, guestName, serverTimestamp());
  if (!joined.rejoin || joined.room.status === 'waiting') {
    await update(ref(getFirebaseDatabase()), guestStartUpdate(joined.code, guestId, cards, serverTimestamp(), { ...(stake === undefined ? {} : { stake }), guestName: sanitizeName(guestName) }));
  }
  return joined;
}

/** Publica el resultado de un turno (estado público, mano propia y, si acabó, la sala) en una única escritura atómica. */
export function publishTurn(code: string, playerId: string, canonical: GameState, last: LastMove, mine: PrivateCards): Promise<void> {
  return update(ref(getFirebaseDatabase()), turnUpdate(code, playerId, canonical, last, mine, serverTimestamp()));
}

/** Elimina todo rastro de una sala (al cancelar la espera): la mano propia, la sala y su entrada del lobby. Los fallos de permisos se ignoran. */
export async function leaveRoomData(code: string): Promise<void> {
  await removeLobbyEntry(code);
  for (const path of [privateHandPath(code, getPlayerId()), roomPath(code)]) {
    try {
      await set(ref(getFirebaseDatabase(), path), null);
    } catch {
      // sin permiso para borrar: no es un error para el jugador
    }
  }
}

type Unsubscribe = () => void;

/**
 * Escucha la sala en tiempo real. `onRoom` recibe la sala normalizada, o null si no existe (o se borró). Devuelve la función que cancela la
 * escucha. `onError` se llama si Firebase rechaza la lectura (por ejemplo, por las reglas de la base de datos).
 */
export function watchRoom(code: string, onRoom: (room: RoomView | null) => void, onError?: (error: Error) => void): Unsubscribe {
  return onValue(
    ref(getFirebaseDatabase(), roomPath(code)),
    (snapshot) => onRoom(parseRoom(snapshot.val())),
    (error) => onError?.(error),
  );
}

/** Escucha el estado público: entrega el estado ya validado, o null si todavía no existe o no es válido. */
export function watchPublicState(code: string, onState: (state: DecodedPublicState | null) => void, onError?: (error: Error) => void): Unsubscribe {
  return onValue(
    ref(getFirebaseDatabase(), publicStatePath(code)),
    (snapshot) => onState(decodePublicState(snapshot.val())),
    (error) => onError?.(error),
  );
}

/** Escucha solo la mano propia (cada cliente se suscribe únicamente a su nodo). Entrega null si el nodo es inválido. */
export function watchPrivateHand(code: string, playerId: string, onHand: (cards: PrivateCards | null) => void, onError?: (error: Error) => void): Unsubscribe {
  return onValue(
    ref(getFirebaseDatabase(), privateHandPath(code, playerId)),
    (snapshot) => onHand(decodePrivateHand(snapshot.val())),
    (error) => onError?.(error),
  );
}

/**
 * Marca al jugador como conectado y pide a Firebase que lo marque como desconectado si se cierra la pestaña o se pierde la conexión.
 * Devuelve la función que cancela la presencia (al salir voluntariamente).
 */
export async function announcePresence(code: string, playerId: string): Promise<Unsubscribe> {
  const database = getFirebaseDatabase();
  const node = ref(database, presencePath(code, playerId));
  await onDisconnect(node).set({ disconnected: true, at: serverTimestamp() });
  await set(node, { disconnected: false, at: serverTimestamp() });
  return () => {
    void onDisconnect(node).cancel();
  };
}

/** Escucha si el rival está desconectado. `onChange(true)` cuando su nodo de presencia dice `disconnected: true`. */
export function watchPresence(code: string, rivalId: string, onChange: (disconnected: boolean) => void): Unsubscribe {
  return onValue(ref(getFirebaseDatabase(), presencePath(code, rivalId)), (snapshot) => {
    const value: unknown = snapshot.val();
    onChange(typeof value === 'object' && value !== null && (value as { disconnected?: unknown }).disconnected === true);
  });
}

/** Envía un mensaje rápido al rival: sobrescribe el último emote de este jugador en la sala. */
export function sendEmote(code: string, playerId: string, emoteId: string): Promise<void> {
  return set(ref(getFirebaseDatabase(), emotePath(code, playerId)), { id: emoteId, at: serverTimestamp() });
}

/** Escucha el último emote de un jugador (null mientras no haya enviado ninguno). */
export function watchEmote(code: string, playerId: string, onEmote: (signal: EmoteSignal | null) => void, onError?: (error: Error) => void): Unsubscribe {
  return onValue(
    ref(getFirebaseDatabase(), emotePath(code, playerId)),
    (snapshot) => onEmote(parseEmote(snapshot.val())),
    (error) => onError?.(error),
  );
}

/** Avisa al rival de que este jugador ha salido de la partida a propósito (abandonar o volver al lobby), sin esperar a que se cierre la pestaña. */
export async function markLeft(code: string, playerId: string): Promise<void> {
  try {
    const node = ref(getFirebaseDatabase(), presencePath(code, playerId));
    await onDisconnect(node).cancel();
    await set(node, { disconnected: true, at: serverTimestamp() });
  } catch {
    // si no hay conexión, onDisconnect ya avisará al rival cuando Firebase detecte la caída
  }
}
