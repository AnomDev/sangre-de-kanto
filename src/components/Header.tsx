import type { GameState, PlayerId, Score } from '../game/types.ts';
import { FullscreenButton } from './FullscreenButton.tsx';
import { SoundButton } from './SoundButton.tsx';
import { useLabels } from './labels.ts';
import { t } from '../i18n/index.ts';

interface HeaderProps {
  readonly game: GameState;
  readonly score: Score;
  readonly winner: PlayerId | 'draw' | null;
  readonly legendOpen: boolean;
  readonly onToggleLegend: () => void;
  /** Abre el constructor de mazos; ausente cuando se juega con el mazo básico. */
  readonly onOpenDeckBuilder?: (() => void) | undefined;
  /** El jugador usa un mazo propio (y no uno aleatorio). */
  readonly deckIsCustom?: boolean;
  /** Vuelve al menú principal; ausente en la partida online (allí se abandona desde la barra de estado). */
  readonly onExit?: (() => void) | undefined;
}

function CardBacks({ count }: { readonly count: number }) {
  return (
    <span className="hidden gap-0.5 min-[760px]:flex" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className="h-3 w-2 rounded-sm border border-red-400/60 bg-red-900" />
      ))}
    </span>
  );
}

export function Header({ game, score, winner, legendOpen, onToggleLegend, onOpenDeckBuilder, deckIsCustom = false, onExit }: HeaderProps) {
  const { P1, AI } = score.totals;
  const labels = useLabels();
  const p1Leads = P1 > AI;
  const aiLeads = AI > P1;
  const finished = game.status === 'finished';
  return (
    <header className="flex w-full max-w-[var(--game-w)] shrink-0 items-center gap-2">
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-sm font-extrabold leading-tight tracking-tight sm:text-lg"><span className="brand-mark" aria-hidden="true" /><span className="hidden min-[430px]:inline">{t('Sangre de Kanto')}</span><span className="sr-only min-[430px]:hidden">{t('Sangre de Kanto')}</span></h1>
        <p data-subtitle className="hidden truncate text-[0.68rem] leading-tight text-slate-400 [@media(min-height:760px)]:block">{t('Gana cada fila quien sume más poder.')}</p>
      </div>
      <div
        data-global-score
        aria-label={t('Marcador global: {P1} {P12}, {AI} {AI2}', { P1: labels.name.P1, P12: P1, AI: labels.name.AI, AI2: AI })}
        className={`flex shrink-0 items-center gap-2 rounded-xl border-2 px-2.5 py-0.5 ${finished ? (winner === 'P1' ? 'border-blue-400' : winner === 'AI' ? 'border-red-400' : 'border-slate-400') : 'border-slate-700'} bg-slate-900`}
      >
        <div className="text-center leading-none">
          <p className="text-[0.5rem] font-bold uppercase tracking-wider text-blue-300">{labels.name.P1}</p>
          <p data-total="P1" className={`text-xl font-black tabular-nums sm:text-2xl ${p1Leads ? 'text-blue-300' : 'text-slate-400'}`}>{P1}</p>
        </div>
        <p className="hidden text-[0.48rem] font-bold uppercase leading-tight tracking-wider text-slate-500 min-[420px]:block">{t('Marcador')}<br />{t('global')}</p>
        <div className="text-center leading-none">
          <p className="text-[0.5rem] font-bold uppercase tracking-wider text-red-300">{labels.name.AI}</p>
          <p data-total="AI" className={`text-xl font-black tabular-nums sm:text-2xl ${aiLeads ? 'text-red-300' : 'text-slate-400'}`}>{AI}</p>
        </div>
      </div>
      <div className="hidden shrink-0 flex-col items-end gap-0.5 text-[0.62rem] leading-tight text-slate-400 min-[620px]:flex">
        <span className="flex items-center gap-1.5">
          {t('{AI}: {length} en mano', { AI: labels.name.AI, length: game.hands.AI.length })}{' '}<CardBacks count={game.hands.AI.length} />
        </span>
        <span data-decks>{t('Mazo: {v1} {length} · {AI} {length2}', { v1: labels.name.P1.toLowerCase(), length: game.decks.P1.length, AI: labels.name.AI, length2: game.decks.AI.length })}</span>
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
      {onOpenDeckBuilder !== undefined && (
        <button
          type="button"
          data-deckbuilder-open
          onClick={onOpenDeckBuilder}
          title={deckIsCustom ? t('Editar tu mazo (se usa en cada partida)') : t('Construir tu propio mazo')}
          className={`shrink-0 rounded-lg border px-2 py-1 text-[0.7rem] font-semibold leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${deckIsCustom ? 'border-emerald-400 bg-emerald-900/40 text-emerald-200' : 'border-slate-600 bg-slate-900 text-slate-200 hover:border-slate-300 hover:text-white'}`}
        >
          <span aria-hidden="true">▤</span>
          <span className="hidden min-[520px]:inline">{' '}{t('Mi mazo')}</span>
        </button>
      )}
      <button
        type="button"
        data-legend-toggle
        aria-expanded={legendOpen}
        onClick={onToggleLegend}
        className={`shrink-0 rounded-lg border px-2 py-1 text-[0.7rem] font-semibold leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${legendOpen ? 'border-sky-400 bg-sky-900/50 text-sky-200' : 'border-slate-600 bg-slate-900 text-slate-200 hover:border-slate-300 hover:text-white'}`}
      >
        <span aria-hidden="true">?</span>
        <span className="hidden min-[520px]:inline">{' '}{t('Leyenda')}</span>
      </button>
      <SoundButton />
      <FullscreenButton />
    </header>
  );
}
