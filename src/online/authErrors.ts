import { t } from '../i18n/index.ts';
export type AuthMode = 'login' | 'register';

export const MIN_PASSWORD_LENGTH = 8;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Contraseñas muy usadas que no se aceptan al registrarse (en minúsculas). */
const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  '12345678', '123456789', '1234567890', '12341234', '87654321', '11111111', '00000000', 'password', 'password1', 'password123', 'passw0rd',
  'qwertyui', 'qwerty123', 'qwertyuiop', 'asdfghjk', 'abcd1234', 'abc12345', 'iloveyou', 'letmein1', 'welcome1', 'admin123',
  'contrasena', 'contrasena1', 'contraseña', 'contraseña1', 'pokemon1', 'pokemon123', 'pikachu1', 'pikachu123',
]);

/** Contraseña demasiado fácil de adivinar: de la lista de comunes, un solo carácter repetido o igual al correo (o a su parte local). */
function isWeakPassword(password: string, email: string): boolean {
  const lower = password.toLowerCase();
  const address = email.toLowerCase();
  return COMMON_PASSWORDS.has(lower) || /^(.)\1+$/u.test(password) || lower === address || lower === address.split('@')[0];
}

/** Comprueba el formulario antes de llamar a Firebase. Devuelve el motivo en español, o null si es válido. */
export function validateCredentials(email: string, password: string, mode: AuthMode): string | null {
  const clean = email.trim();
  if (clean === '') return t('Escribe tu correo electrónico.');
  if (clean.length > 120 || !EMAIL_PATTERN.test(clean)) return t('El correo no parece válido (por ejemplo, ash@correo.com).');
  if (password === '') return t('Escribe tu contraseña.');
  if (mode === 'register' && password.length < MIN_PASSWORD_LENGTH) return t('La contraseña debe tener al menos {MIN_PASSWORD_LENGTH} caracteres.', { MIN_PASSWORD_LENGTH: MIN_PASSWORD_LENGTH });
  if (mode === 'register' && isWeakPassword(password, clean)) return t('Esa contraseña es demasiado fácil de adivinar. Elige otra menos común.');
  if (password.length > 200) return t('La contraseña es demasiado larga.');
  return null;
}

/** Lo que devuelve Firebase Auth en un error: un `code` como `auth/wrong-password`. */
const codeOf = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && typeof (error as { code?: unknown }).code === 'string') return (error as { code: string }).code;
  return '';
};

/** Mensaje comprensible para un error de Firebase Auth. */
export function describeAuthError(error: unknown): string {
  switch (codeOf(error)) {
    case 'auth/invalid-email':
      return t('El correo no parece válido.');
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return t('Correo o contraseña incorrectos.');
    case 'auth/email-already-in-use':
      // no se confirma que el correo ya tenga cuenta: con un mensaje distinto, cualquiera podría averiguar qué correos están registrados
      return t('No se pudo crear la cuenta con esos datos. Si ya te registraste con ese correo, inicia sesión.');
    case 'auth/weak-password':
      return t('La contraseña es demasiado débil: usa al menos {MIN_PASSWORD_LENGTH} caracteres.', { MIN_PASSWORD_LENGTH: MIN_PASSWORD_LENGTH });
    case 'auth/too-many-requests':
      return t('Demasiados intentos. Espera unos minutos y vuelve a probar.');
    case 'auth/user-disabled':
      return t('Esta cuenta está desactivada.');
    case 'auth/network-request-failed':
      return t('No hay conexión con Firebase. Comprueba tu red e inténtalo de nuevo.');
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return t('El inicio de sesión con correo no está activado en el proyecto de Firebase: actívalo en Authentication > Método de acceso > Correo electrónico/contraseña.');
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/invalid-api-key':
      return t('La clave de la API de Firebase no es válida: revisa VITE_FIREBASE_API_KEY y vuelve a compilar.');
    case 'auth/missing-email':
      return t('Escribe tu correo electrónico.');
    case 'auth/requires-recent-login':
      return t('Por seguridad, vuelve a iniciar sesión.');
    default: {
      const message = error instanceof Error ? error.message : '';
      return message === '' ? t('No se pudo completar la operación. Inténtalo de nuevo.') : t('No se pudo completar la operación: {message}', { message: message });
    }
  }
}
