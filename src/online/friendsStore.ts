import { get, onDisconnect, onValue, ref, serverTimestamp, set, update } from 'firebase/database';
import type { Bet } from '../game/bets.ts';
import { NAME_PATTERN, nameKey } from './profile.ts';
import { getFirebaseDatabase } from './firebaseService.ts';

type Unsubscribe = () => void;

const friendsPath = (uid: string): string => `friends/${uid}`;
const requestsPath = (uid: string): string => `friendRequests/${uid}`;
const invitesPath = (uid: string): string => `invites/${uid}`;
const presencePath = (uid: string): string => `presence/${uid}`;
const repliesPath = (uid: string): string => `inviteReplies/${uid}`;

/** La cuenta que tiene reservado ese nombre de entrenador, o null si nadie lo tiene. */
export async function findUidByName(name: string): Promise<string | null> {
  const value = (await get(ref(getFirebaseDatabase(), `names/${nameKey(name)}`))).val() as unknown;
  return typeof value === 'string' && value !== '' ? value : null;
}

/** El nombre de entrenador de una cuenta, o null si no tiene (o no es fiable). */
export async function readTrainerName(uid: string): Promise<string | null> {
  const value = (await get(ref(getFirebaseDatabase(), `profiles/${uid}/name`))).val() as unknown;
  return typeof value === 'string' && NAME_PATTERN.test(value) ? value : null;
}

/** Pide la amistad: deja una solicitud en la bandeja de `to`. */
export function sendRequest(me: string, to: string): Promise<void> {
  return set(ref(getFirebaseDatabase(), `${requestsPath(to)}/${me}`), serverTimestamp());
}

/** Acepta la solicitud de `from`: os hace amigos a los dos y retira la solicitud (y la contraria, si también le habías pedido tú), todo en una escritura. */
export function acceptRequest(me: string, from: string): Promise<void> {
  return update(ref(getFirebaseDatabase()), {
    [`${friendsPath(me)}/${from}`]: serverTimestamp(),
    [`${friendsPath(from)}/${me}`]: serverTimestamp(),
    [`${requestsPath(me)}/${from}`]: null,
    [`${requestsPath(from)}/${me}`]: null,
  });
}

/** Rechaza (o retira) la solicitud de `from`. */
export function declineRequest(me: string, from: string): Promise<void> {
  return set(ref(getFirebaseDatabase(), `${requestsPath(me)}/${from}`), null);
}

/** Deja de ser amigo de `friend`: desaparece de las dos listas. */
export function removeFriend(me: string, friend: string): Promise<void> {
  return update(ref(getFirebaseDatabase()), { [`${friendsPath(me)}/${friend}`]: null, [`${friendsPath(friend)}/${me}`]: null });
}

/** Invita a `to` a la sala `code` (sustituye a la invitación anterior que le hubieras mandado). */
export function sendInvite(me: string, to: string, code: string, bet: Bet): Promise<void> {
  return set(ref(getFirebaseDatabase(), `${invitesPath(to)}/${me}`), { code, bet, at: serverTimestamp() });
}

/** Retira la invitación que `from` dejó a `to`: la puede borrar quien la mandó (la cancela) o quien la recibió (la rechaza). */
export function removeInvite(to: string, from: string): Promise<void> {
  return set(ref(getFirebaseDatabase(), `${invitesPath(to)}/${from}`), null);
}

/** Responde «espera» a la invitación de `to`: le llega un aviso dentro del juego (sustituye a la respuesta anterior que le hubieras mandado). */
export function sendWaitReply(me: string, to: string): Promise<void> {
  return set(ref(getFirebaseDatabase(), `${repliesPath(to)}/${me}`), { kind: 'wait', at: serverTimestamp() });
}

/** Borra la respuesta de `from` una vez vista. */
export function removeReply(me: string, from: string): Promise<void> {
  return set(ref(getFirebaseDatabase(), `${repliesPath(me)}/${from}`), null);
}

function watch(path: string, onRaw: (raw: unknown) => void, onError: (error: unknown) => void): Unsubscribe {
  return onValue(
    ref(getFirebaseDatabase(), path),
    (snapshot) => onRaw(snapshot.val() as unknown),
    (error) => onError(error),
  );
}

/**
 * Publica que `me` tiene el juego abierto y deja encargado al servidor de marcarlo como desconectado (con la hora) si se corta la conexión. Al ocultar la
 * app lo marca desconectado y al volver, conectado. Devuelve la función que lo deja desconectado y deja de publicar. Los fallos se ignoran: la presencia
 * es solo un adorno y no debe romper los amigos.
 */
export function publishPresence(me: string): Unsubscribe {
  const database = getFirebaseDatabase();
  const node = ref(database, presencePath(me));
  const ignore = (): void => undefined;
  let live = true;
  let connected = false;
  const mark = (online: boolean): void => {
    set(node, { online, at: serverTimestamp() }).catch(ignore);
  };
  const stopConnection = onValue(
    ref(database, '.info/connected'),
    (snapshot) => {
      connected = snapshot.val() === true;
      if (!connected || !live) return;
      onDisconnect(node)
        .set({ online: false, at: serverTimestamp() })
        .then(() => {
          if (live) mark(document.visibilityState !== 'hidden');
        })
        .catch(ignore);
    },
    ignore,
  );
  const onVisibility = (): void => {
    if (live && connected) mark(document.visibilityState !== 'hidden');
  };
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    live = false;
    document.removeEventListener('visibilitychange', onVisibility);
    stopConnection();
    onDisconnect(node).cancel().catch(ignore);
    mark(false);
  };
}

export const watchPresence = (uid: string, onRaw: (raw: unknown) => void, onError: (error: unknown) => void): Unsubscribe => watch(presencePath(uid), onRaw, onError);
export const watchFriends = (me: string, onRaw: (raw: unknown) => void, onError: (error: unknown) => void): Unsubscribe => watch(friendsPath(me), onRaw, onError);
export const watchRequests = (me: string, onRaw: (raw: unknown) => void, onError: (error: unknown) => void): Unsubscribe => watch(requestsPath(me), onRaw, onError);
export const watchInvites = (me: string, onRaw: (raw: unknown) => void, onError: (error: unknown) => void): Unsubscribe => watch(invitesPath(me), onRaw, onError);
export const watchReplies = (me: string, onRaw: (raw: unknown) => void, onError: (error: unknown) => void): Unsubscribe => watch(repliesPath(me), onRaw, onError);
