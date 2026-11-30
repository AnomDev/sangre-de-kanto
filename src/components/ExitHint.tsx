import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n/index.ts';
import { useLanguage } from '../i18n/useLanguage.ts';
import { subscribeExitHint } from '../navigation/index.ts';

const VISIBLE_MS = 2000;

/** Aviso flotante «Pulsa atrás otra vez para salir»: sale con la primera pulsación de «atrás» en la pantalla de inicio. */
export function ExitHint() {
  useLanguage();
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const stop = subscribeExitHint(() => {
      setVisible(true);
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(() => setVisible(false), VISIBLE_MS);
    });
    return () => {
      stop();
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, []);
  if (!visible) return null;
  return (
    <div data-exit-hint role="status" className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4" style={{ bottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
      <p className="rounded-full border border-slate-500 bg-slate-900/95 px-4 py-2 text-sm font-semibold text-slate-100 shadow-lg">{t('Pulsa atrás otra vez para salir')}</p>
    </div>
  );
}
