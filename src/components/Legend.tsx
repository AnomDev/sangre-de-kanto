import { useEffect } from 'react';
import { TYPE_BEATS, strongAgainst, typeLabel } from '../game/elements.ts';
import { t } from '../i18n/index.ts';

const ITEMS: readonly { readonly swatch: string; readonly label: string }[] = [
  { swatch: 'border-2 border-white/80', get label() { return t('Casilla válida para jugar'); } },
  { swatch: 'border-4 border-emerald-400', get label() { return t('Conquista una casilla neutral'); } },
  { swatch: 'border-4 border-amber-300', get label() { return t('Refuerza una tuya (+1 peón)'); } },
  { swatch: 'border-4 border-fuchsia-400', get label() { return t('Roba una casilla al rival'); } },
  { swatch: 'border-4 border-lime-300', get label() { return t('Mejora el poder de una carta'); } },
  { swatch: 'border-4 border-orange-400', get label() { return t('Debilita el poder de una carta'); } },
  { swatch: 'border-4 border-red-500', get label() { return t('Destruye una carta'); } },
  { swatch: 'border-4 border-white', get label() { return t('Evoluciona una carta tuya (arrastra una copia del mismo Pokémon encima)'); } },
  { swatch: 'border-4 border-dashed border-slate-400', get label() { return t('Sin efecto'); } },
];

interface LegendProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/** Leyenda de colores del tablero y de la previsualización, en un panel que se abre desde la cabecera (no ocupa sitio fijo). */
export function Legend({ open, onClose }: LegendProps) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div data-legend-backdrop className="fixed inset-0 z-40" onClick={onClose}>
      <div
        data-legend
        role="dialog"
        aria-label={t('Leyenda del tablero')}
        onClick={(event) => event.stopPropagation()}
        className="absolute right-2 top-11 max-h-[calc(100%-3.5rem)] w-[min(41rem,calc(100%-1rem))] overflow-y-auto rounded-xl border border-slate-600 bg-slate-900 p-3 text-xs text-slate-200 shadow-2xl"
      >
        <div className="grid gap-x-5 min-[640px]:grid-cols-2">
        <div>
        <p className="mb-1.5 text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">{t('Leyenda')}</p>
        <ul className="flex flex-col gap-1">
          <li className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-blue-600" />{t('Casilla tuya (los puntos son peones)')}</li>
          <li className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-red-600" />{t('Casilla del rival')}</li>
          <li className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-slate-700" />{t('Casilla neutral')}</li>
          {ITEMS.map((item) => (
            <li key={item.label} className="flex items-center gap-2">
              <span className={`h-3 w-3 shrink-0 rounded-sm ${item.swatch}`} />
              {item.label}
            </li>
          ))}
        </ul>
        </div>
        <div data-legend-types className="mt-2 border-t border-slate-700 pt-2 min-[640px]:mt-0 min-[640px]:border-l min-[640px]:border-t-0 min-[640px]:pl-5 min-[640px]:pt-0">
          <p className="mb-1 text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">{t('Tipos, dentro de una fila')}</p>
          <p className="mb-1.5 text-[0.68rem] leading-snug text-slate-300">{t('+1 de poder por cada rival al que ganas, −1 por cada rival que te gana y +1 por cada otra aliada del mismo tipo (hasta 2 de cada). Se recalcula siempre: si la carta rival desaparece, el efecto también.')}</p>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-[0.62rem] leading-tight text-slate-300">
            {Object.keys(TYPE_BEATS)
              .filter((type) => strongAgainst(type).length > 0)
              .map((type) => (
                <li key={type}>
                  <span className="font-bold text-slate-100">{typeLabel(type)}</span>{' '}{t('gana a')}{' '}{strongAgainst(type).map(typeLabel).join(', ')}
                </li>
              ))}
          </ul>
        </div>
        </div>
        <p className="mt-2 text-[0.65rem] leading-snug text-slate-400">{t('Pulsa fuera o Esc para cerrar.')}</p>
      </div>
    </div>
  );
}
