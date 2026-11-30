import { useEffect } from 'react';
import { LANGUAGES, setLanguage, t } from '../i18n/index.ts';
import { useLanguage } from '../i18n/useLanguage.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';

interface SettingsProps {
  readonly onClose: () => void;
}

/** Ajustes del juego: de momento, el idioma de la interfaz (español o inglés). Se recuerda en este dispositivo. */
export function Settings({ onClose }: SettingsProps) {
  const language = useLanguage();
  useBackHandler(true, onClose);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div data-settings role="dialog" aria-modal="true" aria-label={t('Ajustes')} onClick={onClose} className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div onClick={(event) => event.stopPropagation()} className="w-full max-w-sm rounded-2xl border border-slate-600 bg-slate-900 p-4 text-slate-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold">{t('Ajustes')}</h2>
          <button type="button" data-settings-close onClick={onClose} aria-label={t('Cerrar')} className="rounded px-2 text-xl font-bold leading-none text-slate-300 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
            ×
          </button>
        </div>
        <p className="mb-1.5 text-[0.7rem] font-semibold uppercase tracking-wider text-slate-400">{t('Idioma')}</p>
        <div role="group" aria-label={t('Idioma')} className="grid grid-cols-2 gap-2">
          {LANGUAGES.map(({ code, name }) => (
            <button
              key={code}
              type="button"
              data-language={code}
              aria-pressed={language === code}
              onClick={() => setLanguage(code)}
              className={`rounded-lg border px-3 py-2 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${language === code ? 'border-sky-400 bg-sky-900/50 text-sky-100' : 'border-slate-600 bg-slate-950 text-slate-300 hover:border-slate-300'}`}
            >
              {name}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-400">{t('El idioma se recuerda en este dispositivo.')}</p>
      </div>
    </div>
  );
}
