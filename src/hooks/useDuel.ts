import { useCallback, useEffect, useMemo, useState } from 'react';
import { chooseMoveWithMistakes } from '../game/ai.ts';
import { getPlacementError, getWinner, pass, playCard, scoreBoard, ERROR_MESSAGES } from '../game/gameEngine.ts';
import { getTacticalPreview, getValidCells, posKey } from '../game/preview.ts';
import { pokedexId } from '../game/pokemonCards.ts';
import type { MatchSummary } from '../game/stats.ts';
import type { TacticalPreview } from '../game/preview.ts';
import type { Card, GameState, Move, PlayerId, Position, PowerChangeKind, Score } from '../game/types.ts';
import { useCopyPicker } from './useCopyPicker.ts';
import { blockedEvolutionMessage, useRejection } from './useRejection.ts';
import type { CopyPending, EvolutionPending } from './useCopyPicker.ts';
import { t } from '../i18n/index.ts';

const AI_DELAY_MS = 800;
const NO_CELLS: ReadonlySet<string> = new Set<string>();

/** Efecto de la habilidad de una carta jugada, tal y como lo necesita la barra de estado (el motor y la partida online lo rellenan). */
export interface EventPowerChange {
  readonly kind: PowerChangeKind;
  readonly card: { readonly name: string };
  /** Casilla afectada y variación de poder, para enseñar el número flotante sobre ella. */
  readonly row?: number;
  readonly col?: number;
  readonly delta?: number;
}

export interface DuelEvent {
  readonly player: PlayerId;
  readonly kind: 'play' | 'pass';
  readonly cardName?: string;
  readonly row?: number;
  readonly col?: number;
  /** Efectos de la habilidad de la carta jugada sobre otras cartas. */
  readonly powerChanges?: readonly EventPowerChange[];
  /** Nombre de la forma a la que evolucionó la carta del tablero, si la jugada fue una evolución. */
  readonly evolvedInto?: string;
}

type Action = { readonly type: 'play'; readonly cardId: string; readonly row: number; readonly col: number; readonly copy?: Position; readonly into?: string } | { readonly type: 'pass' };

interface UiState {
  readonly game: GameState;
  readonly selectedId: string | null;
  readonly event: DuelEvent | null;
  /** Casillas tocadas por la última jugada, para resaltarlas un momento. */
  readonly recent: ReadonlySet<string>;
  /** Carta que el jugador acaba de robar, para marcarla en su mano. */
  readonly newCardId: string | null;
  /** Números de Pokédex de las cartas que ha jugado el jugador en esta partida, y sus evoluciones (para las estadísticas). */
  readonly played: readonly string[];
  readonly evolutions: number;
}

function freshUi(makeGame: () => GameState): UiState {
  return { game: makeGame(), selectedId: null, event: null, recent: NO_CELLS, newCardId: null, played: [], evolutions: 0 };
}

function applyAction(ui: UiState, action: Action): UiState {
  const { game } = ui;
  const player = game.current;
  if (action.type === 'pass') {
    const result = pass(game);
    if (!result.ok) return ui;
    const newCardId = result.state.current === 'P1' && result.drawn !== null ? result.drawn.id : null;
    return { ...ui, game: result.state, selectedId: null, event: { player, kind: 'pass' }, recent: NO_CELLS, newCardId };
  }
  const card = game.hands[player].find((item) => item.id === action.cardId);
  const result = playCard(game, action.cardId, action.row, action.col, action.copy, action.into);
  if (!result.ok || card === undefined) return ui;
  const recent = new Set<string>([posKey(action.row, action.col), ...result.changes.map((change) => posKey(change.row, change.col)), ...result.powerChanges.map((change) => posKey(change.row, change.col))]);
  const newCardId = result.state.current === 'P1' && result.drawn !== null ? result.drawn.id : null;
  const number = pokedexId(card);
  const mine = player === 'P1';
  return {
    game: result.state,
    selectedId: null,
    played: mine && number !== null ? [...ui.played, String(number)] : ui.played,
    evolutions: ui.evolutions + (mine && result.evolution !== undefined ? 1 : 0),
    event: { player, kind: 'play', cardName: card.name, row: action.row, col: action.col, powerChanges: result.powerChanges, ...(result.evolution === undefined ? {} : { evolvedInto: result.evolution.to.name }) },
    recent,
    newCardId,
  };
}

export interface Duel {
  readonly game: GameState;
  readonly score: Score;
  readonly winner: PlayerId | 'draw' | null;
  readonly humanTurn: boolean;
  readonly humanHasMoves: boolean;
  readonly activeCard: Card | null;
  readonly selectedId: string | null;
  readonly validCells: ReadonlySet<string>;
  readonly preview: TacticalPreview | null;
  readonly hint: string | null;
  readonly event: DuelEvent | null;
  readonly recent: ReadonlySet<string>;
  readonly newCard: Card | null;
  readonly hoverCell: Position | null;
  /** Lo que se cuenta de esta partida para las estadísticas (marcador, cartas que has jugado y evoluciones). */
  readonly summary: MatchSummary;
  /** Jugada de Ditto a medias: falta elegir la carta del tablero en la que se transforma. */
  readonly copyPending: CopyPending | null;
  /** Evolución a medias: el Pokémon tiene varias formas posibles y falta elegir a cuál evoluciona. */
  readonly evolutionPending: EvolutionPending | null;
  /** Elige la forma a la que evoluciona la carta pendiente (número de Pokédex como texto) y juega. */
  chooseEvolution(formId: string): void;
  /** Juega Ditto sin transformarlo. */
  playPlain(): void;
  /** Descarta la jugada a medias (de Ditto o de evolución). */
  cancelCopy(): void;
  /** Pulsar una carta: la elige (las demás se ocultan) o, si ya estaba elegida, la suelta y reabre la mano. */
  selectCard(cardId: string): void;
  /** Elige una carta sin alternar (al empezar a arrastrarla). */
  chooseCard(cardId: string): void;
  hoverCard(cardId: string | null): void;
  hoverBoardCell(position: Position | null): void;
  playAt(row: number, col: number): void;
  /** Juega una carta concreta en una casilla (al soltar un arrastre). El motor rechaza las jugadas ilegales y todo sigue igual. */
  playCardAt(cardId: string, row: number, col: number): void;
  passTurn(): void;
  restart(): void;
}

/**
 * Estado de la partida contra la IA. `makeGame` crea cada partida nueva (se vuelve a llamar al reiniciar). `aiMistakeRate`: probabilidad de que la IA juegue al azar.
 * `chooseAi` sustituye a la IA por una función que decide la jugada (null = pasar): lo usa el tutorial para que el rival siga un guion. Debe ser estable entre renders.
 * `aiDelayMs` es lo que tarda el rival en mover (el tutorial lo alarga para que el jugador pueda seguir lo que pasa).
 */
export function useDuel(makeGame: () => GameState, aiMistakeRate = 0, chooseAi?: (game: GameState) => Move | null, aiDelayMs: number = AI_DELAY_MS): Duel {
  const [ui, setUi] = useState<UiState>(() => freshUi(makeGame));
  const [hoverCardId, setHoverCardId] = useState<string | null>(null);
  const [hoverCell, setHoverCell] = useState<Position | null>(null);
  const { game, selectedId } = ui;
  const submitPlay = useCallback((cardId: string, row: number, col: number, copy?: Position, into?: string) => {
    setUi((prev) => (prev.game.status !== 'playing' || prev.game.current !== 'P1' ? prev : applyAction(prev, { type: 'play', cardId, row, col, ...(copy === undefined ? {} : { copy }), ...(into === undefined ? {} : { into }) })));
    setHoverCell(null);
    setHoverCardId(null);
  }, []);
  const picker = useCopyPicker(game, submitPlay);
  const { pending: copyPending, evolution: evolutionPending, cancel: cancelCopy } = picker;
  const { message: rejection, show: showRejection } = useRejection(`${game.turn}|${selectedId ?? ''}`);

  useEffect(() => {
    if (game.status !== 'playing' || game.current !== 'AI') return undefined;
    const timer = window.setTimeout(() => {
      setUi((prev) => {
        if (prev.game !== game) return prev;
        const move = chooseAi === undefined ? chooseMoveWithMistakes(prev.game, aiMistakeRate) : chooseAi(prev.game);
        return applyAction(prev, move === null ? { type: 'pass' } : { type: 'play', ...move });
      });
    }, aiDelayMs);
    return () => window.clearTimeout(timer);
  }, [game, aiMistakeRate, chooseAi, aiDelayMs]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setUi((prev) => (prev.selectedId === null ? prev : { ...prev, selectedId: null }));
        setHoverCardId(null);
        cancelCopy();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancelCopy]);

  const humanTurn = game.status === 'playing' && game.current === 'P1';
  const hand = game.hands.P1;
  const activeId = humanTurn ? (copyPending?.cardId ?? evolutionPending?.cardId ?? hoverCardId ?? selectedId) : null;
  const activeCard = activeId === null ? null : (hand.find((item) => item.id === activeId) ?? null);

  const validCells = useMemo(() => (copyPending !== null ? picker.targets : activeCard === null ? NO_CELLS : getValidCells(game, activeCard.id)), [game, activeCard, copyPending, picker.targets]);
  const humanHasMoves = useMemo(() => humanTurn && hand.some((card) => getValidCells(game, card.id).size > 0), [game, hand, humanTurn]);

  const preview = useMemo(() => {
    if (copyPending !== null) {
      const onTarget = hoverCell !== null && validCells.has(posKey(hoverCell.row, hoverCell.col));
      const chosen = getTacticalPreview(game, copyPending.cardId, copyPending.row, copyPending.col, onTarget ? hoverCell : undefined);
      return chosen === null || onTarget ? chosen : { ...chosen, effects: new Map(), typeShifts: new Map(), typeNote: null };
    }
    if (activeCard === null || hoverCell === null || !validCells.has(posKey(hoverCell.row, hoverCell.col))) return null;
    return getTacticalPreview(game, activeCard.id, hoverCell.row, hoverCell.col);
  }, [game, activeCard, hoverCell, validCells, copyPending]);

  const hint = useMemo(() => {
    if (copyPending !== null) return t('Elige la carta de su fila en la que se transforma {cardName}.', { cardName: copyPending.cardName });
    if (evolutionPending !== null) return t('Elige la forma a la que evoluciona {cardName}.', { cardName: evolutionPending.cardName });
    if (rejection !== null) return rejection;
    if (activeCard === null || hoverCell === null) return null;
    const error = getPlacementError(game, activeCard.id, hoverCell.row, hoverCell.col);
    if (error === null) return null;
    if (error === 'NOT_ENOUGH_PAWNS') {
      return t('«{name}» necesita {cost} Pokéballs y esa casilla tiene {pawns}.', { name: activeCard.name, cost: activeCard.cost, pawns: game.board[hoverCell.row][hoverCell.col].pawns });
    }
    return ERROR_MESSAGES[error];
  }, [game, activeCard, hoverCell, copyPending, evolutionPending, rejection]);

  const selectCard = useCallback((cardId: string) => {
    setUi((prev) => (prev.game.status !== 'playing' || prev.game.current !== 'P1' ? prev : { ...prev, selectedId: prev.selectedId === cardId ? null : cardId }));
    setHoverCardId(null);
  }, []);

  const chooseCard = useCallback((cardId: string) => {
    setUi((prev) => (prev.game.status !== 'playing' || prev.game.current !== 'P1' || prev.selectedId === cardId ? prev : { ...prev, selectedId: cardId }));
    setHoverCardId(null);
  }, []);

  const { pick: pickCopy, play: requestPlay } = picker;
  const playAt = useCallback((row: number, col: number) => {
    if (copyPending !== null) {
      pickCopy(row, col);
      return;
    }
    if (selectedId === null || game.current !== 'P1' || game.status !== 'playing') return;
    const blocked = blockedEvolutionMessage(game, selectedId, row, col);
    if (blocked !== null) {
      showRejection(blocked);
      return;
    }
    requestPlay(selectedId, row, col);
    setHoverCell(null);
    setHoverCardId(null);
  }, [copyPending, pickCopy, requestPlay, selectedId, game, showRejection]);

  const playCardAt = useCallback((cardId: string, row: number, col: number) => {
    if (game.status !== 'playing' || game.current !== 'P1') return;
    const blocked = blockedEvolutionMessage(game, cardId, row, col);
    if (blocked !== null) {
      showRejection(blocked);
      return;
    }
    requestPlay(cardId, row, col);
  }, [requestPlay, game, showRejection]);

  const passTurn = useCallback(() => {
    setUi((prev) => (prev.game.status !== 'playing' || prev.game.current !== 'P1' ? prev : applyAction(prev, { type: 'pass' })));
    setHoverCell(null);
    setHoverCardId(null);
  }, []);

  const restart = useCallback(() => {
    cancelCopy();
    setUi(freshUi(makeGame));
    setHoverCell(null);
    setHoverCardId(null);
  }, [makeGame, cancelCopy]);

  const newCard = ui.newCardId === null ? null : (hand.find((item) => item.id === ui.newCardId) ?? null);

  const score = scoreBoard(game.board);
  return {
    game,
    score,
    winner: getWinner(game),
    humanTurn,
    humanHasMoves,
    activeCard,
    selectedId,
    validCells,
    preview,
    hint,
    event: ui.event,
    recent: ui.recent,
    newCard,
    hoverCell,
    summary: { mine: score.totals.P1, rival: score.totals.AI, played: ui.played, evolutions: ui.evolutions, turns: ui.game.turn },
    copyPending,
    evolutionPending,
    chooseEvolution: picker.chooseForm,
    playPlain: picker.playPlain,
    cancelCopy,
    selectCard,
    chooseCard,
    hoverCard: setHoverCardId,
    hoverBoardCell: setHoverCell,
    playAt,
    playCardAt,
    passTurn,
    restart,
  };
}
