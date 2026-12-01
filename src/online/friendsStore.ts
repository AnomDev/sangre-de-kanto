import { get, onValue, ref, serverTimestamp, set, update } from 'firebase/database';
import type { Bet } from '../game/bets.ts';
import { NAME_PATTERN, nameKey } from './profile.ts';
import { getFirebaseDatabase } from './firebaseService.ts';

type Unsubscribe = () => void;

const friendsPath = (uid: string): string => `friends/${uid}`;
const requestsPath = (uid: string): string => `friendRequests/${uid}`;
const invitesPath = (uid: string): string => `invites/${uid}`;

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

function watch(path: string, onRaw: (raw: unknown) => void, onError: (error: unknown) => void): Unsubscribe {
  return onValue(
    ref(getFirebaseDatabase(), path),
    (snapshot) => onRaw(snapshot.val() as unknown),
    (error) => onError(error),
  );
}

export const watchFriends = (me: string, onRaw: (raw: unknown) => void, onError: (error: unknown) => void): Unsubscribe => watch(friendsPath(me), onRaw, onError);
export const watchRequests = (me: string, onRaw: (raw: unknown) => void, onError: (error: unknown) => void): Unsubscribe => watch(requestsPath(me), onRaw, onError);
export const watchInvites = (me: string, onRaw: (raw: unknown) => void, onError: (error: unknown) => void): Unsubscribe => watch(invitesPath(me), onRaw, onError);
