import { useEffect, useRef } from 'react';
import type { Reward } from '../game/collection.ts';
import { formatChance } from '../game/drops.ts';
import type { PlayerId, Score } from '../game/types.ts';
import { CardImage, isLegendary, tierOf, typeColor } from './cardArt.tsx';
import { useLabels } from './labels.ts';
import type { Labels } from './labels.ts';
import { t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';

interface EndSummaryProps {
  readonly score: Score;
  readonly winner: PlayerId | 'draw';
  readonly onRestart: () => void;
  readonly onClose: () => void;
  /** Texto del botón principal; por defecto «Jugar otra partida». */
  readonly restartLabel?: string;
  /** Premio de la partida (carta nueva, límite diario o nada), si el juego tiene colección. */
  readonly reward?: Reward | null;
}

const CONFETTI_COLORS = ['#fbbf24', '#60a5fa', '#34d399', '#f472b6', '#f87171', '#fde68a'] as const;

/** Lluvia de confeti de la victoria. Es determinista (nada de azar al pintar): cada pieza sale de su posición, así que se pinta igual en el servidor y en el navegador. */
function Confetti() {
  return (
    <div data-confetti aria-hidden="true" className="confetti">
      {Array.from({ length: 36 }, (_, index) => (
        <i
          key={index}
          style={
            {
              '--x': `${(index * 29 + 7) % 100}%`,
              '--d': `${((index * 37) % 18) * 0.07}s`,
              '--dx': `${((index * 53) % 41) - 20}vw`,
              '--r': `${360 + ((index * 71) % 540)}deg`,
              '--c': CONFETTI_COLORS[index % CONFETTI_COLORS.length],
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

const TONE: Record<PlayerId | 'draw', string> = {
  P1: 'border-blue-400 text-blue-300',
  AI: 'border-red-400 text-red-300',
  draw: 'border-slate-400 text-slate-200',
};

function rowVerdict(winner: PlayerId | null, labels: Labels): { label: string; className: string } {
  if (winner === 'P1') return { label: labels.rowWins.P1, className: 'text-blue-300' };
  if (winner === 'AI') return { label: labels.rowWins.AI, className: 'text-red-300' };
  return { label: t('Empate'), className: 'text-slate-400' };
}

/** Qué se ha ganado con la partida: la carta que ha caído, el aviso del límite online o un recordatorio de que perder también suma. */
function RewardPanel({ reward }: { readonly reward: Reward }) {
  if (reward.kind === 'card') {
    const { card, isNew, copies, guaranteed, chance } = reward.drop;
    return (
      <section data-reward="card" data-reward-new={isNew} data-tier={tierOf(card)} data-legendary={isLegendary(card) ? 'true' : undefined} style={{ '--type-color': typeColor(card.primaryType) } as React.CSSProperties} aria-label={t('Carta conseguida')} className="animate-reveal relative mt-3 flex items-center gap-3 rounded-xl border-2 border-amber-300 bg-amber-950/30 p-2">
        {isNew && <span aria-hidden="true" className="reward-glow" />}
        <div className="card-stage relative h-16 w-16 shrink-0 overflow-hidden rounded-lg">
          <CardImage key={card.id} card={card} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-3xl" />
        </div>
        <div className="min-w-0 flex-1">
          <p data-reward-title className="text-[0.65rem] font-extrabold uppercase tracking-widest text-amber-300">{isNew ? t('¡Carta nueva!') : t('Copia nº {copies}', { copies: copies })}</p>
          <p data-reward-name className="truncate text-lg font-black leading-tight text-white">{card.name}</p>
          <p className="text-xs text-slate-300">
            {t('coste {cost} · poder {power}', { cost: card.cost, power: card.power })}
            {guaranteed !== null && <span data-reward-guaranteed className="ml-1 font-semibold text-amber-200">{t('· garantizada por racha')}</span>}
          </p>
          <p data-reward-chance className="text-[0.6rem] leading-tight text-slate-500" title={t('Probabilidad que tenía esta carta de salir en este premio')}>
            {t('Probabilidad de que saliera: {v1}', { v1: formatChance(chance) })}
          </p>
        </div>
      </section>
    );
  }
  if (reward.kind === 'online') {
    return (
      <p data-reward="online" className="mt-3 rounded-xl border border-slate-600 bg-slate-950 px-3 py-2 text-center text-xs text-slate-300">
        {t('Las partidas online no dan cartas de premio (así nadie puede conseguirlas con varias cuentas). Cuentan para tu ranking; contra la IA sí consigues cartas.')}
      </p>
    );
  }
  if (reward.outcome === 'win') return null;
  return (
    <p data-reward="none" className="mt-3 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-center text-xs text-slate-400">
      {t('Esta partida no da carta, pero te acerca a una carta poco común garantizada.')}
    </p>
  );
}

/** Resumen de fin de partida: desglose por fila, ganador de cada una, total final y el premio de la partida. */
export function EndSummary({ score, winner, onRestart, onClose, restartLabel = t('Jugar otra partida'), reward = null }: EndSummaryProps) {
  useBackHandler(true, onClose);
  const labels = useLabels();
  const restartRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    restartRef.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="animate-fade fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3">
      {winner === 'P1' && <Confetti />}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="end-title"
        data-end-summary
        data-winner={winner}
        className={`animate-rise max-h-full w-full max-w-md overflow-y-auto rounded-2xl border-2 bg-slate-900 p-4 shadow-2xl ${TONE[winner].split(' ')[0]}`}
      >
        <p className="text-center text-[0.65rem] font-bold uppercase tracking-widest text-slate-400">{t('Fin de partida')}</p>
        <h2 id="end-title" data-end-title className={`animate-pop mb-4 text-center text-2xl font-black ${TONE[winner].split(' ')[1]}`}>{labels.wins[winner]}</h2>

        <table className="w-full border-separate border-spacing-y-1.5 text-sm" aria-label={t('Desglose por fila')}>
          <thead>
            <tr className="text-[0.65rem] uppercase tracking-wider text-slate-400">
              <th className="px-2 text-left font-semibold">{t('Fila')}</th>
              <th className="px-2 text-center font-semibold text-blue-300">{labels.name.P1}</th>
              <th className="px-2 text-center font-semibold text-red-300">{labels.name.AI}</th>
              <th className="px-2 text-right font-semibold">{t('Resultado')}</th>
            </tr>
          </thead>
          <tbody>
            {score.rows.map((row) => {
              const verdict = rowVerdict(row.winner, labels);
              return (
                <tr key={row.row} data-end-row={row.row} data-winner={row.winner ?? 'none'} style={{ animationDelay: `${0.35 + row.row * 0.12}s` }} className="animate-rise bg-slate-800">
                  <td className="rounded-l-lg px-2 py-2 font-bold">{t('Fila {v1}', { v1: row.row + 1 })}</td>
                  <td className={`px-2 py-2 text-center text-lg font-black tabular-nums ${row.winner === 'P1' ? 'text-blue-300' : 'text-slate-400'}`}>{row.P1}</td>
                  <td className={`px-2 py-2 text-center text-lg font-black tabular-nums ${row.winner === 'AI' ? 'text-red-300' : 'text-slate-400'}`}>{row.AI}</td>
                  <td className={`rounded-r-lg px-2 py-2 text-right text-xs font-bold ${verdict.className}`}>
                    {verdict.label}
                    <span className="block text-[0.65rem] font-semibold text-slate-400" data-end-points>{t('{points} pts', { points: row.points > 0 ? `+${row.points}` : '+0' })}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-3 flex items-center justify-around rounded-xl border border-slate-700 bg-slate-950 py-3" data-end-total>
          <div className="text-center">
            <p className="text-[0.65rem] font-bold uppercase tracking-wider text-blue-300">{labels.name.P1}</p>
            <p data-end-total-p1 className={`text-4xl font-black tabular-nums ${winner === 'P1' ? 'text-blue-300' : 'text-slate-400'}`}>{score.totals.P1}</p>
          </div>
          <p className="text-[0.65rem] font-bold uppercase tracking-wider text-slate-500">{t('Total final')}</p>
          <div className="text-center">
            <p className="text-[0.65rem] font-bold uppercase tracking-wider text-red-300">{labels.name.AI}</p>
            <p data-end-total-ai className={`text-4xl font-black tabular-nums ${winner === 'AI' ? 'text-red-300' : 'text-slate-400'}`}>{score.totals.AI}</p>
          </div>
        </div>
        <p className="mt-2 text-center text-[0.7rem] text-slate-400">{t('En cada fila solo suma el jugador con más poder; un empate no puntúa.')}</p>
        {reward !== null && <RewardPanel reward={reward} />}

        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            ref={restartRef}
            type="button"
            data-end-restart
            onClick={onRestart}
            className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-bold text-emerald-950 hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {restartLabel}
          </button>
          <button
            type="button"
            data-end-close
            onClick={onClose}
            className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-semibold text-slate-300 hover:border-slate-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {t('Ver el tablero')}
          </button>
        </div>
      </div>
    </div>
  );
}
