import { useCallback, useEffect, useState } from 'react';
import type { AccountUser } from '../online/auth.ts';
import { describeAuthError } from '../online/authErrors.ts';
import { isOnlineAvailable } from '../online/availability.ts';

export interface AuthState {
  /** `loading` mientras se recupera una sesión guardada en este navegador; `ready` en cuanto se sabe si hay cuenta o se juega como invitado. */
  readonly status: 'loading' | 'ready';
  readonly user: AccountUser | null;
  /** Las cuentas necesitan las credenciales de Firebase. */
  readonly available: boolean;
  readonly error: string | null;
}

export interface AuthApi extends AuthState {
  /** Empieza a comprobar la sesión (carga Firebase). Se llama al abrir la pantalla de cuenta o el multijugador. */
  connect(): void;
}

/** Tiempo máximo esperando a Firebase Auth antes de seguir como invitado (la sesión, si llega más tarde, se recoge igualmente). */
export const AUTH_WAIT_MS = 8000;

/** Marca de que en este navegador hubo una sesión iniciada: solo así se carga Firebase al arrancar. Sin ella, el invitado no descarga nada de Firebase. */
export const SESSION_HINT_KEY = 'sangre_de_kanto_sesion_v1';

const readHint = (): boolean => {
  try {
    return localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
};

const writeHint = (signedIn: boolean): void => {
  try {
    if (signedIn) localStorage.setItem(SESSION_HINT_KEY, '1');
    else localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // sin almacenamiento: la próxima vez se arrancará como invitado y la sesión se recogerá al abrir la cuenta
  }
};

/**
 * Sesión de la cuenta. El SDK de Firebase (unos 100 KB comprimidos) solo se descarga si había una sesión en este navegador o si el jugador abre la
 * pantalla de cuenta: quien juega como invitado arranca sin él. Sin Firebase configurado no hay cuentas y siempre se juega como invitado.
 */
export function useAuth(): AuthApi {
  const available = isOnlineAvailable();
  const [wanted, setWanted] = useState(() => available && readHint());
  const [state, setState] = useState<AuthState>(() => ({ status: available && readHint() ? 'loading' : 'ready', user: null, available, error: null }));
  const connect = useCallback(() => {
    if (available) setWanted(true);
  }, [available]);

  useEffect(() => {
    if (!wanted) return undefined;
    let cancelled = false;
    let stop: () => void = () => undefined;
    const timer = window.setTimeout(() => setState((previous) => (previous.status === 'loading' ? { ...previous, status: 'ready' } : previous)), AUTH_WAIT_MS);
    const fail = (error: unknown): void => {
      if (!cancelled) setState({ status: 'ready', user: null, available, error: describeAuthError(error) });
    };
    import('../online/auth.ts')
      .then((auth) => {
        if (cancelled) return;
        try {
          stop = auth.watchAccount(
            (user) => {
              writeHint(user !== null);
              setState({ status: 'ready', user, available, error: null });
            },
            fail,
          );
        } catch (error) {
          fail(error);
        }
      })
      .catch(fail);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stop();
    };
  }, [wanted, available]);

  return { ...state, connect };
}
