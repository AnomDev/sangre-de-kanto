import type { CloudBackend } from '../game/cloudSync.ts';

/**
 * La nube de la cuenta, cargando Firebase solo cuando de verdad hace falta (con la sesión iniciada). Quien juega como invitado no descarga el SDK:
 * son unos 100 KB comprimidos que el arranque se ahorra.
 */
export const lazyCloud: CloudBackend = {
  read: async (uid) => (await import('./cloudStore.ts')).readCloud(uid),
  write: async (uid, state) => (await import('./cloudStore.ts')).writeCloud(uid, state),
  watch: (uid, onData) => {
    let stop: () => void = () => undefined;
    let cancelled = false;
    void import('./cloudStore.ts').then((store) => {
      if (!cancelled) stop = store.watchCloud(uid, onData);
    });
    return () => {
      cancelled = true;
      stop();
    };
  },
};

/** Prepara la conexión con Firebase (decide WebSocket o long polling) la primera vez. */
export const prepareLazy = async (): Promise<void> => (await import('./firebaseService.ts')).prepareConnection();
