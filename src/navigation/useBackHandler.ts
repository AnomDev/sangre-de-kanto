import { useEffect, useRef } from 'react';
import { backController } from './index.ts';

/**
 * Mientras `enabled` sea verdadero, el botón «atrás» del móvil ejecuta `handler` (retroceder una pantalla, cerrar un diálogo...).
 * Si hay varias pantallas o diálogos abiertos a la vez, atiende primero el último que se abrió.
 */
export function useBackHandler(enabled: boolean, handler: () => void): void {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (!enabled) return undefined;
    return backController.register(() => latest.current());
  }, [enabled]);
}
