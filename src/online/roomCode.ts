/** Longitud del código de sala (p. ej. KNT42). */
export const ROOM_CODE_LENGTH = 5;

/** Letras y cifras sin las que se confunden al leerlas o dictarlas: sin 0/O, 1/I/L. 30 símbolos. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const ROOM_CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

/** Índice aleatorio uniforme en [0, limit) con `crypto` (descarta los valores que sesgarían el reparto). */
function secureIndex(limit: number): number {
  const range = 256 - (256 % limit);
  const buffer = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    if (buffer[0] < range) return buffer[0] % limit;
  }
}

/**
 * Genera un código legible de 5 caracteres. Por defecto usa `crypto`; `random` (valores en [0, 1)) permite fijar el resultado
 * en las pruebas.
 */
export function generateRoomCode(random?: () => number): string {
  let code = '';
  for (let index = 0; index < ROOM_CODE_LENGTH; index++) {
    const position = random === undefined ? secureIndex(ROOM_CODE_ALPHABET.length) : Math.min(ROOM_CODE_ALPHABET.length - 1, Math.floor(random() * ROOM_CODE_ALPHABET.length));
    code += ROOM_CODE_ALPHABET[position];
  }
  return code;
}

/** Deja el texto escrito por el usuario en forma de código: sin espacios ni guiones y en mayúsculas. */
export const normalizeRoomCode = (raw: string): string => raw.replace(/[\s-]+/g, '').toUpperCase();

/** Un código es válido si tiene exactamente 5 caracteres del alfabeto de salas. Se usa antes de construir ninguna ruta de Firebase. */
export const isValidRoomCode = (code: string): boolean => ROOM_CODE_PATTERN.test(code);
