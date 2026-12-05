import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useDuelAudio } from '../audio/useDuelAudio.ts';
import { useMusic } from '../audio/useMusic.ts';
import type { Reward } from '../game/collection.ts';
import { getValidCells, posKey } from '../game/preview.ts';
import type { Duel } from '../hooks/useDuel.ts';
import { Board } from './Board.tsx';
import type { FxMark } from './Board.tsx';
import { tipFor } from './CardTip.tsx';
import { CardImage, typeStyle } from './cardArt.tsx';
import { EndSummary } from './EndSummary.tsx';
import { EvolutionDetail } from './EvolutionDetail.tsx';
import { Hand } from './Hand.tsx';
import { Header } from './Header.tsx';
import { useLabels } from './labels.ts';
import { StatusBar } from './StatusBar.tsx';
import { TooltipLayer } from './TooltipLayer.tsx';
import { t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';

export interface DuelScreenProps {
  /** Estado y acciones de la partida: el del modo contra la IA (`useDuel`) o el online (`useOnlineDuel`). */
  readonly duel: Omit<Duel, 'restart'>;
  /** Botón de la partida terminada y del resumen final (jugar de nuevo, o volver al lobby en el modo online). */
  readonly onRestart: () => void;
  /** Botón «Abandonar/Reiniciar» de la barra de estado; por defecto es el mismo que `onRestart`. */
  readonly onReset?: () => void;
  /** Avisos que se muestran entre la cabecera y la barra de estado. */
  readonly notices?: ReactNode;
  readonly onExit?: (() => void) | undefined;
  /** Texto del botón del resumen final. */
  readonly summaryRestartLabel?: string;
  /** Premio de la partida terminada (la carta que ha caído), si el juego tiene colección. */
  readonly reward?: Reward | null;
  /** Si se indica, solo estas cartas de la mano se pueden jugar (el tutorial atenua las demás). */
  readonly playableCards?: ReadonlySet<string> | undefined;
  /** No abrir el resumen de fin de partida (el tutorial da el marcador con el Profesor Oak). */
  readonly hideSummary?: boolean;
}

/** Pantalla de una partida: cabecera, barra de estado, tablero, mano y resumen final. La comparten el modo contra la IA y el online. */
export function DuelScreen({ duel, onRestart, onReset, notices, onExit, summaryRestartLabel, reward = null, playableCards, hideSummary = false }: DuelScreenProps) {
  const { game, humanTurn } = duel;
  useDuelAudio(duel, reward);
  useMusic('battle');
  const copyPending = duel.copyPending ?? null;
  const evolutionPending = duel.evolutionPending ?? null;
  const [closedAtTurn, setClosedAtTurn] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const detailForm = evolutionPending?.forms.find((form) => form.id === detailId) ?? null;
  const copyPenalty = copyPending === null ? undefined : (game.hands.P1.find((card) => card.id === copyPending.cardId)?.ability?.value ?? 0);
  const resolveTip = useCallback((key: string) => tipFor(key, game.hands.P1, game.board, copyPenalty), [game, copyPenalty]);
  const showSummary = !hideSummary && game.status === 'finished' && duel.winner !== null && closedAtTurn !== game.turn;
  const tapInspect = duel.selectedId === null && copyPending === null && evolutionPending === null;

  const playableIds = useMemo(() => {
    const ids = new Set<string>();
    if (humanTurn) for (const card of game.hands.P1) if ((playableCards === undefined || playableCards.has(card.id)) && getValidCells(game, card.id).size > 0) ids.add(card.id);
    return ids;
  }, [game, humanTurn, playableCards]);

  const fx = useMemo(() => {
    const marks = new Map<string, FxMark>();
    for (const change of duel.event?.powerChanges ?? []) {
      if (change.row !== undefined && change.col !== undefined && change.delta !== undefined) marks.set(posKey(change.row, change.col), { kind: change.kind, delta: change.delta });
    }
    return marks;
  }, [duel.event]);

  const restart = useCallback(() => {
    setClosedAtTurn(null);
    onRestart();
  }, [onRestart]);

  const labels = useLabels();
  /** El botón «atrás» del móvil: hace lo mismo que el botón de salir (con la misma confirmación si hay una partida en curso). */
  useBackHandler(true, () => {
    if (detailForm !== null) {
      setDetailId(null);
      return;
    }
    if (copyPending !== null || evolutionPending !== null) {
      duel.cancelCopy();
      return;
    }
    if (game.status === 'finished') {
      if (onExit !== undefined) onExit();
      else restart();
      return;
    }
    if (onExit !== undefined) {
      if (game.turn === 0 || window.confirm(t('¿Volver al menú? Se perderá la partida actual.'))) onExit();
      return;
    }
    if (game.turn === 0 || window.confirm(labels.resetConfirm)) (onReset ?? restart)();
  });

  return (
    <main className="app-root app-bg flex w-full flex-col items-center gap-1.5 overflow-hidden px-2 py-1.5 text-slate-100 sm:gap-2 sm:px-4">
      <Header game={game} score={duel.score} winner={duel.winner} onExit={onExit} />
      {notices}
      <StatusBar
        game={game}
        score={duel.score}
        winner={duel.winner}
        event={duel.event}
        newCard={duel.newCard}
        humanHasMoves={duel.humanHasMoves}
        hint={duel.hint}
        focusCard={duel.activeCard}
        holding={duel.selectedId !== null}
        typeNote={duel.preview?.typeNote ?? null}
        evolutionNote={duel.preview?.evolution ? t('Evoluciona «{name}» a «{name2}»: poder base {power} → {power2}, sin coste de Pokéballs.', { name: duel.preview.evolution.from.name, name2: duel.preview.evolution.to.name, power: duel.preview.evolution.from.power, power2: duel.preview.evolution.to.power }) : null}
        onPass={duel.passTurn}
        onRestart={game.status === 'finished' ? restart : (onReset ?? restart)}
        onShowSummary={() => setClosedAtTurn(null)}
      />
      {copyPending !== null && (
        <div data-copy-pending role="status" className="flex w-full max-w-[var(--game-w)] flex-wrap items-center justify-center gap-2 rounded-lg border border-violet-400/70 bg-violet-950/80 px-3 py-1.5 text-xs text-violet-100">
          <span className="font-bold">{t('{cardName}: toca la carta de su fila en la que se transforma.', { cardName: copyPending.cardName })}</span>
          <button type="button" data-copy-plain onClick={duel.playPlain} className="rounded bg-violet-400 px-2 py-1 font-extrabold text-violet-950 hover:bg-violet-300">{t('Jugar como {cardName}', { cardName: copyPending.cardName })}</button>
          <button type="button" data-copy-cancel onClick={duel.cancelCopy} className="rounded bg-slate-700 px-2 py-1 font-bold text-slate-100 hover:bg-slate-600">{t('Cancelar')}</button>
        </div>
      )}
      {evolutionPending !== null && (
        <div data-evolution-pending role="dialog" aria-label={t('Elige la forma de la evolución')} className="flex w-full max-w-[var(--game-w)] flex-col items-center gap-1.5 rounded-lg border border-emerald-400/70 bg-emerald-950/80 px-3 py-2 text-xs text-emerald-100">
          <span className="font-bold">{t('{cardName} puede evolucionar de varias formas. Elige una:', { cardName: evolutionPending.cardName })}</span>
          {evolutionPending.restricted && <span data-evolution-restricted className="text-[0.7rem] opacity-80">{t('Solo salen las formas cuyo tipo ya hay en su fila.')}</span>}
          <div className="flex max-h-[38vh] flex-wrap items-stretch justify-center gap-1.5 overflow-y-auto">
            {evolutionPending.forms.map((form) => (
              <button key={form.id} type="button" data-evolve-form={form.id} onClick={() => setDetailId(form.id)} className="flex items-center gap-1.5 rounded-lg border border-emerald-300/60 bg-emerald-900/70 px-2 py-1 text-left hover:border-emerald-100 hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <span className="relative h-9 w-9 shrink-0 rounded bg-black/30">
                  <CardImage key={form.id} card={form} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-sm" />
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-sm font-bold">{form.name}</span>
                  <span className="text-[0.65rem] opacity-80">{typeStyle(form.primaryType).label} · {t('poder {power}', { power: form.power })}</span>
                </span>
              </button>
            ))}
          </div>
          <button type="button" data-evolution-cancel onClick={duel.cancelCopy} className="rounded bg-slate-700 px-2 py-1 font-bold text-slate-100 hover:bg-slate-600">{t('Cancelar')}</button>
        </div>
      )}
      {evolutionPending !== null && detailForm !== null && (
        <EvolutionDetail
          form={detailForm}
          fromName={evolutionPending.cardName}
          onAccept={() => {
            setDetailId(null);
            duel.chooseEvolution(detailForm.id);
          }}
          onBack={() => setDetailId(null)}
        />
      )}
      <TooltipLayer resolve={resolveTip} suspendBoard={duel.selectedId !== null && copyPending === null} tapInspect={tapInspect} />
      <section className="flex min-h-0 w-full flex-1 items-center justify-center">
        <Board
          game={game}
          rows={duel.score.rows}
          validCells={duel.validCells}
          cardActive={duel.activeCard !== null}
          effects={duel.preview?.effects ?? null}
          target={duel.preview ? posKey(duel.preview.target.row, duel.preview.target.col) : null}
          ghost={duel.preview?.evolution?.to ?? duel.preview?.placed ?? duel.activeCard}
          recent={duel.recent}
          typeShifts={duel.preview?.typeShifts ?? null}
          fx={fx}
          fxKey={game.turn}
          onHoverCell={duel.hoverBoardCell}
          onPlay={duel.playAt}
        />
      </section>
      {game.status === 'playing' && <div aria-hidden="true" data-dock-spacer className="shrink-0" style={{ height: 'var(--dock-h)' }} />}
      <Hand
        cards={game.hands.P1}
        selectedId={duel.selectedId}
        playableIds={playableIds}
        freshId={duel.newCard?.id ?? null}
        humanTurn={humanTurn}
        visible={game.status === 'playing'}
        onSelect={duel.selectCard}
        onChoose={duel.chooseCard}
        onHover={duel.hoverCard}
        onHoverCell={duel.hoverBoardCell}
        onDrop={duel.playCardAt}
      />
      {showSummary && duel.winner !== null && <EndSummary score={duel.score} winner={duel.winner} onRestart={restart} onClose={() => setClosedAtTurn(game.turn)} restartLabel={summaryRestartLabel} reward={reward} />}
    </main>
  );
}
