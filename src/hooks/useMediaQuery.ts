import { useSyncExternalStore } from 'react';

/**
 * Si una media query se cumple ahora y mientras cambie (girar el móvil, redimensionar la ventana). Fuera de un navegador (pruebas, render en servidor)
 * devuelve `fallback`.
 */
export function useMediaQuery(query: string, fallback = false): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : fallback),
    () => fallback,
  );
}

/** Pantalla pequeña o táctil: ahí las ilustraciones se pintan a 60-100 px y no compensa descargar el arte oficial (unos 130 KB por carta). */
export const COMPACT_ART_QUERY = '(max-width: 900px), (pointer: coarse)';

/** Dos paneles lado a lado caben a partir de este ancho; por debajo se enseñan de uno en uno con pestañas. */
export const WIDE_LAYOUT_QUERY = '(min-width: 820px)';
