/** Subconjunto de `Storage` que usa la identidad (permite probarla sin navegador). */
export interface IdentityStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const PLAYER_ID_KEY = 'sangre_de_kanto_player_id_v1';
export const TRAINER_NAME_KEY = 'sangre_de_kanto_entrenador_v1';
export const MAX_NAME_LENGTH = 20;

/** Id de jugador válido como clave de Firebase (sin `. $ # [ ] /`) y con longitud acotada. */
const PLAYER_ID_PATTERN = /^p[a-z0-9]{12,40}$/;

const safe = <T>(action: () => T, fallback: T): T => {
  try {
    return action();
  } catch {
    return fallback;
  }
};

/** `sessionStorage` (una pestaña = un jugador, así se prueba con dos pestañas del mismo navegador) o null si no está disponible. */
export const sessionStore = (): IdentityStorage | null => safe(() => (typeof sessionStorage === 'undefined' ? null : sessionStorage), null);

/** `localStorage` (el nombre del entrenador se recuerda entre sesiones) o null si no está disponible. */
export const persistentStore = (): IdentityStorage | null => safe(() => (typeof localStorage === 'undefined' ? null : localStorage), null);

/** Genera un id nuevo: `p` + 24 caracteres hexadecimales aleatorios. */
export function createPlayerId(random: () => number = Math.random): string {
  let id = 'p';
  const cryptoSource = typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function' ? crypto : null;
  if (cryptoSource !== null) {
    const bytes = cryptoSource.getRandomValues(new Uint8Array(12));
    for (const byte of bytes) id += byte.toString(16).padStart(2, '0');
    return id;
  }
  for (let index = 0; index < 24; index++) id += Math.floor(random() * 16).toString(16);
  return id;
}

let memoryId: string | null = null;
let accountId: string | null = null;

/**
 * Id de jugador de una cuenta: `p` + el uid de Firebase en minúsculas y solo con letras y números (cumple `PLAYER_ID_PATTERN`).
 * Es estable entre pestañas, navegadores y dispositivos, y no se puede suplantar sin iniciar sesión con esa cuenta. Devuelve null si el uid no sirve.
 */
export function accountPlayerId(uid: string): string | null {
  const clean = uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40);
  const id = `p${clean}`;
  return PLAYER_ID_PATTERN.test(id) ? id : null;
}

/** Fija (o quita, con null) la cuenta con la que se ha iniciado sesión: mientras haya una, `getPlayerId` devuelve el id de la cuenta. */
export function setAccountId(uid: string | null): void {
  accountId = uid === null ? null : accountPlayerId(uid);
}

/**
 * Id del jugador. Con una cuenta iniciada es el de la cuenta (`accountPlayerId`). Sin cuenta (modo invitado) es el de esta pestaña: se guarda
 * en `sessionStorage`, así que recargar la página lo conserva pero otra pestaña (o navegador) recibe uno distinto. Si lo guardado no tiene la
 * forma esperada se descarta y se crea otro. Sin almacenamiento disponible se mantiene en memoria mientras la página siga abierta.
 */
export function getPlayerId(storage: IdentityStorage | null = sessionStore()): string {
  if (accountId !== null) return accountId;
  if (storage === null) {
    memoryId ??= createPlayerId();
    return memoryId;
  }
  const stored = safe(() => storage.getItem(PLAYER_ID_KEY), null);
  if (stored !== null && PLAYER_ID_PATTERN.test(stored)) return stored;
  const id = createPlayerId();
  safe(() => storage.setItem(PLAYER_ID_KEY, id), undefined);
  return id;
}

/** Nombre apto para mostrarse: sin caracteres de control, con espacios normalizados y como mucho `MAX_NAME_LENGTH` caracteres. */
export function sanitizeName(raw: string): string {
  const clean = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(clean).slice(0, MAX_NAME_LENGTH).join('').trim();
}

/** Nombre de entrenador guardado en este navegador; cadena vacía si no hay ninguno (es opcional). */
export function getTrainerName(storage: IdentityStorage | null = persistentStore()): string {
  if (storage === null) return '';
  return sanitizeName(safe(() => storage.getItem(TRAINER_NAME_KEY), null) ?? '');
}

/** Guarda el nombre (ya saneado) y lo devuelve. Un nombre vacío es válido: significa «sin nombre». */
export function setTrainerName(raw: string, storage: IdentityStorage | null = persistentStore()): string {
  const name = sanitizeName(raw);
  if (storage !== null) safe(() => storage.setItem(TRAINER_NAME_KEY, name), undefined);
  return name;
}

/** Cómo mostrar a un jugador: su nombre o, si no lo puso, un texto genérico. */
export const displayName = (name: string | null | undefined, fallback: string): string => {
  const clean = sanitizeName(name ?? '');
  return clean === '' ? fallback : clean;
};
