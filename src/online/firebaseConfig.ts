/** Configuración del proyecto de Firebase (Realtime Database) para el modo multijugador online. */
export interface FirebaseSettings {
  readonly apiKey: string;
  readonly authDomain: string;
  readonly databaseURL: string;
  readonly projectId: string;
  readonly storageBucket: string;
  readonly messagingSenderId: string;
  readonly appId: string;
}

/** Valor que llevan los campos hasta que se pegan las credenciales reales. */
export const PLACEHOLDER = 'PEGA_AQUI';

type EnvMap = Readonly<Record<string, string | undefined>>;

/**
 * Lee la configuración de las variables `VITE_FIREBASE_*` (archivo `.env` junto al `package.json`; ver `.env.example`).
 * Los campos que falten quedan con `PEGA_AQUI`. Recibe el entorno para poder probarse sin Vite.
 */
export function readFirebaseSettings(env: EnvMap): FirebaseSettings {
  const read = (name: string): string => {
    const value = env[`VITE_FIREBASE_${name}`]?.trim();
    return value === undefined || value === '' ? PLACEHOLDER : value;
  };
  return {
    apiKey: read('API_KEY'),
    authDomain: read('AUTH_DOMAIN'),
    databaseURL: read('DATABASE_URL'),
    projectId: read('PROJECT_ID'),
    storageBucket: read('STORAGE_BUCKET'),
    messagingSenderId: read('MESSAGING_SENDER_ID'),
    appId: read('APP_ID'),
  };
}

/** Campos imprescindibles para usar Realtime Database; el resto de la configuración es opcional para este juego. */
const REQUIRED: readonly (keyof FirebaseSettings)[] = ['apiKey', 'databaseURL', 'projectId', 'appId'];

/** Nombres de las variables de entorno que faltan (vacías o con el placeholder). Vacío si la configuración está completa. */
export function missingFirebaseSettings(settings: FirebaseSettings): string[] {
  const names: Record<keyof FirebaseSettings, string> = {
    apiKey: 'VITE_FIREBASE_API_KEY',
    authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
    databaseURL: 'VITE_FIREBASE_DATABASE_URL',
    projectId: 'VITE_FIREBASE_PROJECT_ID',
    storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
    messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
    appId: 'VITE_FIREBASE_APP_ID',
  };
  return REQUIRED.filter((key) => settings[key] === PLACEHOLDER || !isHttpsOrFirebase(key, settings[key])).map((key) => names[key]);
}

/** La URL de la base de datos debe ser https://...; el resto de campos solo deben ser texto no vacío. */
function isHttpsOrFirebase(key: keyof FirebaseSettings, value: string): boolean {
  if (key !== 'databaseURL') return value !== '';
  return /^https:\/\/[\w.-]+\.(firebaseio\.com|firebasedatabase\.app)\/?$/.test(value);
}

export const isFirebaseConfigured = (settings: FirebaseSettings = firebaseConfig): boolean => missingFirebaseSettings(settings).length === 0;

const viteEnv = (import.meta as { env?: EnvMap }).env ?? {};

/** Configuración activa de la aplicación. */
export const firebaseConfig: FirebaseSettings = readFirebaseSettings(viteEnv);
