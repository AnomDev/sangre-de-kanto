import { useCallback, useEffect, useState } from 'react';

/** Elemento que se pone a pantalla completa: el marco (iframe) que contiene el juego si está incrustado, o la propia página si está suelto. */
function fullscreenTarget(): HTMLElement {
  try {
    // No vale `instanceof HTMLElement`: el marco pertenece al documento padre y allí HTMLElement es otro constructor.
    const frame = window.frameElement;
    if (frame !== null && typeof (frame as HTMLElement).requestFullscreen === 'function') return frame as HTMLElement;
  } catch {
    // Marco de otro origen: no se puede acceder, se usa la propia página.
  }
  return document.documentElement;
}

export interface FullscreenControl {
  /** El navegador permite la pantalla completa en este contexto. */
  readonly supported: boolean;
  readonly active: boolean;
  toggle(): void;
}

/**
 * Pantalla completa del juego. Funciona igual suelto que incrustado en un marco (en ese caso el que pasa a pantalla completa
 * es el marco, de modo que el botón de la página que lo incrusta y el del juego comparten estado). La tecla F alterna el modo; Esc lo cierra (lo hace el navegador).
 */
export function useFullscreen(): FullscreenControl {
  const [active, setActive] = useState(false);
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled === true;

  useEffect(() => {
    const target = fullscreenTarget();
    const owner = target.ownerDocument;
    const sync = (): void => setActive(owner.fullscreenElement === target || document.fullscreenElement !== null);
    sync();
    owner.addEventListener('fullscreenchange', sync);
    document.addEventListener('fullscreenchange', sync);
    return () => {
      owner.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('fullscreenchange', sync);
    };
  }, []);

  const toggle = useCallback(() => {
    const target = fullscreenTarget();
    const owner = target.ownerDocument;
    if (owner.fullscreenElement !== null) {
      void owner.exitFullscreen().catch(() => undefined);
      return;
    }
    if (document.fullscreenElement !== null) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    void target.requestFullscreen().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!supported) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key.toLowerCase() !== 'f' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [supported, toggle]);

  return { supported, active, toggle };
}
