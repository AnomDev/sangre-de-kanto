import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { describeAbility } from '../game/pokemonCards.ts';
import type { Card, Offset } from '../game/types.ts';
import { abilityBadge, abilityValue, ABILITY_BADGE } from './abilityText.ts';
import { CardImage, isLegendary, tierOf, typeColor, typeStyle } from './cardArt.tsx';
import { t } from '../i18n/index.ts';

/** Píxeles que hay que mover el puntero para que una pulsación pase a ser un arrastre. */
const DRAG_THRESHOLD = 6;
/** Ancho mínimo útil de una carta de la mano; por debajo las cartas se solapan en abanico en lugar de estrecharse más. */
const MIN_TRAY_CARD = 54;
const TRAY_GAP = 6;

interface CellPosition {
  readonly row: number;
  readonly col: number;
}

/** Casilla del tablero que hay bajo un punto de la pantalla (la capa del arrastre no recibe eventos, así que no estorba). */
function cellAt(x: number, y: number): CellPosition | null {
  const element = document.elementFromPoint(x, y);
  const key = element instanceof Element ? element.closest('[data-cell]')?.getAttribute('data-cell') : null;
  if (key === null || key === undefined) return null;
  const [row, col] = key.split(',').map(Number);
  return Number.isInteger(row) && Number.isInteger(col) ? { row, col } : null;
}

interface PatternGridProps {
  readonly pattern: readonly Offset[];
  /** `tray`: tamaño según la carta de la mano; `chip`: tamaño fijo en la carta elegida. */
  readonly variant?: 'tray' | 'chip';
}

/** Mini cuadrícula 5x5 del patrón de influencia: la carta (blanco) en el centro y las casillas afectadas en verde. */
function PatternGrid({ pattern, variant = 'tray' }: PatternGridProps) {
  const extent = Math.max(2, ...pattern.map(([dRow, dCol]) => Math.max(Math.abs(dRow), Math.abs(dCol))));
  const size = extent * 2 + 1;
  const lit = new Set(pattern.map(([dRow, dCol]) => `${dRow},${dCol}`));
  const cells: JSX.Element[] = [];
  for (let dRow = -extent; dRow <= extent; dRow++) {
    for (let dCol = -extent; dCol <= extent; dCol++) {
      const center = dRow === 0 && dCol === 0;
      const on = lit.has(`${dRow},${dCol}`);
      cells.push(<span key={`${dRow},${dCol}`} data-grid={center ? 'center' : on ? 'on' : 'off'} className={`aspect-square rounded-[2px] ${center ? 'bg-white' : on ? 'bg-emerald-400' : 'bg-slate-700/70'}`} />);
    }
  }
  return (
    <div data-pattern={variant} className={variant === 'chip' ? 'chip-grid grid shrink-0 gap-px' : 'hand-grid mx-auto gap-px'} style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }} role="img" aria-label={t('Influencia en {length} casillas', { length: pattern.length })}>
      {cells}
    </div>
  );
}

interface CardViewProps {
  readonly card: Card;
  readonly selected: boolean;
  readonly playable: boolean;
  readonly fresh: boolean;
  readonly disabled: boolean;
  readonly dragging: boolean;
  /** Posición en la mano: escalona la animación de entrada. */
  readonly index: number;
  /** Mano en abanico: ancho fijo y solapada con la anterior. */
  readonly fan?: CSSProperties;
  readonly onPress: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  readonly onKeyboard: () => void;
  readonly onHover: (hovering: boolean) => void;
}

function CardView({ card, selected, playable, fresh, disabled, dragging, index, fan, onPress, onKeyboard, onHover }: CardViewProps) {
  const style = typeStyle(card.primaryType);
  const effect = card.ability !== undefined ? describeAbility(card.ability) : card.description;
  const sizing = fan !== undefined ? 'h-full shrink-0 focus-visible:z-20' : 'h-full min-w-0 max-w-[9.6rem] flex-1 basis-0';
  return (
    <button
      type="button"
      data-card={card.id}
      data-selected={selected}
      data-type={card.primaryType ?? ''}
      aria-pressed={selected}
      data-tip={`card:${card.id}`} data-tip-no-hold
      aria-label={t('{name}, coste {cost}, poder {power}.{v4} {v5}', { name: card.name, cost: card.cost, power: card.power, v4: style.label ? t(' Tipo ') + style.label + '.' : '', v5: effect ?? '' })}
      data-fan={fan !== undefined ? 'true' : undefined}
      data-tier={tierOf(card)}
      data-legendary={isLegendary(card) ? 'true' : undefined}
      data-dim={disabled || !playable ? 'true' : 'false'}
      style={{ ...fan, '--type-color': typeColor(card.primaryType), '--i': index } as CSSProperties}
      onPointerDown={onPress}
      onClick={(event) => {
        if (event.detail === 0) onKeyboard();
      }}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
      className={`hand-card relative touch-none select-none ${sizing} rounded-xl border-2 bg-slate-950 bg-gradient-to-b ${style.tint} via-slate-900 to-slate-950 p-1.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${style.border} ${dragging ? 'opacity-30' : ''} ${fresh ? 'animate-flash' : ''}`}
    >
      {fresh && <span className="absolute -top-2 right-1 z-10 rounded bg-amber-300 px-1.5 text-[0.55rem] font-extrabold uppercase text-amber-950">{t('Nueva')}</span>}
      <div className="flex h-full min-h-0 w-full flex-col gap-1 overflow-hidden">
        <div className="flex shrink-0 items-start justify-between gap-1">
          <span className="flex flex-wrap gap-[0.15rem] pt-0.5" title={t('Coste: {cost} {v2}', { cost: card.cost, v2: card.cost === 1 ? t('Pokéball') : t('Pokéballs') })} aria-hidden="true" data-cost={card.cost}>
            {Array.from({ length: card.cost }, (_, index) => (
              <span key={index} className="hand-pawn rounded-full bg-gradient-to-b from-amber-100 to-amber-400 ring-1 ring-amber-200/70" />
            ))}
          </span>
          <span data-card-power className="hand-power font-black tabular-nums text-amber-300 drop-shadow" title={t('Poder')}>{card.power}</span>
        </div>
        <div className="card-stage relative min-h-0 flex-1 overflow-hidden rounded-lg">
          <CardImage key={card.id} card={card} className="absolute inset-0 h-full w-full p-0.5 text-3xl" />
        </div>
        <div className="flex shrink-0 flex-col items-center gap-0.5">
          <span data-card-name className="hand-name line-clamp-2 max-w-full overflow-hidden break-words text-center font-bold">{card.name}</span>
          <span className="flex flex-wrap items-center justify-center gap-0.5">
            {style.label !== '' && <span className={`hand-type rounded px-1 py-0.5 text-[0.52rem] font-extrabold uppercase leading-none ${style.chip}`}>{style.label}</span>}
            {card.ability !== undefined && (
              <span data-ability={card.ability.type} className="hand-ability rounded bg-violet-400 px-1 py-0.5 font-extrabold uppercase leading-none text-violet-950">
                <span className="hand-ability-word">{ABILITY_BADGE[card.ability.type]} </span>
                {abilityValue(card.ability)}
              </span>
            )}
          </span>
        </div>
        <PatternGrid pattern={card.influencePattern} />
        <span data-card-effect className="hand-effect text-center leading-snug text-slate-300">{effect}</span>
        {!playable && !disabled && <span className="hand-warning text-center text-[0.56rem] font-semibold leading-tight text-slate-400">{t('Sin casillas válidas')}</span>}
      </div>
    </button>
  );
}


interface HeldChipProps {
  readonly card: Card;
  readonly dragging: boolean;
  readonly onPress: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  readonly onKeyboard: () => void;
  readonly onHover: (hovering: boolean) => void;
}

/**
 * La carta elegida: una tira horizontal con su foto, nombre, coste, poder, habilidad y el diagrama de las casillas que
 * alcanza. Vive en un hueco reservado debajo del tablero, así que nunca tapa ninguna casilla.
 */
function HeldChip({ card, dragging, onPress, onKeyboard, onHover }: HeldChipProps) {
  const style = typeStyle(card.primaryType);
  const effect = card.ability !== undefined ? describeAbility(card.ability) : card.description;
  return (
    <button
      type="button"
      data-card={card.id}
      data-selected="true"
      data-tier={tierOf(card)}
      data-type={card.primaryType ?? ''}
      style={{ '--type-color': typeColor(card.primaryType) } as CSSProperties}
      aria-pressed="true"
      data-tip={`card:${card.id}`} data-tip-no-hold
      aria-label={t('{name} elegida, coste {cost}, poder {power}. {v4} Púlsala para elegir otra carta o arrástrala al tablero.', { name: card.name, cost: card.cost, power: card.power, v4: effect ?? '' })}
      onPointerDown={onPress}
      onClick={(event) => {
        if (event.detail === 0) onKeyboard();
      }}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
      className={`chip-box relative flex h-full w-full cursor-grab touch-none select-none items-center gap-2 rounded-xl border-2 bg-slate-950 bg-gradient-to-b ${style.tint} via-slate-900 to-slate-950 p-1.5 text-left shadow-[0_0_22px_rgba(255,255,255,0.3)] ring-2 ring-white transition focus:outline-none focus-visible:ring-4 ${style.border} ${dragging ? 'opacity-30' : ''}`}
    >
      <div className="card-stage relative aspect-square h-full shrink-0 overflow-hidden rounded-lg">
        <CardImage key={card.id} card={card} className="absolute inset-0 h-full w-full p-0.5 text-3xl" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
        <span data-card-name className="truncate text-sm font-bold leading-tight">{card.name}</span>
        <span className="flex flex-wrap items-center gap-1">
          <span className="flex gap-[0.15rem]" data-cost={card.cost} title={t('Coste: {cost} {v2}', { cost: card.cost, v2: card.cost === 1 ? t('Pokéball') : t('Pokéballs') })} aria-hidden="true">
            {Array.from({ length: card.cost }, (_, index) => (
              <span key={index} className="h-3 w-3 rounded-full bg-gradient-to-b from-amber-100 to-amber-400 ring-1 ring-amber-200/70" />
            ))}
          </span>
          {style.label !== '' && <span className={`rounded px-1 py-0.5 text-[0.52rem] font-extrabold uppercase leading-none ${style.chip}`}>{style.label}</span>}
          {card.ability !== undefined && (
            <span data-ability={card.ability.type} className="rounded bg-violet-400 px-1 py-0.5 text-[0.52rem] font-extrabold uppercase leading-none text-violet-950">
              {abilityBadge(card.ability)}
            </span>
          )}
        </span>
        <span data-card-effect className="chip-effect text-[0.62rem] leading-snug text-slate-300">{effect ?? t('Sin habilidad: solo aporta su poder.')}</span>
      </div>
      <div className="flex shrink-0 flex-col items-center leading-none">
        <span className="text-[0.5rem] font-bold uppercase tracking-wider text-slate-400">{t('Poder')}</span>
        <span data-card-power className="text-3xl font-black tabular-nums text-amber-300 drop-shadow">{card.power}</span>
      </div>
      <PatternGrid pattern={card.influencePattern} variant="chip" />
    </button>
  );
}

/** Ficha que sigue al puntero mientras se arrastra una carta. */
function DragToken({ card }: { readonly card: Card }) {
  const style = typeStyle(card.primaryType);
  return (
    <div
      data-tier={tierOf(card)}
      style={{ '--type-color': typeColor(card.primaryType) } as CSSProperties}
      className={`card-stage relative h-[clamp(3.8rem,10vw,5rem)] w-[clamp(3.2rem,8.5vw,4.3rem)] overflow-hidden rounded-lg border-2 bg-slate-900 shadow-[0_14px_28px_rgba(0,0,0,0.65),0_0_20px_var(--type-color)] ${style.border}`}
    >
      <CardImage key={card.id} card={card} className="absolute inset-0 h-full w-full p-0.5 pb-3 text-2xl" />
      <span className="absolute bottom-0 right-0 rounded-tl-md bg-amber-300 px-1.5 text-sm font-black leading-tight text-amber-950">{card.power}</span>
    </div>
  );
}

interface HandProps {
  readonly cards: readonly Card[];
  readonly selectedId: string | null;
  readonly playableIds: ReadonlySet<string>;
  readonly freshId: string | null;
  /** Es el turno del jugador: solo entonces se pueden elegir y arrastrar cartas. */
  readonly humanTurn: boolean;
  readonly onSelect: (cardId: string) => void;
  readonly onChoose: (cardId: string) => void;
  readonly onHover: (cardId: string | null) => void;
  readonly onHoverCell: (position: CellPosition | null) => void;
  /** Se soltó `cardId` sobre una casilla; quien la reciba decide (el motor) si la jugada es legal. */
  readonly onDrop: (cardId: string, row: number, col: number) => void;
  /** Si es falso (partida terminada) no se dibuja nada. */
  readonly visible?: boolean;
}

/**
 * Mano emergente, por encima de la pantalla y en la parte baja, como si sostuvieras las cartas:
 * - Con la mano abierta se ven todas las cartas (repartidas sin scroll). Pulsar una la elige.
 * - Con una carta elegida se ocultan las demás y queda solo ella, en una tira reservada bajo el tablero (no tapa casillas).
 *   Pulsarla la suelta y reabre la mano.
 * - Se puede arrastrar cualquier carta al tablero: al soltarla en una casilla válida se juega.
 * - Fuera de tu turno la mano se pliega en un botón que permite echarle un vistazo.
 */
export function Hand({ cards, selectedId, playableIds, freshId, humanTurn, onSelect, onChoose, onHover, onHoverCell, onDrop, visible = true }: HandProps) {
  const [peek, setPeek] = useState(false);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const latest = useRef({ onSelect, onChoose, onHoverCell, onDrop });
  latest.current = { onSelect, onChoose, onHoverCell, onDrop };
  const stopPress = useRef<(() => void) | null>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const [trayWidth, setTrayWidth] = useState(0);

  useEffect(() => {
    if (humanTurn) setPeek(false);
  }, [humanTurn]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setPeek(false);
        stopPress.current?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => () => stopPress.current?.(), []);

  const showTray = cards.length > 0 && (humanTurn ? selectedId === null || !cards.some((card) => card.id === selectedId) : peek);
  useEffect(() => {
    const node = trayRef.current;
    if (node === null) return undefined;
    setTrayWidth(node.clientWidth);
    const observer = new ResizeObserver((entries) => setTrayWidth(entries[0].contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [showTray]);

  const press = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, card: Card) => {
      if (event.button !== 0 || !humanTurn) return;
      stopPress.current?.();
      const { pointerId, clientX: startX, clientY: startY } = event;
      let started = false;
      let lastKey = '';
      const stop = (): void => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('blur', abort);
        window.removeEventListener('contextmenu', abort);
        stopPress.current = null;
      };
      const abort = (): void => {
        stop();
        if (started) {
          started = false;
          setDrag(null);
          latest.current.onHoverCell(null);
        }
      };
      const move = (moveEvent: PointerEvent): void => {
        if (moveEvent.pointerId !== pointerId) return;
        if (moveEvent.pointerType === 'mouse' && moveEvent.buttons === 0) {
          abort();
          return;
        }
        if (!started) {
          if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < DRAG_THRESHOLD) return;
          started = true;
          latest.current.onChoose(card.id);
        }
        setDrag({ id: card.id, x: moveEvent.clientX, y: moveEvent.clientY });
        const cell = cellAt(moveEvent.clientX, moveEvent.clientY);
        const key = cell === null ? '' : `${cell.row},${cell.col}`;
        if (key !== lastKey) {
          lastKey = key;
          latest.current.onHoverCell(cell);
        }
      };
      const up = (upEvent: PointerEvent): void => {
        if (upEvent.pointerId !== pointerId) return;
        stop();
        if (!started) {
          latest.current.onSelect(card.id);
          return;
        }
        const cell = cellAt(upEvent.clientX, upEvent.clientY);
        setDrag(null);
        latest.current.onHoverCell(null);
        if (cell !== null) latest.current.onDrop(card.id, cell.row, cell.col);
        else latest.current.onSelect(card.id);
      };
      const cancel = (cancelEvent: PointerEvent): void => {
        if (cancelEvent.pointerId !== pointerId) return;
        abort();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('blur', abort);
      window.addEventListener('contextmenu', abort);
      stopPress.current = abort;
    },
    [humanTurn],
  );

  const holding = humanTurn && selectedId !== null ? cards.find((card) => card.id === selectedId) : undefined;
  const dragCard = drag === null ? undefined : cards.find((card) => card.id === drag.id);
  const open = humanTurn ? holding === undefined : peek;
  const count = cards.length;
  const crowded = trayWidth > 0 && count > 1 && count * MIN_TRAY_CARD + (count - 1) * TRAY_GAP > trayWidth;
  const overlap = crowded ? (count * MIN_TRAY_CARD - trayWidth) / (count - 1) : 0;
  const view = (card: Card, index = 0) => (
    <CardView
      key={card.id}
      card={card}
      selected={selectedId === card.id}
      playable={playableIds.has(card.id)}
      fresh={freshId === card.id}
      disabled={!humanTurn}
      dragging={drag?.id === card.id}
      index={index}
      fan={crowded ? { width: MIN_TRAY_CARD, marginLeft: index === 0 ? 0 : -overlap } : undefined}
      onPress={(event) => press(event, card)}
      onKeyboard={() => onSelect(card.id)}
      onHover={(hovering) => {
        if (humanTurn) onHover(hovering ? card.id : null);
      }}
    />
  );

  let dock: JSX.Element;
  if (holding !== undefined) {
    dock = (
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-2 pb-2">
        <section aria-label={t('Carta elegida')} data-hand data-held className={`${drag === null ? 'pointer-events-auto' : 'pointer-events-none'} h-[var(--held-h)] w-full max-w-[26rem]`}>
          <HeldChip
            card={holding}
            dragging={drag?.id === holding.id}
            onPress={(event) => press(event, holding)}
            onKeyboard={() => onSelect(holding.id)}
            onHover={(hovering) => {
              if (humanTurn) onHover(hovering ? holding.id : null);
            }}
          />
        </section>
      </div>
    );
  } else if (open) {
    dock = (
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center">
        <div className="absolute inset-x-0 bottom-0 h-[calc(var(--hand-h)+3.5rem)] bg-gradient-to-t from-slate-950 via-slate-950/95 to-transparent" aria-hidden="true" />
        <section aria-label={t('Tu mano')} className="relative flex w-full max-w-[860px] flex-col gap-1 px-2 pb-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="hand-title text-[0.65rem] font-semibold uppercase tracking-wider text-slate-200">
              {t('Tu mano ({length}){v2}', { length: cards.length, v2: humanTurn ? t(' · pulsa una carta o arrástrala al tablero') : '' })}
            </h2>
            {!humanTurn && (
              <button type="button" data-hand-close onClick={() => setPeek(false)} className="pointer-events-auto rounded-md border border-slate-600 bg-slate-900/90 px-2 py-0.5 text-[0.65rem] font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                {t('Cerrar')}
              </button>
            )}
          </div>
          {cards.length === 0 ? (
            <p className="pointer-events-auto rounded-xl border border-dashed border-slate-700 bg-slate-900/90 p-3 text-sm text-slate-400">{t('No te quedan cartas en la mano.')}</p>
          ) : (
            <div ref={trayRef} data-hand data-crowded={crowded ? 'true' : undefined} className={`pointer-events-none flex h-[var(--hand-h)] w-full pt-2 [&>*]:pointer-events-auto ${crowded ? 'justify-start' : 'justify-center gap-[clamp(0.2rem,0.9vw,0.6rem)]'}`}>
              {cards.map((card, index) => view(card, index))}
            </div>
          )}
        </section>
      </div>
    );
  } else {
    dock = (
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center pb-2">
        <button
          type="button"
          data-hand-toggle
          aria-expanded="false"
          onClick={() => setPeek(true)}
          className="pointer-events-auto rounded-full border border-slate-600 bg-slate-900/95 px-4 py-1.5 text-xs font-semibold text-slate-200 shadow-lg hover:border-slate-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {t('Mano ({length}) · ver cartas', { length: cards.length })}
        </button>
      </div>
    );
  }

  if (!visible) return null;
  return (
    <>
      {dock}
      {drag !== null && dragCard !== undefined && (
        <div aria-hidden="true" data-drag-token className="pointer-events-none fixed z-40" style={{ left: drag.x, top: drag.y, transform: 'translate(-50%, -62%) rotate(-5deg)' }}>
          <DragToken card={dragCard} />
        </div>
      )}
    </>
  );
}
