import { Capacitor } from '@capacitor/core';
import { createBackController } from './backController.ts';

const hintListeners = new Set<() => void>();

async function exitApp(): Promise<void> {
  const { App } = await import('@capacitor/app');
  await App.exitApp();
}

/** El controlador de «atrás» de toda la aplicación. */
export const backController = createBackController({
  exit: () => void exitApp(),
  onHint: () => {
    for (const listener of hintListeners) listener();
  },
});

/** Quien quiera enterarse de que hay que avisar «pulsa otra vez para salir» (lo pinta `ExitHint`). */
export function subscribeExitHint(listener: () => void): () => void {
  hintListeners.add(listener);
  return () => {
    hintListeners.delete(listener);
  };
}

let installed = false;

/**
 * Engancha el botón «atrás» de Android al controlador. Solo hace algo dentro de la app nativa: en un navegador no hay botón del móvil y el plugin ni se descarga.
 * Al escuchar el botón, Capacitor deja de cerrar la aplicación por su cuenta: lo decide el controlador.
 */
export function installAndroidBack(): void {
  if (installed || !Capacitor.isNativePlatform()) return;
  installed = true;
  void import('@capacitor/app').then(({ App }) => App.addListener('backButton', () => {
    backController.back();
  }));
}
