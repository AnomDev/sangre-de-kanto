import type { ReactNode } from 'react';
import type { Card } from '../game/types.ts';
import { isLegendary, typeStyle } from './cardArt.tsx';
import { t } from '../i18n/index.ts';

export type LegendaryFilter = 'all' | 'yes' | 'no';
export type PowerFilter = 'all' | 'low' | 'mid' | 'high' | 'top';
export type AbilityFilter = 'all' | 'with' | 'without';

/** Los filtros avanzados de una lista de cartas (el constructor de mazos y la tienda de trueque comparten estos). */
export interface AdvancedFilters {
  readonly types: readonly string[];
  readonly legendary: LegendaryFilter;
  readonly power: PowerFilter;
  readonly ability: AbilityFilter;
}

export const NO_ADVANCED: AdvancedFilters = { types: [], legendary: 'all', power: 'all', ability: 'all' };

const POWER_BANDS: Readonly<Record<Exclude<PowerFilter, 'all'>, readonly [number, number]>> = { low: [1, 3], mid: [4, 5], high: [6, 7], top: [8, Infinity] };

/** Cuántos de los filtros avanzados están puestos. */
export const advancedCount = (filters: AdvancedFilters): number => (filters.types.length > 0 ? 1 : 0) + (filters.legendary !== 'all' ? 1 : 0) + (filters.power !== 'all' ? 1 : 0) + (filters.ability !== 'all' ? 1 : 0);

export function matchesAdvanced(card: Card, filters: AdvancedFilters): boolean {
  if (filters.types.length > 0 && (card.primaryType === undefined || !filters.types.includes(card.primaryType))) return false;
  if (filters.legendary !== 'all' && isLegendary(card) !== (filters.legendary === 'yes')) return false;
  if (filters.power !== 'all') {
    const [min, max] = POWER_BANDS[filters.power];
    if (card.power < min || card.power > max) return false;
  }
  if (filters.ability !== 'all' && (card.ability !== undefined) !== (filters.ability === 'with')) return false;
  return true;
}

/** Los tipos que hay en la lista, con su nombre, ordenados alfabéticamente. */
export function typeOptionsOf(cards: readonly Card[]): readonly { readonly type: string; readonly label: string }[] {
  const types = [...new Set(cards.map((card) => card.primaryType).filter((type): type is string => type !== undefined))];
  return types.map((type) => ({ type, label: typeStyle(type).label })).sort((a, b) => a.label.localeCompare(b.label, 'es'));
}

export function chipClass(active: boolean): string {
  return `rounded-lg border px-2 py-1 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${active ? 'border-sky-400 bg-sky-900/50 text-sky-200' : 'border-slate-600 bg-slate-900 text-slate-300 hover:border-slate-300'}`;
}

interface FilterRowProps {
  readonly label: string;
  readonly children: ReactNode;
}

/** Una fila del panel: su nombre a la izquierda y las opciones a la derecha. */
export function FilterRow({ label, children }: FilterRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="w-16 shrink-0 text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">{label}</span>
      {children}
    </div>
  );
}

interface AdvancedToggleProps {
  /** Prefijo de los `data-*` (`deck` o `shop`). */
  readonly prefix: string;
  readonly open: boolean;
  readonly active: number;
  readonly onToggle: () => void;
}

export function AdvancedToggle({ prefix, open, active, onToggle }: AdvancedToggleProps) {
  const data = { [`data-${prefix}-advanced-toggle`]: true };
  return (
    <button type="button" {...data} aria-expanded={open} onClick={onToggle} className={`ml-auto ${chipClass(active > 0)}`}>
      {t('Filtros avanzados')}{active > 0 ? ` (${active})` : ''} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
    </button>
  );
}

interface AdvancedPanelProps {
  readonly prefix: string;
  readonly filters: AdvancedFilters;
  readonly typeOptions: readonly { readonly type: string; readonly label: string }[];
  readonly onChange: (filters: AdvancedFilters) => void;
  /** Cuántos filtros hay puestos en total (incluidos los extra del hijo) para enseñar «Quitar». */
  readonly active: number;
  readonly onClear: () => void;
  /** Filtros propios de cada pantalla (por ejemplo el precio de la tienda). */
  readonly children?: ReactNode;
}

export function AdvancedPanel({ prefix, filters, typeOptions, onChange, active, onClear, children }: AdvancedPanelProps) {
  const mark = (name: string, value?: string): Record<string, string | boolean> => ({ [`data-${prefix}-${name}`]: value ?? true });
  const toggleType = (type: string): void => onChange({ ...filters, types: filters.types.includes(type) ? filters.types.filter((item) => item !== type) : [...filters.types, type] });
  return (
    <div {...mark('advanced')} className="flex shrink-0 flex-col gap-1.5 rounded-lg border border-slate-700 bg-slate-900/70 p-2">
      <FilterRow label={t('Tipo')}>
        {typeOptions.map((option) => (
          <button key={option.type} type="button" {...mark('type', option.type)} aria-pressed={filters.types.includes(option.type)} onClick={() => toggleType(option.type)} className={chipClass(filters.types.includes(option.type))}>
            {option.label}
          </button>
        ))}
      </FilterRow>
      <FilterRow label={t('Poder')}>
        {([['all', t('Todos')], ['low', '1-3'], ['mid', '4-5'], ['high', '6-7'], ['top', '8+']] as const).map(([value, label]) => (
          <button key={value} type="button" {...mark('power', value)} aria-pressed={filters.power === value} onClick={() => onChange({ ...filters, power: value })} className={chipClass(filters.power === value)}>{label}</button>
        ))}
      </FilterRow>
      <FilterRow label={t('Legendario')}>
        {([['all', t('Todos')], ['yes', t('Sí')], ['no', t('No')]] as const).map(([value, label]) => (
          <button key={value} type="button" {...mark('legendary', value)} aria-pressed={filters.legendary === value} onClick={() => onChange({ ...filters, legendary: value })} className={chipClass(filters.legendary === value)}>{label}</button>
        ))}
      </FilterRow>
      <FilterRow label={t('Habilidad')}>
        {([['all', t('Todas')], ['with', t('Con habilidad')], ['without', t('Sin habilidad')]] as const).map(([value, label]) => (
          <button key={value} type="button" {...mark('ability', value)} aria-pressed={filters.ability === value} onClick={() => onChange({ ...filters, ability: value })} className={chipClass(filters.ability === value)}>{label}</button>
        ))}
      </FilterRow>
      {children}
      {active > 0 && (
        <button type="button" {...mark('advanced-clear')} onClick={onClear} className="self-start rounded-lg border border-slate-600 bg-slate-900 px-2 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          {t('Quitar filtros avanzados')}
        </button>
      )}
    </div>
  );
}
