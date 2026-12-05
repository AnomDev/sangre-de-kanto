import type { GameState, PlayerId, Score } from '../game/types.ts';
import { FullscreenButton } from './FullscreenButton.tsx';
import { SoundButton } from './SoundButton.tsx';
import { useLabels } from './labels.ts';
import { t } from '../i18n/index.ts';

interface HeaderProps {
  readonly game: GameState;
  readonly score: Score;
  readonly winner: PlayerId | 'draw' | null;
  /** Vuelve al menú principal; ausente en la partida online (allí se abandona desde la barra de estado). */
  readonly onExit?: (() => void) | undefined;
}

export function Header({ game, score, winner, onExit }: HeaderProps) {
  const { P1, AI } = score.totals;
  const labels = useLabels();
  const p1Leads = P1 > AI;
  const aiLeads = AI > P1;
  const finished = game.status === 'finished';
  return (
    <header className="flex w-full max-w-[var(--game-w)] shrink-0 items-center gap-2">
      <div className="min-w-0 flex-1">
        <h1 className="sr-only">{t('Sangre de Kanto')}</h1>
        <p data-subtitle className="hidden truncate text-[0.68rem] leading-tight text-slate-400 [@media(min-height:760px)]:block">{t('Gana cada fila quien sume más poder.')}</p>
      </div>
      <div
        data-global-score
        aria-label={t('Marcador global: {P1} {P12}, {AI} {AI2}', { P1: labels.name.P1, P12: P1, AI: labels.name.AI, AI2: AI })}
        className={`flex shrink-0 items-center gap-3 lg:order-first rounded-xl border-2 px-3 py-1 ${finished ? (winner === 'P1' ? 'border-blue-400' : winner === 'AI' ? 'border-red-400' : 'border-slate-400') : 'border-slate-700'} bg-slate-900`}
      >
        <div className="text-center leading-none">
          <p className="text-[0.5rem] font-bold uppercase tracking-wider text-blue-300">{labels.name.P1}</p>
          <p data-total="P1" className={`text-xl font-black tabular-nums sm:text-2xl ${p1Leads ? 'text-blue-300' : 'text-slate-400'}`}>{P1}</p>
        </div>
        <p className="w-12 text-center text-[0.5rem] font-bold uppercase leading-tight tracking-wider text-slate-500">{t('Marcador global')}</p>
        <div className="text-center leading-none">
          <p className="text-[0.5rem] font-bold uppercase tracking-wider text-red-300">{labels.name.AI}</p>
          <p data-total="AI" className={`text-xl font-black tabular-nums sm:text-2xl ${aiLeads ? 'text-red-300' : 'text-slate-400'}`}>{AI}</p>
        </div>
      </div>
      {onExit !== undefined && (
        <button
          type="button"
          data-menu-open
          onClick={() => {
            if (game.turn === 0 || game.status === 'finished' || window.confirm(t('¿Volver al menú? Se perderá la partida actual.'))) onExit();
          }}
          className="shrink-0 rounded-lg border border-slate-600 bg-slate-900 px-2 py-1 text-[0.7rem] font-semibold leading-tight text-slate-200 hover:border-slate-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span aria-hidden="true">☰</span>
          <span className="hidden min-[520px]:inline">{' '}{t('Menú')}</span>
        </button>
      )}
      <SoundButton />
      <FullscreenButton />
    </header>
  );
}
