import { useFullscreen } from '../hooks/useFullscreen.ts';
import { useMediaQuery } from '../hooks/useMediaQuery.ts';
import { t } from '../i18n/index.ts';

/** Dispositivos con pantalla táctil como puntero principal (móvil y tableta): allí la pantalla completa no aporta nada y el botón sobra. */
const TOUCH_DEVICE_QUERY = '(pointer: coarse)';

/** Botón de pantalla completa (también con la tecla F). No se dibuja si el navegador no la permite ni en móviles o tabletas. */
export function FullscreenButton() {
  const { supported, active, toggle } = useFullscreen();
  const touchDevice = useMediaQuery(TOUCH_DEVICE_QUERY, false);
  if (!supported || touchDevice) return null;
  return (
    <button
      type="button"
      data-fullscreen
      aria-pressed={active}
      aria-label={active ? t('Salir de la pantalla completa') : t('Pantalla completa')}
      title={active ? t('Salir de la pantalla completa (F o Esc)') : t('Pantalla completa (F)')}
      onClick={toggle}
      className={`shrink-0 rounded-lg border px-2 py-1 text-[0.7rem] font-semibold leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${active ? 'border-emerald-400 bg-emerald-900/50 text-emerald-200' : 'border-slate-600 bg-slate-900 text-slate-200 hover:border-slate-300 hover:text-white'}`}
    >
      <span aria-hidden="true">{active ? '⤡' : '⛶'}</span>
      <span className="hidden min-[520px]:inline"> {active ? t('Salir') : t('Pantalla completa')}</span>
    </button>
  );
}
