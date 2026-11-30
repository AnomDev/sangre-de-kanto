import { useSyncExternalStore } from 'react';
import { isMuted, setMuted, subscribeMuted } from '../audio/engine.ts';
import { playSfx } from '../audio/sfx.ts';
import { t } from '../i18n/index.ts';

interface SoundButtonProps {
  /** Clases extra para colocarlo (por ejemplo, fijo en una esquina del menú). */
  readonly className?: string;
}

/** Botón para silenciar o devolver el sonido (también con la tecla M). El ajuste se recuerda entre sesiones. */
export function SoundButton({ className = '' }: SoundButtonProps) {
  const muted = useSyncExternalStore(subscribeMuted, isMuted, () => false);
  return (
    <button
      type="button"
      data-sound-toggle
      aria-label={muted ? t('Activar el sonido') : t('Silenciar el sonido')}
      title={muted ? t('Activar el sonido (M)') : t('Silenciar el sonido (M)')}
      onClick={() => {
        setMuted(!muted);
        if (muted) playSfx('select');
      }}
      className={`shrink-0 rounded-lg border px-2 py-1 text-[0.7rem] font-semibold leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${muted ? 'border-slate-600 bg-slate-900 text-slate-400 hover:border-slate-300 hover:text-white' : 'border-sky-400 bg-sky-900/40 text-sky-200'} ${className}`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="inline-block h-3.5 w-3.5 align-[-2px]">
        <path d="M4 9v6h4l5 4V5L8 9H4Z" />
        {muted ? <path d="m17 9 4 6m0-6-4 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
      </svg>
      <span className="hidden min-[520px]:inline"> {muted ? t('Sin sonido') : t('Sonido')}</span>
    </button>
  );
}
