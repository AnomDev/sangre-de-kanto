/** Resultado de pulsar «atrás»: lo gestionó una pantalla o diálogo, se avisa de que otra pulsación sale, o se sale de la aplicación. */
export type BackResult = 'handled' | 'hint' | 'exit';

export interface BackControllerOptions {
  /** Cierra la aplicación (solo se llama tras dos pulsaciones seguidas en la pantalla de inicio). */
  readonly exit: () => void;
  /** Avisa al jugador de que otra pulsación saldrá. */
  readonly onHint: () => void;
  readonly now?: () => number;
  /** Margen, en milisegundos, para la segunda pulsación. */
  readonly windowMs?: number;
}

export interface BackController {
  /** Registra el manejador de una pantalla o diálogo abierto; el último en registrarse es el primero en recibir «atrás». Devuelve la función que lo retira. */
  readonly register: (run: () => void) => () => void;
  /** Número de manejadores activos (0 = estás en la pantalla de inicio). */
  readonly depth: () => number;
  /** El botón «atrás» del móvil. */
  readonly back: () => BackResult;
}

/**
 * Lleva la cuenta de qué pantallas y diálogos están abiertos para que «atrás» retroceda un paso en lugar de cerrar la aplicación.
 * Sin ninguno abierto (pantalla de inicio) hace falta pulsar dos veces seguidas para salir: la primera avisa y la segunda sale.
 */
export function createBackController(options: BackControllerOptions): BackController {
  const handlers: { readonly run: () => void }[] = [];
  const now = options.now ?? Date.now;
  const windowMs = options.windowMs ?? 2000;
  let hintedAt = Number.NEGATIVE_INFINITY;
  return {
    register(run) {
      const entry = { run };
      handlers.push(entry);
      return () => {
        const index = handlers.lastIndexOf(entry);
        if (index >= 0) handlers.splice(index, 1);
      };
    },
    depth: () => handlers.length,
    back() {
      const top = handlers[handlers.length - 1];
      if (top !== undefined) {
        top.run();
        return 'handled';
      }
      const at = now();
      if (at - hintedAt <= windowMs) {
        hintedAt = Number.NEGATIVE_INFINITY;
        options.exit();
        return 'exit';
      }
      hintedAt = at;
      options.onHint();
      return 'hint';
    },
  };
}
