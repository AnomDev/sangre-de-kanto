import type { PackBackend } from '../game/packs.ts';

/** El sobre diario en la nube, cargando Firebase solo cuando de verdad hace falta (igual que `lazyCloud`). */
export const lazyPack: PackBackend = {
  write: async (uid, state) => (await import('./cloudStore.ts')).writePack(uid, state),
  watchOffset: (onOffset) => {
    let stop: () => void = () => undefined;
    let cancelled = false;
    void import('./cloudStore.ts').then((store) => {
      if (!cancelled) stop = store.watchServerOffset(onOffset);
    });
    return () => {
      cancelled = true;
      stop();
    };
  },
};
