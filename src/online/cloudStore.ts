import { get, onValue, ref, serverTimestamp, set, update } from 'firebase/database';
import { toCloud } from '../game/cloudCollection.ts';
import type { CollectionState } from '../game/collection.ts';
import { getFirebaseDatabase } from './firebaseService.ts';

export const userPath = (uid: string): string => `users/${uid}`;

/** Lee una vez lo que hay en la nube para esta cuenta (el valor crudo; `fromCloud` lo valida). */
export async function readCloud(uid: string): Promise<unknown> {
  const snapshot = await get(ref(getFirebaseDatabase(), userPath(uid)));
  return snapshot.val() as unknown;
}

/** Escribe la colección entera de la cuenta en una sola operación atómica. Si ya hay un sobre abierto, repite su `packAt` tal cual (las reglas no dejan quitarlo ni cambiarlo). */
export function writeCloud(uid: string, state: CollectionState): Promise<void> {
  const wire = toCloud(state);
  return set(ref(getFirebaseDatabase(), userPath(uid)), { owned: wire.owned, meta: wire.meta, ...(wire.packAt === undefined ? {} : { packAt: wire.packAt }), at: serverTimestamp() });
}

/**
 * Guarda la colección con las cartas del sobre y anota `packAt` con la hora del SERVIDOR, todo en una sola escritura multi-ruta: o entra todo o no entra nada. Las reglas
 * rechazan la escritura entera si no han pasado 8 horas desde el sobre anterior (así dos dispositivos no pueden abrir el mismo sobre a la vez). Devuelve la hora que fijó el servidor.
 */
export async function writePack(uid: string, state: CollectionState): Promise<number> {
  const wire = toCloud(state);
  const base = userPath(uid);
  await update(ref(getFirebaseDatabase()), { [`${base}/owned`]: wire.owned, [`${base}/meta`]: wire.meta, [`${base}/packAt`]: serverTimestamp(), [`${base}/at`]: serverTimestamp() });
  const stored = (await get(ref(getFirebaseDatabase(), `${base}/packAt`))).val() as unknown;
  return typeof stored === 'number' && Number.isFinite(stored) ? stored : Date.now();
}

/** Escucha la diferencia entre el reloj del servidor y el de este dispositivo (ms). Devuelve la función que cancela la escucha. */
export function watchServerOffset(onOffset: (offset: number) => void): () => void {
  return onValue(ref(getFirebaseDatabase(), '.info/serverTimeOffset'), (snapshot) => {
    const value = snapshot.val() as unknown;
    if (typeof value === 'number' && Number.isFinite(value)) onOffset(value);
  });
}

/** Escucha los cambios de la cuenta (por ejemplo, los que hace otro dispositivo). Devuelve la función que cancela la escucha. */
export function watchCloud(uid: string, onData: (raw: unknown) => void, onError?: (error: Error) => void): () => void {
  return onValue(
    ref(getFirebaseDatabase(), userPath(uid)),
    (snapshot) => onData(snapshot.val() as unknown),
    (error) => onError?.(error),
  );
}
