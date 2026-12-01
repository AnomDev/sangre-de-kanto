import { get, ref, set } from 'firebase/database';
import { getFirebaseDatabase } from './firebaseService.ts';

const avatarPath = (uid: string): string => `avatars/${uid}`;

/** Lee una vez la foto de perfil de la cuenta (el valor crudo; `isAvatar` lo valida). */
export async function readAvatar(uid: string): Promise<unknown> {
  return (await get(ref(getFirebaseDatabase(), avatarPath(uid)))).val() as unknown;
}

/** Guarda la foto de perfil de la cuenta, o la borra con null. */
export function writeAvatar(uid: string, avatar: string | null): Promise<void> {
  return set(ref(getFirebaseDatabase(), avatarPath(uid)), avatar);
}
