import type { ReactNode } from 'react';
import { strongAgainst, typeBreakdown, typeLabel, weakAgainst } from '../game/elements.ts';
import { evolutionBonus } from '../game/evolution.ts';
import { describeAbility } from '../game/pokemonCards.ts';
import type { Board, Card, Cell } from '../game/types.ts';
import { ABILITY_NAME, ABILITY_REACH } from './abilityText.ts';
import { typeStyle } from './cardArt.tsx';
import { PatternGrid } from './PatternGrid.tsx';
import { t } from '../i18n/index.ts';

const signed = (value: number): string => (value > 0 ? `+${value}` : String(value));
const names = (types: readonly string[]): string => (types.length === 0 ? t('ninguno') : types.map(typeLabel).join(', '));

interface CardTipProps {
  readonly card: Card;
  /** Si la carta está en el tablero: su casilla y el tablero, para desglosar su poder real. */
  readonly onBoard?: { readonly cell: Cell; readonly board: Board; readonly row: number; readonly col: number };
  /** Mientras se elige en qué carta se transforma Ditto: el poder que pierde al copiarla. Muestra en qué se convertiría. */
  readonly copyPenalty?: number;
}

/** Ficha emergente de una carta: coste, poder, qué hace su habilidad y cómo le afectan los tipos. */
export function CardTip({ card, onBoard, copyPenalty }: CardTipProps) {
  const style = typeStyle(card.primaryType);
  const type = card.primaryType;
  const breakdown = onBoard === undefined ? null : typeBreakdown(onBoard.board, onBoard.row, onBoard.col);
  const bonus = onBoard?.cell.bonus ?? 0;
  const evolved = onBoard === undefined ? 0 : evolutionBonus(card);
  const rowNames = (positions: readonly { row: number; col: number }[]): string =>
    positions.map((position) => onBoard?.board[position.row][position.col].card?.name ?? '').join(', ');
  return (
    <div data-tip-box className={`w-[17.5rem] rounded-xl border-2 bg-slate-950 p-2.5 text-xs leading-snug text-slate-200 shadow-2xl ${style.border}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold leading-tight text-white">{card.name}</p>
          <span className="mt-0.5 flex flex-wrap items-center gap-1">
            {style.label !== '' && <span className={`rounded px-1.5 py-0.5 text-[0.55rem] font-extrabold uppercase leading-none ${style.chip}`}>{style.label}</span>}
            <span className="flex gap-[0.15rem]" aria-label={t('Coste {cost}', { cost: card.cost })}>
              {Array.from({ length: card.cost }, (_, index) => (
                <span key={index} className="h-2.5 w-2.5 rounded-full bg-gradient-to-b from-amber-100 to-amber-400 ring-1 ring-amber-200/70" />
              ))}
            </span>
            <span className="text-[0.6rem] text-slate-400">{t('coste {cost}', { cost: card.cost })}</span>
          </span>
        </div>
        <div className="shrink-0 text-right leading-none">
          <p className="text-[0.5rem] font-bold uppercase tracking-wider text-slate-400">{t('Poder')}</p>
          <p className="text-2xl font-black tabular-nums text-amber-300">{onBoard === undefined ? card.power : Math.max(0, card.power + bonus + (breakdown?.delta ?? 0))}</p>
        </div>
      </div>

      {onBoard !== undefined && (bonus !== 0 || evolved !== 0 || (breakdown?.delta ?? 0) !== 0) && (
        <p data-tip-power className="mt-1.5 rounded-md bg-slate-900 px-2 py-1 text-[0.68rem] text-slate-300">
          {t('Base {power}', { power: card.power - evolved })}
          {evolved !== 0 && <span data-tip-evolution className="text-lime-300"> {t('{value} evolución', { value: signed(evolved) })}</span>}
          {bonus !== 0 && <span className={bonus > 0 ? 'text-lime-300' : 'text-red-400'}> {t('{value} habilidad', { value: signed(bonus) })}</span>}
          {(breakdown?.delta ?? 0) !== 0 && <span className={(breakdown?.delta ?? 0) > 0 ? 'text-lime-300' : 'text-red-400'}> {t('{value} tipo', { value: signed(breakdown?.delta ?? 0) })}</span>}
        </p>
      )}

      {onBoard !== undefined && copyPenalty !== undefined && (
        <p data-tip-copy className="mt-1.5 rounded-md border border-violet-400/60 bg-violet-950/70 px-2 py-1 text-[0.68rem] text-violet-100">
          {t('Si Ditto se transforma en esta carta: poder base {power} (el de la carta menos {penalty}), con su misma área, habilidad y tipo.', { power: Math.max(1, card.power - copyPenalty), penalty: copyPenalty })}
        </p>
      )}

      <div data-tip-area className="mt-2 flex items-center gap-2.5 border-t border-slate-700 pt-2">
        <PatternGrid pattern={card.influencePattern} size={4.4} mirrored={onBoard?.cell.owner === 'AI'} />
        <div className="min-w-0">
          <p className="text-[0.62rem] font-extrabold uppercase tracking-wider text-emerald-300">{t('Área de influencia · {length} casillas', { length: card.influencePattern.length })}</p>
          <p className="mt-0.5 text-slate-400">{t('Al jugarla, las casillas en verde pasan a ser tuyas (o ganan un peón si ya lo eran). El cuadro blanco es la carta.')}</p>
        </div>
      </div>

      <div data-tip-ability className="mt-2 border-t border-slate-700 pt-2">
        {card.ability !== undefined ? (
          <>
            <p className="text-[0.62rem] font-extrabold uppercase tracking-wider text-violet-300">{t('Habilidad · {v1}', { v1: ABILITY_NAME[card.ability.type] })}</p>
            <p className="mt-0.5 text-slate-100">{describeAbility(card.ability)}</p>
            <p className="mt-0.5 text-slate-400">{ABILITY_REACH[card.ability.type]}</p>
            {onBoard !== undefined && <p className="mt-0.5 text-slate-500">{t('Se aplicó una sola vez, al jugarla.')}</p>}
          </>
        ) : (
          <p className="text-slate-400">{t('Sin habilidad: solo aporta su poder y su influencia.')}</p>
        )}
      </div>

      {type !== undefined && (
        <div data-tip-type className="mt-2 border-t border-slate-700 pt-2">
          <p className="text-[0.62rem] font-extrabold uppercase tracking-wider text-sky-300">{t('Tipo {label}', { label: style.label })}</p>
          <p className="mt-0.5"><span className="text-lime-300">{t('Gana a:')}</span> {names(strongAgainst(type))}</p>
          <p><span className="text-red-400">{t('Pierde contra:')}</span> {names(weakAgainst(type))}</p>
          {breakdown === null ? (
            <p className="mt-0.5 text-slate-400">{t('En su fila: +1 por cada rival al que gana, −1 por cada rival que le gana, +1 por cada aliada del mismo tipo (máx. 2 de cada).')}</p>
          ) : (
            <div className="mt-0.5 text-slate-300">
              {breakdown.advantage.length > 0 && <p>{t('Ventaja sobre {v1}.', { v1: rowNames(breakdown.advantage) })}</p>}
              {breakdown.disadvantage.length > 0 && <p>{t('Desventaja contra {v1}.', { v1: rowNames(breakdown.disadvantage) })}</p>}
              {breakdown.allies.length > 0 && <p>{t('Afinidad con {v1}.', { v1: rowNames(breakdown.allies) })}</p>}
              {breakdown.advantage.length + breakdown.disadvantage.length + breakdown.allies.length === 0 && <p className="text-slate-400">{t('Ahora mismo no hay cartas de la fila que cambien su poder.')}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Contenido del tooltip para un elemento marcado con `data-tip`: `card:<id>` (carta de la mano) o `cell:<fila>,<columna>` (carta en el tablero).
 * Devuelve null si el elemento ya no existe. `copyPenalty` solo se indica mientras Ditto elige en qué carta transformarse.
 */
export function tipFor(key: string, hand: readonly Card[], board: Board, copyPenalty?: number): ReactNode | null {
  if (key.startsWith('card:')) {
    const card = hand.find((item) => item.id === key.slice(5));
    return card === undefined ? null : <CardTip card={card} />;
  }
  if (key.startsWith('cell:')) {
    const [row, col] = key.slice(5).split(',').map(Number);
    const cell = board[row]?.[col];
    if (cell === undefined || cell.card === null) return null;
    return <CardTip card={cell.card} onBoard={{ cell, board, row, col }} {...(copyPenalty === undefined ? {} : { copyPenalty })} />;
  }
  return null;
}
