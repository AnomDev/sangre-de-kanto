import { useEffect, useRef } from 'react';
import type { ReplyView } from '../hooks/useFriends.ts';
import { t } from '../i18n/index.ts';

/** Lo que tarda en desaparecer solo el aviso. */
export const REPLY_TOAST_MS = 10_000;

interface ReplyToastProps {
  readonly reply: ReplyView;
  readonly onClose: () => void;
}

/** Aviso que salta en cualquier pantalla cuando un amigo al que has invitado te pide que esperes. */
export function ReplyToast({ reply, onClose }: ReplyToastProps) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const timer = window.setTimeout(() => close.current(), REPLY_TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [reply.uid, reply.at]);
  return (
    <div data-reply-toast role="status" aria-live="polite" className="fixed inset-x-2 z-50 mx-auto flex max-w-md items-start gap-2 rounded-xl border-2 border-amber-400 bg-slate-900/95 p-3 text-slate-100 shadow-2xl" style={{ bottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-bold text-amber-300">{reply.name}</span>
        <span className="text-slate-300">{': '}</span>
        {t('«Dame un minuto, que estoy en medio de una partida»')}
      </p>
      <button type="button" data-reply-close onClick={onClose} aria-label={t('Cerrar')} className="shrink-0 rounded px-2 text-xl font-bold leading-none text-slate-300 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
        ×
      </button>
    </div>
  );
}
