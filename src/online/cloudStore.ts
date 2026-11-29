import { get, onValue, ref, serverTimestamp, set } from 'firebase/database';
import { toCloud } from '../game/cloudCollection.ts';
import type { CollectionState } from '../game/collection.ts';
import { getFirebaseDatabase } from './firebaseService.ts';

export const userPath = (uid: string): string => `users/${uid}`;

/** Lee una vez lo que hay en la nube para esta cuenta (el valor crudo; `fromCloud` lo valida). */
export async function readCloud(uid: string): Promise<unknown> {
  const snapshot = await get(ref(getFirebaseDatabase(), userPath(uid)));
  return snapshot.val() as unknown;
}

/** Escribe la colección entera de la cuenta en una sola operación atómica. */
export function writeCloud(uid: string, state: CollectionState): Promise<void> {
  const wire = toCloud(state);
  return set(ref(getFirebaseDatabase(), userPath(uid)), { owned: wire.owned, meta: wire.meta, at: serverTimestamp() });
}

/** Escucha los cambios de la cuenta (por ejemplo, los que hace otro dispositivo). Devuelve la función que cancela la escucha. */
export function watchCloud(uid: string, onData: (raw: unknown) => void, onError?: (error: Error) => void): () => void {
  return onValue(
    ref(getFirebaseDatabase(), userPath(uid)),
    (snapshot) => onData(snapshot.val() as unknown),
    (error) => onError?.(error),
  );
}
