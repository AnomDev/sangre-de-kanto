import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n/index.ts';
import { APP_VERSION } from '../version.ts';

/** Lo que dura el fundido de salida desde que el jugador toca hasta que aparece el menú. */
export const SPLASH_LEAVE_MS = 350;

/** Lema que sale al pie de la pantalla de bienvenida. */
export const SPLASH_SLOGAN = 'AnomDev · From Segovia with ❤️ to the world';

/** Teclas que no cuentan como «entrar»: las que solo modifican a otra (Mayús, Ctrl, Alt...) o recargan la página (F5). */
const IGNORED_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Tab', 'F5', 'F11', 'F12']);

interface SplashProps {
  /** Se llama una sola vez, cuando el jugador toca (clic, toque o tecla) y termina el fundido de salida. */
  readonly onDone: () => void;
}

/**
 * Pantalla de bienvenida al abrir el juego: emblema, título y el lema al pie. No avanza sola: se queda hasta que el jugador toca la pantalla
 * (clic, toque o cualquier tecla) y entonces da paso al menú.
 */
export function Splash({ onDone }: SplashProps) {
  const [leaving, setLeaving] = useState(false);
  const callback = useRef(onDone);
  const started = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    callback.current = onDone;
  }, [onDone]);

  const enter = useCallback(() => {
    if (started.current) return;
    started.current = true;
    setLeaving(true);
    timer.current = window.setTimeout(() => callback.current(), SPLASH_LEAVE_MS);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (IGNORED_KEYS.has(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
      enter();
    };
    /* `click` y no `pointerdown`: con un toque, el clic llega después de soltar el dedo y, si el menú ya estuviera montado, caería sobre uno de sus botones. */
    window.addEventListener('click', enter);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', enter);
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(timer.current);
    };
  }, [enter]);

  return (
    <main data-splash data-leaving={leaving ? 'true' : undefined} aria-label={t('Sangre de Kanto')} className="splash app-root app-bg menu-bg relative flex w-full flex-col items-center justify-center gap-1 overflow-hidden px-6 text-center text-slate-100">
      <span className="animate-pop relative mb-8 block">
        <span className="relative block scale-[1.7] sm:scale-[2]">
          <span aria-hidden="true" className="splash-halo" />
          <span aria-hidden="true" className="menu-emblem" />
        </span>
      </span>
      <h1 data-splash-title className="menu-title animate-rise text-5xl sm:text-7xl" style={{ animationDelay: '0.2s' }}>{t('Sangre de Kanto')}</h1>
      <button
        type="button"
        data-splash-skip
        onClick={enter}
        className="splash-prompt mt-8 rounded-lg px-4 py-2 text-sm font-bold uppercase tracking-[0.25em] text-amber-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        {t('Toca para entrar')}
      </button>
      <p data-splash-slogan className="animate-fade absolute inset-x-0 bottom-0 px-4 pt-2 text-xs text-slate-400 sm:text-sm" style={{ animationDelay: '0.9s', paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
        {SPLASH_SLOGAN}
      </p>
      {APP_VERSION !== '' && (
        <span data-splash-version className="animate-fade absolute right-0 top-0 px-4 pt-2 text-xs tabular-nums text-slate-500 sm:text-sm" style={{ animationDelay: '0.9s', paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}>
          v{APP_VERSION}
        </span>
      )}
    </main>
  );
}
