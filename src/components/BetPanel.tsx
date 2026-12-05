import { useMemo, useState } from 'react';
import { canPick, pickCount, validatePicks, whyNotPick } from '../game/bets.ts';
import type { Bet, Owned, Picks } from '../game/bets.ts';
import { tradeValue } from '../game/trade.ts';
import type { Card } from '../game/types.ts';
import type { BetPhase } from '../online/betFlow.ts';
import { CardImage, typeStyle } from './cardArt.tsx';
import { t } from '../i18n/index.ts';

export interface BetPanelProps {
  readonly phase: Exclude<BetPhase, 'none' | 'undecided'>;
  readonly bet: Bet;
  readonly rivalName: string;
  /** La Pokédex completa, para poner nombre e imagen a cada carta. */
  readonly catalog: readonly Card[];
  /** Cartas del mazo con el que jugó el perdedor (y que puede entregar) entre las que elige el ganador; null si no se pudo leer. */
  readonly pool: Owned | null;
  readonly required: number;
  /** Cartas que se eligieron, cuando ya se eligió. */
  readonly picks: Picks | null;
  /** Cartas que el perdedor entregó de verdad. */
  readonly given: Picks | null;
  readonly working: boolean;
  readonly error: string | null;
  /** La partida terminó por un abandono (no por el marcador). */
  readonly forfeit: 'me' | 'rival' | null;
  /** Soy el ganador (en la fase `done`, para saber si me llevo o entrego las cartas). */
  readonly iWon: boolean;
  readonly onSubmit: (picks: Picks) => Promise<string | null>;
  readonly onClose: () => void;
  readonly onLeave: () => void;
}

const BUTTON = 'rounded-lg px-3 py-1.5 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40';
const cards = (n: number): string => `${n} ${n === 1 ? t('carta') : t('cartas')}`;

function Pawns({ cost }: { readonly cost: number }) {
  return (
    <span className="flex gap-[0.12rem]" aria-hidden="true">
      {Array.from({ length: cost }, (_, index) => (
        <span key={index} className="h-2 w-2 rounded-full bg-gradient-to-b from-amber-100 to-amber-400 ring-1 ring-amber-200/70" />
      ))}
    </span>
  );
}

function CardList({ ids, catalog, tone }: { readonly ids: Picks; readonly catalog: readonly Card[]; readonly tone: string }) {
  const byId = new Map(catalog.map((card) => [card.id, card]));
  const rows = Object.entries(ids).flatMap(([id, count]) => {
    const card = byId.get(id);
    return card === undefined ? [] : [{ card, count }];
  });
  return (
    <ul data-bet-cards className="flex flex-wrap justify-center gap-1.5">
      {rows.map(({ card, count }) => (
        <li key={card.id} data-bet-card={card.id} className={`flex w-[5.2rem] flex-col items-center gap-0.5 rounded-lg border-2 bg-slate-950 p-1 ${typeStyle(card.primaryType).border} ${tone}`}>
          <span className="relative aspect-square w-full rounded bg-black/30">
            <CardImage key={card.id} card={card} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-xl" />
          </span>
          <span className="max-w-full truncate text-[0.65rem] font-bold leading-tight">{card.name}</span>
          <span className="flex items-center gap-1 text-[0.6rem] text-slate-400"><Pawns cost={card.cost} /> {card.power}{count > 1 ? ` · ×${count}` : ''}</span>
        </li>
      ))}
    </ul>
  );
}

/** Cartas del perdedor ordenadas de más a menos valiosas: lo que el ganador querrá mirar primero. */
const byValue = (a: Card, b: Card): number => tradeValue(b) - tradeValue(a) || a.name.localeCompare(b.name, 'es');

function Chooser({ bet, rivalName, catalog, pool, required, working, error, onSubmit, onClose }: Pick<BetPanelProps, 'bet' | 'rivalName' | 'catalog' | 'pool' | 'required' | 'working' | 'error' | 'onSubmit' | 'onClose'>) {
  const [choice, setChoice] = useState<Picks>({});
  const [message, setMessage] = useState<string | null>(null);
  const available = useMemo(() => (pool === null ? [] : catalog.filter((card) => (pool[card.id] ?? 0) > 0).sort(byValue)), [catalog, pool]);
  if (pool === null || required === 0) {
    return (
      <>
        <p data-bet-note className="text-sm text-slate-300">
          {pool === null ? t('No se pudo leer la colección de {rivalName}, así que no hay cartas que cobrar.', { rivalName: rivalName }) : t('{rivalName} no tiene cartas de su mazo que pueda entregar sin quedarse sin mazo: no hay nada que cobrar.', { rivalName: rivalName })}
        </p>
        <div className="flex justify-center"><button type="button" data-bet-close onClick={onClose} className={`${BUTTON} bg-slate-700 text-white hover:bg-slate-600`}>{t('Cerrar')}</button></div>
      </>
    );
  }
  const chosen = pickCount(choice);
  const check = validatePicks(pool, catalog, choice, bet, false);
  const change = (id: string, delta: number): void => {
    setMessage(null);
    const next = { ...choice };
    const count = (next[id] ?? 0) + delta;
    if (count <= 0) delete next[id];
    else next[id] = count;
    setChoice(next);
  };
  const best = (): void => {
    setMessage(null);
    const next: Record<string, number> = {};
    let guard = 0;
    while (pickCount(next) < required && guard++ < 400) {
      const card = available.find((item) => canPick(pool, catalog, next, item.id, bet, false));
      if (card === undefined) break;
      next[card.id] = (next[card.id] ?? 0) + 1;
    }
    setChoice(next);
  };
  const confirm = async (): Promise<void> => {
    const failure = await onSubmit(choice);
    if (failure !== null) setMessage(failure);
  };
  return (
    <>
      <p className="text-sm text-slate-300">{t('Elige')}{' '}<span data-bet-required className="font-bold text-amber-300">{cards(required)}</span>{' '}{t('del mazo con el que ha jugado {rivalName}. Se las llevarás a tu colección.', { rivalName: rivalName })}</p>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span data-bet-count className={`font-bold tabular-nums ${chosen === required ? 'text-emerald-300' : 'text-slate-200'}`}>{t('{chosen}/{required} elegidas', { chosen: chosen, required: required })}</span>
        <button type="button" data-bet-best onClick={best} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">{t('Elegir las mejores')}</button>
      </div>
      <ul data-bet-pool className="grid max-h-[46dvh] gap-1.5 overflow-y-auto pr-1 [grid-template-columns:repeat(auto-fill,minmax(5.4rem,1fr))]">
        {available.map((card) => {
          const have = pool[card.id] ?? 0;
          const taken = choice[card.id] ?? 0;
          const addable = canPick(pool, catalog, choice, card.id, bet, false);
          const blockedWhy = addable ? null : whyNotPick(pool, catalog, choice, card, bet, false);
          const hint = blockedWhy ?? t('Elegir una copia de {name}', { name: card.name });
          return (
            <li key={card.id} data-bet-pick={card.id} data-taken={taken} className={`flex flex-col items-center gap-0.5 rounded-lg border-2 bg-slate-950 p-1 ${typeStyle(card.primaryType).border} ${taken > 0 ? 'ring-2 ring-emerald-400/80' : ''}`}>
              <span className="relative aspect-square w-full rounded bg-black/30">
                <CardImage key={card.id} card={card} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-xl" />
                {have > 1 && <span className="absolute left-0.5 top-0.5 rounded bg-slate-900/90 px-1 text-[0.55rem] font-bold leading-tight text-amber-300">×{have}</span>}
              </span>
              <span className="max-w-full truncate text-[0.65rem] font-bold leading-tight">{card.name}</span>
              <span className="flex items-center gap-1 text-[0.6rem] text-slate-400"><Pawns cost={card.cost} /> {card.power}</span>
                <span className="flex items-center gap-1">
                  <button type="button" onClick={() => change(card.id, -1)} disabled={taken === 0} aria-label={t('Quitar una copia de {name}', { name: card.name })} className="hit-compact h-5 w-5 rounded bg-slate-800 text-xs font-bold leading-none text-slate-200 hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-30">−</button>
                  <span className="w-3 text-center text-xs font-bold tabular-nums text-emerald-300">{taken}</span>
                  <span data-pick-add-wrap title={blockedWhy ?? undefined} onClick={blockedWhy === null ? undefined : () => setMessage(blockedWhy)} className={blockedWhy === null ? '' : 'cursor-not-allowed'}>
                    <button type="button" data-pick-add onClick={() => change(card.id, 1)} disabled={!addable} aria-label={hint} title={hint} className="hit-compact h-5 w-5 rounded bg-emerald-600 text-xs font-bold leading-none text-white hover:bg-emerald-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:pointer-events-none disabled:opacity-30">+</button>
                  </span>
                </span>
            </li>
          );
        })}
      </ul>
      {(message ?? error) !== null && <p role="alert" data-bet-error className="rounded-lg border border-red-400/60 bg-red-950/50 px-2 py-1 text-xs text-red-200">{message ?? error}</p>}
      {!check.ok && chosen > 0 && message === null && <p data-bet-hint className="text-xs text-slate-400">{check.message}</p>}
      <div className="flex justify-center gap-2">
        <button type="button" data-bet-later onClick={onClose} className={`${BUTTON} border border-slate-600 bg-slate-900 text-slate-200 hover:border-slate-300`}>{t('Ahora no')}</button>
        <button type="button" data-bet-confirm disabled={!check.ok || working} onClick={() => void confirm()} className={`${BUTTON} bg-emerald-500 text-emerald-950 hover:bg-emerald-400`}>{working ? t('Enviando…') : t('Llevármelas')}</button>
      </div>
    </>
  );
}

/**
 * Panel de la apuesta, que aparece sobre el final de la partida: quien gana elige las cartas del perdedor, quien pierde espera y ve lo que entrega.
 * En caso de empate nadie paga.
 */
export function BetPanel(props: BetPanelProps) {
  const { phase, bet, rivalName, catalog, picks, given, forfeit, iWon, onClose, onLeave } = props;
  const title = phase === 'draw' ? t('Empate: nadie pierde cartas') : phase === 'choose' ? t('¡Ganas la apuesta!') : phase === 'waiting' ? t('Pierdes la apuesta') : iWon ? t('¡Te llevas las cartas!') : t('Has entregado tus cartas');
  const shown = phase === 'done' ? (iWon ? picks : given !== null && Object.keys(given).length > 0 ? given : picks) : null;
  return (
    <div data-bet-panel data-bet-phase={phase} role="dialog" aria-modal="true" aria-label={t('Apuesta')} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-3">
      <div className="flex max-h-full w-full max-w-xl flex-col gap-2.5 overflow-y-auto rounded-2xl border-2 border-amber-300 bg-slate-950 p-4 text-slate-100 shadow-2xl">
        <div className="text-center">
          <p className="text-[0.65rem] font-extrabold uppercase tracking-widest text-amber-300">{bet === 1 ? t('Apuesta de 1 carta') : t('Apuesta de {bet} cartas', { bet: bet })}</p>
          <h2 data-bet-title className="text-xl font-black">{title}</h2>
          {forfeit !== null && <p data-bet-forfeit className="text-xs text-slate-400">{forfeit === 'me' ? t('Abandonaste la partida.') : t('{rivalName} abandonó la partida.', { rivalName: rivalName })}</p>}
        </div>
        {phase === 'choose' && <Chooser {...props} />}
        {phase === 'waiting' && (
          <>
            <p data-bet-note className="text-center text-sm text-slate-300">
              {t('{rivalName} está eligiendo {v2} de tu colección. Las perderás en cuanto elija, aunque no estés delante: se te descontarán la próxima vez que abras el multijugador.', { rivalName: rivalName, v2: cards(bet) })}
            </p>
            <p className="animate-pulse text-center text-xs text-slate-400">{t('Esperando su elección…')}</p>
            <div className="flex justify-center gap-2">
              <button type="button" data-bet-close onClick={onClose} className={`${BUTTON} bg-slate-700 text-white hover:bg-slate-600`}>{t('Cerrar')}</button>
              {forfeit === 'me' && <button type="button" data-bet-leave onClick={onLeave} className={`${BUTTON} border border-slate-600 bg-slate-900 text-slate-200 hover:border-slate-300`}>{t('Volver al lobby')}</button>}
            </div>
          </>
        )}
        {phase === 'draw' && (
          <>
            <p data-bet-note className="text-center text-sm text-slate-300">{t('La partida terminó en empate: ninguno de los dos entrega cartas.')}</p>
            <div className="flex justify-center"><button type="button" data-bet-close onClick={onClose} className={`${BUTTON} bg-slate-700 text-white hover:bg-slate-600`}>{t('Cerrar')}</button></div>
          </>
        )}
        {phase === 'done' && (
          <>
            {shown !== null && Object.keys(shown).length > 0 ? <CardList ids={shown} catalog={catalog} tone={iWon ? 'shadow-[0_0_12px_rgba(52,211,153,0.5)]' : 'opacity-80'} /> : <p data-bet-note className="text-center text-sm text-slate-300">{t('No se pudo traspasar ninguna carta.')}</p>}
            {!iWon && given !== null && picks !== null && pickCount(given) < pickCount(picks) && <p data-bet-partial className="text-center text-xs text-amber-300">{t('Solo se pudieron entregar {v1} de las {v2} elegidas: ya no tenías las demás.', { v1: cards(pickCount(given)), v2: pickCount(picks) })}</p>}
            <div className="flex justify-center gap-2">
              <button type="button" data-bet-close onClick={onClose} className={`${BUTTON} bg-slate-700 text-white hover:bg-slate-600`}>{t('Cerrar')}</button>
              {forfeit !== null && <button type="button" data-bet-leave onClick={onLeave} className={`${BUTTON} border border-slate-600 bg-slate-900 text-slate-200 hover:border-slate-300`}>{t('Volver al lobby')}</button>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
