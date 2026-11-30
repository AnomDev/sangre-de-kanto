import { t } from '../i18n/index.ts';
/** Segundos que se espera a Firebase antes de dar la conexión por perdida (una transacción normal tarda menos de uno). */
export const ONLINE_TIMEOUT_MS = 15000;

/** La operación no recibió respuesta de Firebase a tiempo: red caída, URL de base de datos equivocada o conexión bloqueada. */
export class OnlineTimeoutError extends Error {
  readonly ms: number;
  constructor(ms: number) {
    super(t('Firebase no respondió en {v1} s.', { v1: Math.round(ms / 1000) }));
    this.name = 'OnlineTimeoutError';
    this.ms = ms;
  }
}

/**
 * Espera `promise` como mucho `ms` milisegundos y, si no responde, rechaza con `OnlineTimeoutError`. El resultado que llegue
 * tarde no se pierde: se entrega a `onLate` (por ejemplo, para borrar una sala que se creó después de darla por fallida).
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, onLate?: (value: T) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      reject(new OnlineTimeoutError(ms));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        if (settled) onLate?.(value);
        else {
          settled = true;
          resolve(value);
        }
      },
      (error: unknown) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(error);
        }
      },
    );
  });
}

/** El navegador bloqueó una conexión con la base de datos de Firebase (política de seguridad del servidor que sirve el juego). */
export const isFirebaseBlockedUri = (uri: string): boolean => /^(wss?|https?):\/\/[^/:]*(firebaseio\.com|firebasedatabase\.app)(:\d+)?(\/|$)/i.test(uri);

export const FIREBASE_BLOCKED_MESSAGE =
  'El navegador está bloqueando la conexión con Firebase porque el servidor de Sancho que sirve este juego es una versión anterior y sigue en marcha. Apágalo y vuelve a abrirlo (Iniciar-Sancho: «Apagar» y después «Abrir Sancho») y recarga esta pantalla.';

export const FIREBASE_TIMEOUT_MESSAGE =
  'No se pudo conectar con Firebase (sin respuesta en 15 s). Puede ser la URL de la base de datos o una red (empresa, VPN, cortafuegos) que bloquea la conexión. Comprueba tu conexión y que VITE_FIREBASE_DATABASE_URL del .env es la URL de tu región (consola de Firebase > Realtime Database > Datos); si la cambiaste, vuelve a compilar el juego.';

/** Plazo para que el WebSocket de Firebase llegue a abrirse antes de pasar al modo alternativo (long polling). */
export const WEBSOCKET_PROBE_MS = 4000;

/**
 * Dirección del WebSocket de una base de datos de Firebase (`wss://<host>/.ws?v=5&ns=<instancia>`), o null si la URL no es válida.
 * Es el mismo punto de entrada que usa el SDK, así que si esto no abre, el SDK tampoco podrá usar WebSockets.
 */
export function webSocketUrlFor(databaseUrl: string): string | null {
  try {
    const url = new URL(databaseUrl);
    if (url.protocol !== 'https:') return null;
    return `wss://${url.host}/.ws?v=5&ns=${url.host.split('.')[0]}`;
  } catch {
    return null;
  }
}

type SocketLike = { onopen: (() => void) | null; onmessage: (() => void) | null; onerror: (() => void) | null; onclose: (() => void) | null; close: () => void };
type SocketCtor = new (url: string) => SocketLike;

/**
 * Comprueba si un WebSocket funciona de verdad en `ms` milisegundos: no basta con que abra, el servidor de Firebase tiene que enviar su saludo
 * inicial (lo hace nada más conectar). Es falso si se cierra o falla, si el navegador no los tiene o si la red lo acepta pero lo deja colgado
 * sin respuesta (lo habitual con proxies y cortafuegos de empresa).
 */
export function probeWebSocket(url: string, ms: number, Ctor: SocketCtor | undefined = typeof WebSocket === 'undefined' ? undefined : (WebSocket as unknown as SocketCtor)): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    if (Ctor === undefined) {
      resolve(false);
      return;
    }
    let socket: SocketLike | null = null;
    let done = false;
    const finish = (opened: boolean): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        socket?.close();
      } catch {
        // ya cerrado
      }
      resolve(opened);
    };
    const timer = setTimeout(() => finish(false), ms);
    try {
      socket = new Ctor(url);
      socket.onmessage = () => finish(true);
      socket.onerror = () => finish(false);
      socket.onclose = () => finish(false);
    } catch {
      finish(false);
    }
  });
}
