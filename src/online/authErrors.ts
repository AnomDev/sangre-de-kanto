export type AuthMode = 'login' | 'register';

export const MIN_PASSWORD_LENGTH = 6;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Comprueba el formulario antes de llamar a Firebase. Devuelve el motivo en español, o null si es válido. */
export function validateCredentials(email: string, password: string, mode: AuthMode): string | null {
  const clean = email.trim();
  if (clean === '') return 'Escribe tu correo electrónico.';
  if (clean.length > 120 || !EMAIL_PATTERN.test(clean)) return 'El correo no parece válido (por ejemplo, ash@correo.com).';
  if (password === '') return 'Escribe tu contraseña.';
  if (mode === 'register' && password.length < MIN_PASSWORD_LENGTH) return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (password.length > 200) return 'La contraseña es demasiado larga.';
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
      return 'El correo no parece válido.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'Correo o contraseña incorrectos.';
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta con ese correo. Inicia sesión en su lugar.';
    case 'auth/weak-password':
      return `La contraseña es demasiado débil: usa al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
    case 'auth/user-disabled':
      return 'Esta cuenta está desactivada.';
    case 'auth/network-request-failed':
      return 'No hay conexión con Firebase. Comprueba tu red e inténtalo de nuevo.';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'El inicio de sesión con correo no está activado en el proyecto de Firebase: actívalo en Authentication > Método de acceso > Correo electrónico/contraseña.';
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/invalid-api-key':
      return 'La clave de la API de Firebase no es válida: revisa VITE_FIREBASE_API_KEY y vuelve a compilar.';
    case 'auth/missing-email':
      return 'Escribe tu correo electrónico.';
    case 'auth/requires-recent-login':
      return 'Por seguridad, vuelve a iniciar sesión.';
    default: {
      const message = error instanceof Error ? error.message : '';
      return message === '' ? 'No se pudo completar la operación. Inténtalo de nuevo.' : `No se pudo completar la operación: ${message}`;
    }
  }
}
