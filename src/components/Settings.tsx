import { useEffect, useSyncExternalStore } from 'react';
import { getVolume, isMusicMuted, isMuted, setMusicMuted, setMuted, setVolume, subscribeMuted } from '../audio/engine.ts';
import { playSfx } from '../audio/sfx.ts';
import { LANGUAGES, setLanguage, t } from '../i18n/index.ts';
import { useLanguage } from '../i18n/useLanguage.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';

interface SettingsProps {
  readonly onClose: () => void;
  /** Abre el tutorial del Profesor Oak (ausente = no hay tutorial en esta versión y no se ofrece el botón). */
  readonly onOpenTutorial?: (() => void) | undefined;
}

/** Volumen al que vuelve el sonido si se reactiva estando a cero. */
const DEFAULT_VOLUME = 0.5;

/** Ajustes del juego: el idioma de la interfaz (español o inglés), el sonido (silenciar y volumen) y repetir el tutorial. Se recuerdan en este dispositivo. */
export function Settings({ onClose, onOpenTutorial }: SettingsProps) {
  const language = useLanguage();
  const muted = useSyncExternalStore(subscribeMuted, isMuted, () => false);
  const musicMuted = useSyncExternalStore(subscribeMuted, isMusicMuted, () => false);
  const volume = useSyncExternalStore(subscribeMuted, getVolume, () => 1);
  const shown = muted ? 0 : Math.round(volume * 100);
  useBackHandler(true, onClose);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggleMute = (): void => {
    if (muted) {
      if (getVolume() === 0) setVolume(DEFAULT_VOLUME);
      setMuted(false);
      playSfx('select');
    } else {
      setMuted(true);
    }
  };

  const changeVolume = (percent: number): void => {
    setVolume(percent / 100);
    if (percent > 0 && isMuted()) setMuted(false);
  };

  return (
    <div data-settings role="dialog" aria-modal="true" aria-label={t('Ajustes')} onClick={onClose} className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div onClick={(event) => event.stopPropagation()} className="max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto rounded-2xl border border-slate-600 bg-slate-900 p-4 text-slate-100 shadow-2xl">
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

        <p className="mb-1.5 mt-4 text-[0.7rem] font-semibold uppercase tracking-wider text-slate-400">{t('Sonido')}</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-sound-toggle
            data-settings-mute
            aria-pressed={muted}
            aria-label={muted ? t('Activar el sonido') : t('Silenciar el sonido')}
            title={muted ? t('Activar el sonido (M)') : t('Silenciar el sonido (M)')}
            onClick={toggleMute}
            className={`shrink-0 rounded-lg border p-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${muted ? 'border-slate-600 bg-slate-950 text-slate-400 hover:border-slate-300 hover:text-white' : 'border-sky-400 bg-sky-900/40 text-sky-200'}`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-5 w-5">
              <path d="M4 9v6h4l5 4V5L8 9H4Z" />
              {muted ? <path d="m17 9 4 6m0-6-4 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
            </svg>
          </button>
          <input
            type="range"
            data-settings-volume
            min={0}
            max={100}
            step={5}
            value={shown}
            aria-label={t('Volumen')}
            aria-valuetext={`${shown} %`}
            onChange={(event) => changeVolume(Number(event.target.value))}
            onPointerUp={() => playSfx('select')}
            className="min-w-0 flex-1 accent-sky-400"
          />
          <span data-settings-volume-value className="w-11 shrink-0 text-right text-xs font-bold tabular-nums text-slate-300">{shown} %</span>
        </div>
        <p className="mt-2 text-xs text-slate-400">{t('El volumen se recuerda en este dispositivo. También puedes silenciar con la tecla M.')}</p>

        <button
          type="button"
          role="switch"
          aria-checked={!musicMuted}
          data-settings-music
          onClick={() => {
            setMusicMuted(!musicMuted);
            if (musicMuted) playSfx('select');
          }}
          className="mt-3 flex w-full items-center justify-between gap-3 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-left text-sm font-bold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span>{t('Música de fondo')}</span>
          <span data-settings-music-state className={`rounded px-2 py-0.5 text-xs font-extrabold uppercase ${musicMuted ? 'bg-slate-700 text-slate-300' : 'bg-sky-400 text-sky-950'}`}>{musicMuted ? t('No') : t('Sí')}</span>
        </button>
        <p className="mt-2 text-xs text-slate-400">{t('Si la apagas, los efectos y los gritos de los Pokémon siguen sonando.')}</p>

        {onOpenTutorial !== undefined && (
          <>
            <p className="mb-1.5 mt-4 text-[0.7rem] font-semibold uppercase tracking-wider text-slate-400">{t('Tutorial')}</p>
            <button
              type="button"
              data-settings-tutorial
              onClick={onOpenTutorial}
              className="w-full rounded-lg border border-amber-300/70 bg-amber-950/30 px-3 py-2 text-left text-sm font-bold text-amber-100 hover:border-amber-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {t('Repetir el tutorial')}
            </button>
            <p className="mt-2 text-xs text-slate-400">{t('Aprende a jugar en dos minutos con el Profesor Oak.')}</p>
          </>
        )}
      </div>
    </div>
  );
}
