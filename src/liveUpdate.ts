const TRIED_KEY = 'sangre-de-kanto:live-update-tried';

const readTried = (): string | null => {
  try {
    return window.localStorage.getItem(TRIED_KEY);
  } catch {
    return null;
  }
};

const writeTried = (version: string): void => {
  try {
    window.localStorage.setItem(TRIED_KEY, version);
  } catch {
    // sin almacenamiento solo se pierde la protección contra reintentos
  }
};

/**
 * Actualización en vivo (Capgo) al arrancar la app: si hay una versión nueva en el canal, la descarga y la activa en el momento, sin esperar a que el jugador salga
 * de la app y la vuelva a abrir (que es lo que hace el modo `atBackground` del plugin). Cada versión se intenta una sola vez: si no llega a arrancar, el plugin vuelve
 * a la anterior y aquí no se insiste en la misma. Cualquier fallo (sin red, sin versión nueva) se ignora y el juego sigue con la que tiene.
 */
export async function applyLiveUpdate(): Promise<void> {
  const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
  await CapacitorUpdater.notifyAppReady();
  const latest = await CapacitorUpdater.getLatest();
  if (latest.url === undefined || latest.url === '' || latest.error !== undefined || latest.kind === 'up_to_date' || latest.kind === 'blocked') return;
  const current = await CapacitorUpdater.current();
  if (current.bundle.version === latest.version) return;
  if (readTried() === latest.version) return;
  const { bundles } = await CapacitorUpdater.list();
  const downloaded = bundles.find((bundle) => bundle.version === latest.version && bundle.status === 'success');
  const bundle =
    downloaded ??
    (await CapacitorUpdater.download({
      url: latest.url,
      version: latest.version,
      ...(latest.checksum === undefined ? {} : { checksum: latest.checksum }),
      ...(latest.sessionKey === undefined ? {} : { sessionKey: latest.sessionKey }),
      ...(latest.manifest === undefined ? {} : { manifest: latest.manifest }),
    }));
  writeTried(latest.version);
  await CapacitorUpdater.set({ id: bundle.id });
}
