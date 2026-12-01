import type { Card } from '../game/types.ts';
import { CardTip } from './CardTip.tsx';
import { CardImage } from './cardArt.tsx';
import { t } from '../i18n/index.ts';

interface EvolutionDetailProps {
  /** La forma elegida para verla en detalle antes de confirmar. */
  readonly form: Card;
  /** Carta que evoluciona (para recordar de cuál se parte). */
  readonly fromName: string;
  readonly onAccept: () => void;
  /** Vuelve a la lista de todas las evoluciones posibles. */
  readonly onBack: () => void;
}

/** Vista detalle de una de las formas de una evolución con ramas: ilustración, área de influencia, habilidad y tipo, con «Evolucionar» y «Volver». */
export function EvolutionDetail({ form, fromName, onAccept, onBack }: EvolutionDetailProps) {
  return (
    <div className="animate-fade fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3" onClick={onBack}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('Evolucionar a {name}', { name: form.name })}
        data-evolution-detail={form.id}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-full flex-col items-center gap-2 overflow-y-auto rounded-2xl border border-emerald-400/70 bg-slate-900 p-3 shadow-2xl"
      >
        <p className="text-xs font-bold text-emerald-200">{t('{from} evoluciona a {to}', { from: fromName, to: form.name })}</p>
        <span className="relative h-28 w-28 shrink-0 rounded-xl bg-black/30">
          <CardImage key={form.id} card={form} quality="art" className="absolute inset-0 h-full w-full p-1 text-3xl" />
        </span>
        <CardTip card={form} />
        <div className="flex w-full gap-2">
          <button type="button" data-evolution-back onClick={onBack} className="flex-1 rounded-lg bg-slate-700 px-3 py-2 text-sm font-bold text-slate-100 hover:bg-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
            {t('Volver')}
          </button>
          <button type="button" data-evolution-accept onClick={onAccept} className="flex-[2] rounded-lg bg-emerald-400 px-3 py-2 text-sm font-extrabold text-emerald-950 hover:bg-emerald-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
            {t('Evolucionar a {name}', { name: form.name })}
          </button>
        </div>
      </div>
    </div>
  );
}
