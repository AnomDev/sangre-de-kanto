import { describeAbility } from '../game/pokemonCards.ts';
import type { DuelEvent } from '../hooks/useDuel.ts';
import type { Card, GameState, PlayerId, Score } from '../game/types.ts';
import { typeStyle } from './cardArt.tsx';
import { useLabels } from './labels.ts';
import type { Labels } from './labels.ts';

interface StatusBarProps {
  readonly game: GameState;
  readonly score: Score;
  readonly winner: PlayerId | 'draw' | null;
  readonly event: DuelEvent | null;
  readonly newCard: Card | null;
  readonly humanHasMoves: boolean;
  readonly hint: string | null;
  /** Carta de la mano que se está señalando o tiene seleccionada: su detalle se muestra aquí porque en la mano puede no caber. */
  readonly focusCard?: Card | null;
  /** Hay una carta elegida (sostenida abajo): se explica cómo jugarla. */
  readonly holding?: boolean;
  /** Qué pasa con los tipos si se juega la carta en la casilla señalada. */
  readonly typeNote?: string | null;
  /** Qué evolución provocaría la carta elegida en la casilla señalada, si es una evolución. */
  readonly evolutionNote?: string | null;
  readonly onPass: () => void;
  readonly onRestart: () => void;
  readonly onShowSummary?: () => void;
}

function describeEvent(event: DuelEvent | null, labels: Labels): string | null {
  if (event === null) return null;
  if (event.kind === 'pass') return labels.passed[event.player];
  const where = `en fila ${(event.row ?? 0) + 1}, columna ${(event.col ?? 0) + 1}`;
  const base =
    event.evolvedInto === undefined
      ? `${labels.played[event.player]} «${event.cardName}» ${where}.`
      : `${labels.played[event.player]} «${event.cardName}» ${where}: ¡evoluciona a «${event.evolvedInto}»!`;
  const changes = event.powerChanges ?? [];
  if (changes.length === 0) return base;
  const destroyed = changes.filter((change) => change.kind === 'destroy').map((change) => change.card.name);
  const buffed = changes.filter((change) => change.kind === 'buff').length;
  const debuffed = changes.filter((change) => change.kind === 'debuff').length;
  const parts: string[] = [];
  if (destroyed.length > 0) parts.push(`destruye ${destroyed.map((name) => `«${name}»`).join(', ')}`);
  if (buffed > 0) parts.push(`mejora ${buffed} ${buffed === 1 ? 'carta' : 'cartas'}`);
  if (debuffed > 0) parts.push(`debilita ${debuffed} ${debuffed === 1 ? 'carta' : 'cartas'}`);
  return `${base} Su habilidad ${parts.join(' y ')}.`;
}

function describeCard(card: Card): string {
  const typeLabel = typeStyle(card.primaryType).label;
  const effect = card.ability !== undefined ? describeAbility(card.ability) : (card.description ?? 'Sin habilidad.');
  return `${card.name}${typeLabel ? ' · ' + typeLabel : ''} · coste ${card.cost} · poder ${card.power} — ${effect}`;
}

/**
 * Barra de estado de altura fija (para que el tablero no salte): un titular y una sola línea de mensaje (dos en pantallas altas).
 * El mensaje, por prioridad: motivo de una jugada inválida, ayuda con una carta elegida, detalle de la carta señalada,
 * lo último que pasó (jugada del rival y carta robada) y, por último, una instrucción general.
 */
export function StatusBar({ game, score, winner, event, newCard, humanHasMoves, hint, focusCard = null, holding = false, typeNote = null, evolutionNote = null, onPass, onRestart, onShowSummary }: StatusBarProps) {
  const finished = game.status === 'finished';
  const labels = useLabels();
  const humanTurn = !finished && game.current === 'P1';
  const rivalPassed = humanTurn && game.consecutivePasses === 1 && event?.kind === 'pass' && event.player === 'AI';

  let tone = 'border-slate-700 bg-slate-900';
  let title: string;
  let detail: string | null = null;
  if (finished) {
    tone = winner === 'P1' ? 'border-blue-400 bg-blue-950' : winner === 'AI' ? 'border-red-400 bg-red-950' : 'border-slate-400 bg-slate-800';
    title = winner === 'draw' || winner === null ? 'Fin de partida — Empate' : `Fin de partida — ${labels.wins[winner]}`;
    detail = `Marcador final: ${labels.name.P1.toLowerCase()} ${score.totals.P1} · ${labels.name.AI} ${score.totals.AI}`;
  } else if (humanTurn) {
    tone = 'border-blue-500 bg-blue-950/70';
    title = rivalPassed ? 'El rival ha pasado' : 'Tu turno';
    if (rivalPassed) detail = 'Si pasas tú también, la partida termina.';
    else if (!humanHasMoves) detail = 'No tienes jugadas posibles: debes pasar el turno.';
    else detail = 'Elige una carta de tu mano y arrástrala a una casilla tuya. Si ya tienes ese Pokémon en el tablero, arrástrala encima para evolucionarlo.';
  } else {
    tone = 'border-red-500 bg-red-950/60';
    title = event?.kind === 'pass' && event.player === 'P1' ? `Has pasado — ${labels.rivalTurn}` : labels.rivalTurn;
  }

  const lastEvent = describeEvent(event, labels);
  const recap = lastEvent !== null && !finished ? `${lastEvent}${humanTurn && newCard !== null ? ` Robas «${newCard.name}».` : ''}` : null;
  const holdingMessage = humanTurn && holding && focusCard !== null ? `Arrastra «${focusCard.name}» a una casilla marcada (o púlsala allí). Pulsa la carta para elegir otra.` : null;
  const cardMessage = humanTurn && focusCard !== null ? describeCard(focusCard) : null;
  const showHint = !finished && hint !== null;
  const mustPass = humanTurn && !humanHasMoves;
  const showType = humanTurn && !showHint && typeNote !== null;
  const showEvolution = humanTurn && !showHint && evolutionNote !== null;
  const message = finished ? detail : showHint ? hint : showEvolution ? evolutionNote : showType ? typeNote : holdingMessage ?? cardMessage ?? (mustPass || rivalPassed ? detail : (recap ?? detail));
  const messageTone = showHint ? 'font-semibold text-amber-300' : showEvolution ? 'font-semibold text-fuchsia-200' : showType ? 'font-semibold text-lime-200' : holdingMessage !== null || cardMessage !== null ? 'text-sky-200' : 'text-slate-300';

  return (
    <section aria-live="polite" aria-label="Estado de la partida" className={`${humanTurn ? 'turn-glow ' : ''}flex h-12 w-full max-w-[860px] shrink-0 items-center justify-between gap-2 overflow-hidden rounded-xl border-2 px-3 py-1 [@media(min-height:760px)]:h-[3.6rem] ${tone}`}>
      <div className="min-w-0 flex-1">
        <p data-status className="truncate text-sm font-bold leading-tight sm:text-base">{title}</p>
        {message !== null && <p data-status-message className={`line-clamp-1 text-xs leading-snug [@media(min-height:760px)]:line-clamp-2 ${messageTone}`}>{message}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {finished ? (
          <>
            {onShowSummary !== undefined && (
              <button type="button" data-show-summary onClick={onShowSummary} className="rounded-lg border border-slate-500 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                Ver resumen
              </button>
            )}
            <button type="button" data-restart onClick={onRestart} className="rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-bold text-emerald-950 hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
              {labels.finishedAction}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              data-pass
              disabled={!humanTurn}
              onClick={onPass}
              className={`rounded-lg px-3 py-1.5 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40 ${rivalPassed || !humanHasMoves ? 'bg-amber-300 text-amber-950 hover:bg-amber-200' : 'bg-slate-200 text-slate-900 hover:bg-white'}`}
            >
              Pasar turno
            </button>
            <button
              type="button"
              data-reset
              onClick={() => {
                if (game.turn === 0 || window.confirm(labels.resetConfirm)) onRestart();
              }}
              className="rounded-lg border border-slate-600 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {labels.resetAction}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
