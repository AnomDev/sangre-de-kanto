import { getApp, getApps, initializeApp } from 'firebase/app';
import type { FirebaseApp } from 'firebase/app';
import { forceLongPolling, getDatabase } from 'firebase/database';
import type { Database } from 'firebase/database';
import { WEBSOCKET_PROBE_MS, probeWebSocket, webSocketUrlFor } from './connection.ts';
import { firebaseConfig, isFirebaseConfigured, missingFirebaseSettings } from './firebaseConfig.ts';
import { t } from '../i18n/index.ts';

export { getPlayerId, getTrainerName, setTrainerName, displayName } from './identity.ts';

const APP_NAME = 'sangre-de-kanto';

/** La app de Firebase del juego (la comparten la base de datos y la autenticación). Lanza `FirebaseNotConfiguredError` si faltan credenciales. */
export function getFirebaseApp(): FirebaseApp {
  const missing = missingFirebaseSettings(firebaseConfig);
  if (missing.length > 0) throw new FirebaseNotConfiguredError(missing);
  return getApps().some((existing) => existing.name === APP_NAME) ? getApp(APP_NAME) : initializeApp({ ...firebaseConfig }, APP_NAME);
}

/** Error que se lanza al pedir la base de datos sin haber rellenado las credenciales de Firebase. */
export class FirebaseNotConfiguredError extends Error {
  readonly missing: readonly string[];
  constructor(missing: readonly string[]) {
    super(t('Firebase no está configurado. Faltan: {v1}. Rellena el archivo .env (ver .env.example) y vuelve a compilar.', { v1: missing.join(', ') }));
    this.name = 'FirebaseNotConfiguredError';
    this.missing = missing;
  }
}

/** El multijugador online solo está disponible con las credenciales de Firebase rellenas. */
export { isOnlineAvailable } from './availability.ts';

let database: Database | null = null;
let preparation: Promise<void> | null = null;
let mode: 'websocket' | 'longpolling' = 'websocket';

/** Cómo se conecta el juego a Firebase: WebSocket, o long polling si la red no deja abrir WebSockets. */
export const connectionMode = (): 'websocket' | 'longpolling' => mode;

/**
 * Prepara la conexión: comprueba si el WebSocket de Firebase llega a abrirse y, si no (típico de proxies y cortafuegos de empresa, que dejan
 * la conexión colgada), obliga al SDK a usar long polling, que va por HTTPS normal. Hay que esperarla antes de la primera operación; se
 * ejecuta una sola vez y nunca lanza (sin credenciales no hace nada).
 */
export function prepareConnection(): Promise<void> {
  preparation ??= (async () => {
    if (database !== null || !isFirebaseConfigured()) return;
    const url = webSocketUrlFor(firebaseConfig.databaseURL);
    if (url === null) return;
    if (await probeWebSocket(url, WEBSOCKET_PROBE_MS)) return;
    try {
      forceLongPolling();
      mode = 'longpolling';
    } catch {
      // si el SDK ya estaba conectado no se puede cambiar de modo
    }
  })();
  return preparation;
}

/**
 * Base de datos de Realtime Database. Se inicializa la primera vez que se pide (nunca al abrir el juego contra la IA, que no
 * necesita red) y se reutiliza después. Lanza `FirebaseNotConfiguredError` si faltan credenciales.
 */
export function getFirebaseDatabase(): Database {
  if (database !== null) return database;
  database = getDatabase(getFirebaseApp());
  return database;
}
