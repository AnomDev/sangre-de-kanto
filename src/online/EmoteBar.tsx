import { useEffect, useRef, useState } from 'react';
import { EMOTES } from './emotes.ts';
import type { EmoteChannel } from './useEmotes.ts';
import { t } from '../i18n/index.ts';

interface EmoteBarProps {
  readonly channel: EmoteChannel;
  /** Nombre del rival para el aviso («Ash: Jajaja»). */
  readonly rivalName: string;
}

/** Fila fina con el último mensaje rápido del rival (a la izquierda) y el botón que abre el panel de emotes (a la derecha). */
export function EmoteBar({ channel, rivalName }: EmoteBarProps) {
  const { incoming, sent, cooling, failed, send } = channel;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event: PointerEvent): void => {
      if (box.current !== null && event.target instanceof Node && !box.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const urgent = incoming?.id === 'stuck';

  return (
    <div data-emote-bar className="relative flex min-h-[1.6rem] w-full max-w-[var(--game-w)] shrink-0 items-center gap-2">
      <div role="status" aria-live="polite" className="min-w-0 flex-1">
        {incoming !== null && (
          <p data-emote-incoming={incoming.id} className={`animate-pop inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${urgent ? 'border-red-400/70 bg-red-950/70 text-red-100' : 'border-sky-400/50 bg-sky-950/60 text-sky-100'}`}>
            <span aria-hidden="true" className="text-base leading-none">{incoming.glyph}</span>
            <span className="truncate">{rivalName}: {incoming.label}</span>
          </p>
        )}
      </div>
      {failed && <span role="alert" className="shrink-0 text-[0.65rem] text-amber-300">{t('No se pudo enviar')}</span>}
      {sent !== null && !failed && (
        <p data-emote-sent={sent.id} aria-hidden="true" className="animate-pop inline-flex min-w-0 max-w-[45%] shrink items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-950/60 px-2.5 py-0.5 text-xs font-semibold text-emerald-100">
          <span className="text-base leading-none">{sent.glyph}</span>
          <span className="truncate">{sent.label}</span>
        </p>
      )}
      <div ref={box} className="relative shrink-0">
        <button
          type="button"
          data-emote-toggle
          aria-expanded={open}
          aria-haspopup="true"
          onClick={() => setOpen((value) => !value)}
          className={`rounded-lg border px-2 py-0.5 text-[0.7rem] font-semibold leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${open ? 'border-sky-400 bg-sky-900/50 text-sky-200' : 'border-slate-600 bg-slate-900 text-slate-200 hover:border-slate-300 hover:text-white'}`}
        >
          <span aria-hidden="true">💬</span>
          <span className="hidden min-[520px]:inline">{' '}{t('Mensajes')}</span>
          <span className="sr-only min-[520px]:hidden">{t('Mensajes rápidos')}</span>
        </button>
        {open && (
          <div data-emote-panel role="menu" aria-label={t('Mensajes rápidos')} className="animate-fade absolute right-0 top-full z-40 mt-1 grid w-60 grid-cols-4 gap-1 rounded-xl border border-slate-600 bg-slate-900/95 p-1.5 shadow-xl">
            {EMOTES.map((emote) => (
              <button
                key={emote.id}
                type="button"
                role="menuitem"
                data-emote={emote.id}
                disabled={cooling}
                title={emote.label}
                aria-label={emote.label}
                onClick={() => {
                  send(emote.id);
                  setOpen(false);
                }}
                className={`flex flex-col items-center gap-0.5 rounded-lg px-1 py-1 hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-40 ${emote.id === 'stuck' ? 'col-span-4 flex-row justify-center gap-2 border border-red-400/50 bg-red-950/40 text-xs font-semibold text-red-100' : ''}`}
              >
                <span aria-hidden="true" className="text-xl leading-none">{emote.glyph}</span>
                {emote.id === 'stuck' && <span>{emote.label}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
