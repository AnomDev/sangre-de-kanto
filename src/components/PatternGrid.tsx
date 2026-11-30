import type { Offset } from '../game/types.ts';
import { t } from '../i18n/index.ts';

interface PatternGridProps {
  readonly pattern: readonly Offset[];
  /** Lado en rem de toda la cuadrícula. */
  readonly size?: number;
  /** Espeja las columnas (las cartas de la IA atacan hacia la izquierda). */
  readonly mirrored?: boolean;
  readonly className?: string;
}

/** Cuadrícula del área de influencia con tamaño fijo: la carta (blanco) en el centro y las casillas que alcanza en verde. */
export function PatternGrid({ pattern, size = 3, mirrored = false, className = '' }: PatternGridProps) {
  const extent = Math.max(2, ...pattern.map(([dRow, dCol]) => Math.max(Math.abs(dRow), Math.abs(dCol))));
  const side = extent * 2 + 1;
  const lit = new Set(pattern.map(([dRow, dCol]) => `${dRow},${mirrored ? -dCol : dCol}`));
  const cells: JSX.Element[] = [];
  for (let dRow = -extent; dRow <= extent; dRow++) {
    for (let dCol = -extent; dCol <= extent; dCol++) {
      const center = dRow === 0 && dCol === 0;
      const on = lit.has(`${dRow},${dCol}`);
      cells.push(<span key={`${dRow},${dCol}`} data-grid={center ? 'center' : on ? 'on' : 'off'} className={`aspect-square rounded-[2px] ${center ? 'bg-white' : on ? 'bg-emerald-400' : 'bg-slate-700/70'}`} />);
    }
  }
  return (
    <div
      data-pattern-grid
      role="img"
      aria-label={t('Área de influencia: {length} casillas', { length: pattern.length })}
      className={`grid shrink-0 gap-px ${className}`}
      style={{ width: `${size}rem`, height: `${size}rem`, gridTemplateColumns: `repeat(${side}, minmax(0, 1fr))` }}
    >
      {cells}
    </div>
  );
}
