import { get, limitToLast, orderByChild, query, ref, runTransaction, serverTimestamp, set, startAt } from 'firebase/database';
import { nameKey } from './profile.ts';
import type { PublicProfile } from './profile.ts';
import { getFirebaseDatabase } from './firebaseService.ts';

export const profilePath = (uid: string): string => `profiles/${uid}`;
export const namePath = (name: string): string => `names/${nameKey(name)}`;

/** Lee una vez el perfil público de la cuenta (el valor crudo; `parseProfile` lo valida). */
export async function readProfile(uid: string): Promise<unknown> {
  const snapshot = await get(ref(getFirebaseDatabase(), profilePath(uid)));
  return snapshot.val() as unknown;
}

/**
 * Reserva el nombre para esta cuenta. Los nombres no se repiten (sin distinguir mayúsculas) y, una vez reservado, nadie puede cambiarlo ni soltarlo:
 * lo garantizan las reglas de la base de datos, no solo esta pantalla.
 */
export async function claimName(uid: string, name: string): Promise<'ok' | 'taken'> {
  // transacción: la comprobación y la escritura son una sola operación atómica, así que dos jugadores no pueden reservar el mismo nombre a la vez
  const result = await runTransaction(ref(getFirebaseDatabase(), namePath(name)), (current: unknown) => (current === null || current === undefined ? uid : undefined));
  if (result.committed) return 'ok';
  return (result.snapshot.val() as unknown) === uid ? 'ok' : 'taken';
}

/** Publica el perfil de la cuenta (el nombre ya tiene que estar reservado). */
export function writeProfile(uid: string, profile: PublicProfile): Promise<void> {
  return set(ref(getFirebaseDatabase(), profilePath(uid)), { ...profile, at: serverTimestamp() });
}

/** Los jugadores con más victorias (el desempate fino lo hace `rankProfiles`). */
export async function readRanking(limit: number): Promise<{ readonly uid: string; readonly raw: unknown }[]> {
  const snapshot = await get(query(ref(getFirebaseDatabase(), 'profiles'), orderByChild('wins'), limitToLast(limit)));
  const rows: { uid: string; raw: unknown }[] = [];
  snapshot.forEach((child) => {
    rows.push({ uid: child.key ?? '', raw: child.val() as unknown });
  });
  return rows;
}

/** Los jugadores con al menos `minWins` victorias (los `limit` mejores de ellos): todos los que van por delante de alguien, o empatados con él. */
export async function readRankingFrom(minWins: number, limit: number): Promise<{ readonly uid: string; readonly raw: unknown }[]> {
  const snapshot = await get(query(ref(getFirebaseDatabase(), 'profiles'), orderByChild('wins'), startAt(minWins), limitToLast(limit)));
  const rows: { uid: string; raw: unknown }[] = [];
  snapshot.forEach((child) => {
    rows.push({ uid: child.key ?? '', raw: child.val() as unknown });
  });
  return rows;
}
