import { browserLocalPersistence, browserSessionPersistence, createUserWithEmailAndPassword, indexedDBLocalPersistence, initializeAuth, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import type { Auth } from 'firebase/auth';
import { getFirebaseApp, isOnlineAvailable } from './firebaseService.ts';
import { setAccountId } from './identity.ts';

/** La cuenta con la que se ha iniciado sesión. */
export interface AccountUser {
  readonly uid: string;
  readonly email: string;
}

let auth: Auth | null = null;

/**
 * Autenticación de Firebase, solo con correo y contraseña. Se inicializa sin el «resolver» de ventanas emergentes y redirecciones a propósito:
 * así no carga scripts ni marcos de Google (la política de seguridad del servidor no los permite) y el paquete pesa menos. La sesión se recuerda
 * en este navegador (IndexedDB, con respaldo en localStorage).
 */
export function getFirebaseAuth(): Auth {
  auth ??= initializeAuth(getFirebaseApp(), { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] });
  return auth;
}

/** Las cuentas solo existen con las credenciales de Firebase rellenas. */
export const isAccountsAvailable = (): boolean => isOnlineAvailable();

const toUser = (user: { readonly uid: string; readonly email: string | null }): AccountUser => ({ uid: user.uid, email: user.email ?? '' });

/**
 * Avisa de la cuenta actual (o null) al abrir y cada vez que cambia. Mientras haya cuenta, el id de jugador pasa a ser el de la cuenta
 * (`getPlayerId`). Devuelve la función que cancela el aviso.
 */
export function watchAccount(onUser: (user: AccountUser | null) => void, onError?: (error: Error) => void): () => void {
  return onAuthStateChanged(
    getFirebaseAuth(),
    (user) => {
      setAccountId(user === null ? null : user.uid);
      onUser(user === null ? null : toUser(user));
    },
    (error) => onError?.(error),
  );
}

export async function registerAccount(email: string, password: string): Promise<AccountUser> {
  const credential = await createUserWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
  try {
    await sendEmailVerification(credential.user);
  } catch {
    // la cuenta ya existe: si el correo de verificación no sale, no se deshace el registro
  }
  return toUser(credential.user);
}

export async function loginAccount(email: string, password: string): Promise<AccountUser> {
  const credential = await signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
  return toUser(credential.user);
}

export async function logoutAccount(): Promise<void> {
  await signOut(getFirebaseAuth());
  setAccountId(null);
}

/** Envía el correo para restablecer la contraseña. */
export function requestPasswordReset(email: string): Promise<void> {
  return sendPasswordResetEmail(getFirebaseAuth(), email.trim());
}
