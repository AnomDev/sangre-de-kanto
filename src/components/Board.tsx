import type { EffectKind, TileEffect, TypeShift } from '../game/preview.ts';
import { posKey } from '../game/preview.ts';
import { cellPower } from '../game/gameEngine.ts';
import { typeBreakdown } from '../game/elements.ts';
import { CardImage, isLegendary, tierOf, typeColor, typeDotClass } from './cardArt.tsx';
import type { Card, Cell, GameState, PlayerId, PowerChangeKind, RowScore } from '../game/types.ts';
import { BOARD_COLS } from '../game/types.ts';
import { useMorphFrom } from '../hooks/useMorph.ts';
import { useLabels } from './labels.ts';
import { t } from '../i18n/index.ts';

/** Efecto de la habilidad de la última jugada sobre una casilla: el número que sube flotando sobre ella. */
export interface FxMark {
  readonly kind: PowerChangeKind;
  readonly delta: number;
}

const FX_TONE: Record<PowerChangeKind, string> = {
  buff: 'text-lime-300',
  debuff: 'text-orange-300',
  destroy: 'text-red-300',
};


const EMPTY_STYLE: Record<PlayerId | 'none', string> = {
  P1: 'tile tile-p1',
  AI: 'tile tile-ai',
  none: 'tile tile-neutral',
};

const CARD_STYLE: Record<PlayerId, string> = {
  P1: 'tile tile-card tile-card-p1 text-white',
  AI: 'tile tile-card tile-card-ai text-white',
};

const PAWN_STYLE: Record<PlayerId, string> = { P1: 'pawn pawn-p1', AI: 'pawn pawn-ai' };

const EFFECT_RING: Record<EffectKind, string> = {
  conquer: 'border-emerald-400',
  reinforce: 'border-amber-300',
  steal: 'border-fuchsia-400',
  buff: 'border-lime-300',
  debuff: 'border-orange-400',
  destroy: 'border-red-500',
  none: 'border-slate-400 border-dashed',
};

const EFFECT_BADGE: Record<Exclude<EffectKind, 'none'>, string> = {
  conquer: 'bg-emerald-400 text-emerald-950',
  reinforce: 'bg-amber-300 text-amber-950',
  steal: 'bg-fuchsia-400 text-fuchsia-950',
  buff: 'bg-lime-300 text-lime-950',
  debuff: 'bg-orange-400 text-orange-950',
  destroy: 'bg-red-500 text-white',
};

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function effectLabel(effect: TileEffect): string {
  if (effect.kind === 'conquer') return t('Conquista · {pawnsAfter}', { pawnsAfter: effect.pawnsAfter });
  if (effect.kind === 'reinforce') return `+1 → ${effect.pawnsAfter}`;
  if (effect.kind === 'steal') return t('Roba · {pawnsAfter}', { pawnsAfter: effect.pawnsAfter });
  if (effect.kind === 'buff' || effect.kind === 'debuff') return t('Poder {v1} → {v2}', { v1: signed(effect.powerDelta ?? 0), v2: effect.powerAfter ?? '' });
  if (effect.kind === 'destroy') return t('Destruida');
  return '';
}

const SHORT_LABEL: Record<Exclude<EffectKind, 'none'>, string> = { get conquer() { return t('Nueva'); }, reinforce: '+1', get steal() { return t('Roba'); }, get buff() { return t('Buff'); }, get debuff() { return t('Debuff'); }, get destroy() { return t('Muere'); } };

/** Color del poder de una carta: verde si está mejorada, rojo si está debilitada y blanco si no se ha modificado. */
function powerTone(bonus: number): string {
  return bonus > 0 ? 'text-lime-300' : bonus < 0 ? 'text-red-400' : 'text-amber-100';
}

function describeCell(cell: Cell, row: number, col: number, valid: boolean, effect: TileEffect | undefined, typeDelta: number, ownerName: Record<PlayerId, string>): string {
  const place = t('Fila {v1}, columna {v2}', { v1: row + 1, v2: col + 1 });
  let what: string;
  if (cell.card !== null && cell.owner !== null) {
    const bonus = cell.bonus ?? 0;
    const parts = [t('base {power}', { power: cell.card.power })];
    if (bonus !== 0) parts.push(t('habilidad {value}', { value: signed(bonus) }));
    if (typeDelta !== 0) parts.push(t('tipo {value}', { value: signed(typeDelta) }));
    const modified = parts.length === 1 ? '' : ` (${parts.join(', ')})`;
    what = t('carta {name}, poder {v2}{modified}, {v4}', { name: cell.card.name, v2: Math.max(0, cellPower(cell) + typeDelta), modified: modified, v4: ownerName[cell.owner] });
  } else if (cell.owner !== null) what = cell.pawns === 1 ? t('{owner}, 1 Pokéball', { owner: ownerName[cell.owner] }) : t('{owner}, {n} Pokéballs', { owner: ownerName[cell.owner], n: cell.pawns });
  else what = t('neutral');
  const extras: string[] = [];
  if (valid) extras.push(t('se puede jugar aquí'));
  if (effect !== undefined && effect.kind !== 'none') extras.push(`efecto: ${effectLabel(effect)}`);
  return `${place}: ${what}${extras.length ? '. ' + extras.join('. ') : ''}`;
}

interface PawnDotsProps {
  readonly owner: PlayerId;
  readonly pawns: number;
}

function PawnDots({ owner, pawns }: PawnDotsProps) {
  return (
    <div className="flex items-center justify-center gap-[6%]" aria-hidden="true">
      {[1, 2, 3].map((level) => (
        <span
          key={level}
          className={`pawn-dot ${level <= pawns ? PAWN_STYLE[owner] : 'pawn-slot'}`}
        />
      ))}
    </div>
  );
}

interface BoardCellProps {
  readonly cell: Cell;
  readonly row: number;
  readonly col: number;
  readonly valid: boolean;
  readonly dim: boolean;
  readonly effect: TileEffect | undefined;
  readonly isTarget: boolean;
  readonly ghost: Card | null;
  readonly recent: boolean;
  /** Modificación de poder por tipos de la carta de esta casilla (0 si no hay carta). */
  readonly typeDelta: number;
  /** Cambio de tipo que provocaría la jugada previsualizada en esta carta. */
  readonly typeShift: TypeShift | undefined;
  /** Efecto de habilidad de la última jugada en esta casilla (número flotante) y turno al que pertenece. */
  readonly fx: FxMark | undefined;
  readonly fxKey: number;
  readonly onEnter: () => void;
  readonly onLeave: () => void;
  readonly onClick: () => void;
}

function BoardCell({ cell, row, col, valid, dim, effect, isTarget, ghost, recent, typeDelta, typeShift, fx, fxKey, onEnter, onLeave, onClick }: BoardCellProps) {
  const labels = useLabels();
  const morphFrom = useMorphFrom(cell.card, recent);
  const owner = cell.owner;
  const base = cell.card !== null && owner !== null ? CARD_STYLE[owner] : EMPTY_STYLE[owner ?? 'none'];
  const bonus = cell.bonus ?? 0;
  const modifier = bonus + typeDelta;
  const shownPower = cell.card === null ? 0 : Math.max(0, cellPower(cell) + typeDelta);
  const ghostPower = ghost === null ? 0 : Math.max(0, ghost.power + (typeShift?.after ?? 0));
  return (
    <button
      type="button"
      data-cell={posKey(row, col)}
      data-owner={owner ?? 'none'}
      data-pawns={cell.pawns}
      data-has-card={cell.card !== null}
      data-power={cell.card !== null ? shownPower : ''}
      data-bonus={cell.card !== null ? bonus : ''}
      data-type-delta={cell.card !== null ? typeDelta : ''}
      data-type={cell.card?.primaryType ?? ''}
      data-tier={cell.card !== null ? tierOf(cell.card) : undefined}
      data-legendary={cell.card !== null && isLegendary(cell.card) ? 'true' : undefined}
      data-tip={cell.card !== null ? `cell:${row},${col}` : undefined}
      data-valid={valid}
      data-effect={effect?.kind ?? ''}
      aria-label={describeCell(cell, row, col, valid, effect, typeDelta, labels.possessive)}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onEnter}
      onBlur={onLeave}
      onClick={onClick}
      style={cell.card !== null ? ({ '--type-color': typeColor(cell.card.primaryType) } as React.CSSProperties) : undefined}
      className={`cell-box relative flex min-h-0 min-w-0 flex-col items-center justify-center overflow-hidden p-0.5 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${base} ${dim ? 'is-dim' : ''} ${recent ? (cell.card !== null ? 'animate-drop' : 'animate-flash') : ''}`}
    >
      {cell.card !== null && owner !== null ? (
        <span className="flex h-full w-full min-h-0 flex-col">
          {cell.card.primaryType !== undefined && <span data-type-dot aria-hidden="true" className={`absolute left-1 top-1 z-[1] h-2 w-2 rounded-full ring-1 ring-black/60 ${typeDotClass(cell.card.primaryType)}`} />}
          <span className="cell-name truncate pl-3 pr-1 pt-0.5 font-semibold leading-tight text-white/80">{cell.card.name}</span>
          <span className="tile-art card-stage relative min-h-0 flex-1 rounded-md">
            <CardImage key={cell.card.id} card={cell.card} className={`absolute inset-0 h-full w-full p-0.5 text-2xl ${morphFrom === null ? '' : 'morph-to'}`} />
            {morphFrom !== null && (
              <>
                <span data-morph-glow aria-hidden="true" className="morph-glow" />
                <CardImage key={`from-${morphFrom.id}`} card={morphFrom} className="morph-from absolute inset-0 h-full w-full p-0.5 text-2xl" />
              </>
            )}
          </span>
          <span className="flex items-end justify-between gap-0.5 px-0.5 pb-0.5">
            <span className={`cell-owner rounded px-1 font-bold uppercase leading-tight tracking-wider ${owner === 'P1' ? 'bg-blue-500/70' : 'bg-red-500/70'}`}>{labels.name[owner]}</span>
            <span
              data-power-pill
              className={`medal ml-auto flex items-center gap-0.5 rounded-full px-1.5 ${powerTone(modifier)}`}
            >
              {modifier !== 0 && <span className="cell-arrow leading-none" aria-hidden="true">{modifier > 0 ? '▲' : '▼'}</span>}
              <span data-power-value className="cell-power font-black leading-tight tabular-nums">{shownPower}</span>
            </span>
          </span>
        </span>
      ) : owner !== null ? (
        <span className={`block w-full ${recent ? 'animate-pop' : ''}`}>
          <PawnDots owner={owner} pawns={cell.pawns} />
        </span>
      ) : (
        <span className="text-xs text-emerald-950/60" aria-hidden="true">·</span>
      )}

      {isTarget && ghost !== null && (
        <span data-ghost style={{ '--type-color': typeColor(ghost.primaryType) } as React.CSSProperties} className="tile-card pointer-events-none absolute inset-0 flex flex-col rounded-lg">
          <span className="relative min-h-0 flex-1">
            <CardImage key={ghost.id} card={ghost} className="absolute inset-0 h-full w-full p-0.5 text-2xl" />
          </span>
          <span className="flex justify-end px-0.5 pb-0.5">
            <span data-ghost-power className="medal cell-power rounded-full px-1.5 font-black leading-tight text-sky-200">{ghostPower}</span>
          </span>
        </span>
      )}

      {typeShift !== undefined && (
        <span
          data-type-shift
          aria-hidden="true"
          className={`pointer-events-none absolute right-0.5 top-0.5 z-[2] rounded px-1 py-0.5 text-[0.55rem] font-extrabold leading-none shadow ${typeShift.after > typeShift.before ? 'bg-lime-300 text-lime-950' : 'bg-orange-400 text-orange-950'}`}
        >
          {t('Tipo {v1}', { v1: signed(typeShift.after - typeShift.before) })}
        </span>
      )}

      {recent && owner !== null && <span key={`ripple-${fxKey}`} data-fx-ripple aria-hidden="true" className={`fx-ripple ${owner === 'AI' ? 'fx-ripple-ai' : ''}`} />}

      {fx !== undefined && (
        <>
          {fx.kind === 'destroy' && <span key={`burst-${fxKey}`} data-fx-burst aria-hidden="true" className="fx-burst pointer-events-none absolute inset-0 rounded-lg border-4 border-red-400" />}
          <span key={`fx-${fxKey}`} data-fx={fx.kind} aria-hidden="true" className={`fx-float pointer-events-none absolute left-1/2 top-1/2 z-[3] whitespace-nowrap rounded px-1 text-sm font-black leading-tight shadow-lg sm:text-base ${FX_TONE[fx.kind]}`}>
            {fx.kind === 'destroy' ? t('Destruida') : signed(fx.delta)}
          </span>
        </>
      )}

      {valid && !isTarget && effect === undefined && <span className="pointer-events-none absolute inset-0 animate-pulse rounded-lg border-2 border-white/80" aria-hidden="true" />}
      {isTarget && <span className="pointer-events-none absolute inset-0 rounded-lg border-4 border-white" aria-hidden="true" />}
      {effect !== undefined && !isTarget && (
        <>
          <span className={`pointer-events-none absolute inset-0 rounded-lg border-4 ${EFFECT_RING[effect.kind]}`} aria-hidden="true" />
          {effect.kind !== 'none' && (
            <span className={`cell-badge pointer-events-none absolute bottom-0.5 left-0.5 right-0.5 rounded px-0.5 py-0.5 font-extrabold leading-none shadow ${EFFECT_BADGE[effect.kind]}`} aria-hidden="true">
              <span className="badge-short">{SHORT_LABEL[effect.kind]}</span>
              <span className="badge-long">{effectLabel(effect)}</span>
            </span>
          )}
        </>
      )}
    </button>
  );
}

interface RowScoreBadgeProps {
  readonly side: PlayerId;
  readonly value: number;
  readonly leading: boolean;
  readonly tied: boolean;
}

function RowScoreBadge({ side, value, leading, tied }: RowScoreBadgeProps) {
  const labels = useLabels();
  const state = `plaque ${side === 'P1' ? 'plaque-p1' : 'plaque-ai'} ${leading ? 'plaque-on' : tied && value > 0 ? 'plaque-tie' : ''}`;
  return (
    <div
      data-row-score={side}
      data-leading={leading}
      className={`score-box flex min-h-0 min-w-0 flex-col items-center justify-center px-0.5 transition-all ${state}`}
    >
      <span className="score-label font-bold uppercase tracking-wider opacity-80">{labels.name[side]}</span>
      <span key={value} className={`score-value font-black tabular-nums ${value > 0 ? 'animate-bump' : ''}`}>{value}</span>
      <span className="score-lead mt-0.5 font-bold leading-none" aria-hidden="true">{leading ? t('▲ gana') : tied && value > 0 ? t('= empate') : ''}</span>
    </div>
  );
}

interface BoardProps {
  readonly game: GameState;
  readonly rows: readonly RowScore[];
  readonly validCells: ReadonlySet<string>;
  readonly cardActive: boolean;
  readonly effects: ReadonlyMap<string, TileEffect> | null;
  readonly target: string | null;
  readonly ghost: Card | null;
  readonly recent: ReadonlySet<string>;
  /** Cambios de poder por tipos que provocaría la jugada previsualizada. */
  readonly typeShifts: ReadonlyMap<string, TypeShift> | null;
  /** Efectos de habilidad de la última jugada por casilla, para los números flotantes. */
  readonly fx?: ReadonlyMap<string, FxMark> | null;
  /** Turno de esa jugada: cambia con cada jugada, así los números flotantes se repiten aunque la casilla sea la misma. */
  readonly fxKey?: number;
  readonly onHoverCell: (position: { row: number; col: number } | null) => void;
  readonly onPlay: (row: number, col: number) => void;
}

/** Tablero de 3x5 que ocupa todo el alto disponible de su contenedor: las casillas se adaptan, nunca hay scroll. */
export function Board({ game, rows, validCells, cardActive, effects, target, ghost, recent, typeShifts, fx = null, fxKey = 0, onHoverCell, onPlay }: BoardProps) {
  return (
    <div
      role="group"
      aria-label={t('Tablero de 3 filas por 5 columnas')}
      className="board-table grid h-full min-h-0 w-full max-w-[var(--game-w)] gap-[clamp(0.2rem,0.8vw,0.45rem)] [--score-w:clamp(2.3rem,7vw,3.6rem)]"
      style={{ gridTemplateColumns: `var(--score-w) repeat(${BOARD_COLS}, minmax(0, 1fr)) var(--score-w)`, gridTemplateRows: 'repeat(3, minmax(0, 1fr))' }}
    >
      {game.board.map((cells, row) => {
        const score = rows[row];
        const tied = score.winner === null;
        return [
          <RowScoreBadge key={`l${row}`} side="P1" value={score.P1} leading={score.winner === 'P1'} tied={tied} />,
          ...cells.map((cell, col) => {
            const key = posKey(row, col);
            const valid = validCells.has(key);
            return (
              <BoardCell
                key={key}
                cell={cell}
                row={row}
                col={col}
                valid={valid}
                dim={cardActive && !valid && effects === null}
                effect={effects?.get(key)}
                isTarget={target === key}
                ghost={target === key ? ghost : null}
                recent={recent.has(key)}
                typeDelta={typeBreakdown(game.board, row, col).delta}
                typeShift={typeShifts?.get(key)}
                fx={fx?.get(key)}
                fxKey={fxKey}
                onEnter={() => onHoverCell({ row, col })}
                onLeave={() => onHoverCell(null)}
                onClick={() => onPlay(row, col)}
              />
            );
          }),
          <RowScoreBadge key={`r${row}`} side="AI" value={score.AI} leading={score.winner === 'AI'} tied={tied} />,
        ];
      })}
    </div>
  );
}
