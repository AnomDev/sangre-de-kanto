import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPlacementError, getWinner, pass, playCard, scoreBoard, ERROR_MESSAGES } from '../game/gameEngine.ts';
import { getTacticalPreview, getValidCells, posKey } from '../game/preview.ts';
import type { Card, GameState, Position } from '../game/types.ts';
import type { Duel } from '../hooks/useDuel.ts';
import { useCopyPicker } from '../hooks/useCopyPicker.ts';
import { blockedEvolutionMessage, useRejection } from '../hooks/useRejection.ts';
import { buildCanonicalState, canonicalCol, viewOf } from './matchView.ts';
import type { PrivateCards } from './matchView.ts';
import { changedCells, eventFromLast, playedCell } from './onlineUi.ts';
import { publishTurn, watchPrivateHand, watchPublicState } from './rooms.ts';
import { toEngine } from './seats.ts';
import type { Seat } from './seats.ts';
import { makeLastMove } from './syncCodec.ts';
import { pokedexId } from '../game/pokemonCards.ts';
import type { DecodedPublicState } from './syncCodec.ts';
import { t } from '../i18n/index.ts';

const NO_CELLS: ReadonlySet<string> = new Set<string>();
/** Tiempo que se tolera que el estado público y la mano propia no cuadren antes de darlo por desincronizado. */
const DESYNC_MS = 5000;
const RECENT_MS = 1600;

export type OnlineStatus = 'loading' | 'ready' | 'desync' | 'error';

export interface OnlineDuel extends Omit<Duel, 'restart'> {
  readonly status: OnlineStatus;
  /** Mensaje de error de conexión, de sincronización o de la última jugada que no se pudo enviar. */
  readonly error: string | null;
  /** Es el turno del rival: la mano y el tablero están bloqueados. */
  readonly waitingForRival: boolean;
  /** Se está enviando una jugada a Firebase. */
  readonly sending: boolean;
}

interface Options {
  readonly code: string;
  readonly playerId: string;
  readonly seat: Seat;
}

/**
 * Partida online vista por un jugador. Escucha el estado público y su propia mano en Firebase, reconstruye la partida con el motor
 * (en la vista del jugador: siempre «P1» a la izquierda) y, en su turno, calcula la jugada con el mismo motor y la publica.
 * Tiene la misma interfaz que `useDuel` (salvo `restart`), así que los componentes de la partida sirven para los dos modos.
 */
export function useOnlineDuel({ code, playerId, seat }: Options): OnlineDuel {
  const [pub, setPub] = useState<DecodedPublicState | null>(null);
  const [rawMine, setRawMine] = useState<PrivateCards | null | undefined>(undefined);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [desync, setDesync] = useState(false);
  const [sending, setSending] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverCardId, setHoverCardId] = useState<string | null>(null);
  const [hoverCell, setHoverCell] = useState<Position | null>(null);
  const [recent, setRecent] = useState<ReadonlySet<string>>(NO_CELLS);
  const [freshId, setFreshId] = useState<string | null>(null);
  /** Lo que has jugado en esta partida (para las estadísticas). Se apunta al enviar la jugada y se deshace si no llega a publicarse. */
  const log = useRef<{ played: string[]; evolutions: number }>({ played: [], evolutions: 0 });

  useEffect(() => {
    const failed = (error: Error): void => setConnectionError(t('Se perdió la conexión con la sala: {message}', { message: error.message }));
    const stopPublic = watchPublicState(code, setPub, failed);
    const stopPrivate = watchPrivateHand(code, playerId, setRawMine, failed);
    return () => {
      stopPublic();
      stopPrivate();
    };
  }, [code, playerId]);

  const built = useMemo(() => (pub === null || rawMine === undefined ? null : buildCanonicalState(pub, seat, rawMine ?? { hand: [], deck: [] })), [pub, rawMine, seat]);

  const lastGood = useRef<{ readonly game: GameState; readonly mine: PrivateCards; readonly pub: DecodedPublicState } | null>(null);
  if (built !== null && pub !== null) lastGood.current = { game: viewOf(seat, built.state), mine: built.mine, pub };
  const current = lastGood.current;

  useEffect(() => {
    if (pub === null || rawMine === undefined || built !== null) {
      setDesync(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setDesync(true), DESYNC_MS);
    return () => window.clearTimeout(timer);
  }, [pub, rawMine, built]);

  const previous = useRef<{ readonly turn: number; readonly board: GameState['board']; readonly handIds: readonly string[] } | null>(null);
  const turn = current?.pub.turn ?? -1;
  useEffect(() => {
    if (current === null) return undefined;
    const before = previous.current;
    const handIds = current.game.hands.P1.map((card) => card.id);
    previous.current = { turn: current.pub.turn, board: current.game.board, handIds };
    if (before === null || before.turn === current.pub.turn) return undefined;
    const cells = new Set(changedCells(before.board, current.game.board));
    const played = playedCell(current.pub.last, seat);
    if (played !== null) cells.add(played);
    setRecent(cells);
    const added = handIds.filter((id) => !before.handIds.includes(id));
    setFreshId(added.length === 1 ? added[0] : null);
    setSelectedId(null);
    const timer = window.setTimeout(() => setRecent(NO_CELLS), RECENT_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);

  const game: GameState = current?.game ?? viewOf(seat, EMPTY_GAME);
  const ready = current !== null;
  const humanTurn = ready && !sending && game.status === 'playing' && game.current === 'P1';
  const hand = game.hands.P1;
  const submitRef = useRef<(cardId: string, row: number, col: number, copy?: Position, into?: string) => void>(() => undefined);
  const submitPlay = useCallback((cardId: string, row: number, col: number, copy?: Position, into?: string) => submitRef.current(cardId, row, col, copy, into), []);
  const picker = useCopyPicker(game, submitPlay);
  const { pending: copyPending, evolution: evolutionPending, cancel: cancelCopy } = picker;
  const { message: rejection, show: showRejection } = useRejection(`${game.turn}|${selectedId ?? ''}`);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setSelectedId(null);
        setHoverCardId(null);
        cancelCopy();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancelCopy]);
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
    if (error === 'NOT_ENOUGH_PAWNS') return t('«{name}» necesita {cost} Pokéballs y esa casilla tiene {pawns}.', { name: activeCard.name, cost: activeCard.cost, pawns: game.board[hoverCell.row][hoverCell.col].pawns });
    return ERROR_MESSAGES[error];
  }, [game, activeCard, hoverCell, copyPending, evolutionPending, rejection]);

  const submit = useCallback(
    (action: { readonly type: 'play'; readonly cardId: string; readonly row: number; readonly col: number; readonly copy?: Position; readonly into?: string } | { readonly type: 'pass' }): void => {
      const snapshot = lastGood.current;
      if (snapshot === null || sending || snapshot.game.status !== 'playing' || snapshot.game.current !== 'P1') return;
      const view = snapshot.game;
      const player = toEngine(seat);
      const result = action.type === 'pass' ? pass(view) : playCard(view, action.cardId, action.row, action.col, action.copy, action.into);
      if (!result.ok) return;
      const card = action.type === 'play' ? view.hands.P1.find((item) => item.id === action.cardId) : undefined;
      const last = makeLastMove(player, action.type === 'play' && card !== undefined ? { cardName: card.name, row: action.row, col: canonicalCol(seat, action.col) } : null, result.powerChanges, result.evolution?.to.name);
      const next: PrivateCards = { hand: result.state.hands.P1, deck: result.state.decks.P1 };
      setActionError(null);
      setSending(true);
      setSelectedId(null);
      const number = card === undefined ? null : pokedexId(card);
      const counted = action.type === 'play' && number !== null;
      const evolved = result.evolution === undefined ? 0 : 1;
      if (counted) log.current = { played: [...log.current.played, String(number)], evolutions: log.current.evolutions + evolved };
      publishTurn(code, playerId, viewOf(seat, result.state), last, next)
        .catch((error: unknown) => {
          if (counted) log.current = { played: log.current.played.slice(0, -1), evolutions: Math.max(0, log.current.evolutions - evolved) };
          setActionError(t('No se pudo enviar la jugada: {v1}. Inténtalo de nuevo.', { v1: error instanceof Error ? error.message : t('error desconocido') }));
        })
        .finally(() => setSending(false));
    },
    [code, playerId, seat, sending],
  );

  submitRef.current = (cardId, row, col, copy, into) => submit({ type: 'play', cardId, row, col, ...(copy === undefined ? {} : { copy }), ...(into === undefined ? {} : { into }) });

  const { pick: pickCopy, play: requestPlay } = picker;

  const selectCard = useCallback((cardId: string) => {
    setSelectedId((prev) => (prev === cardId ? null : cardId));
    setHoverCardId(null);
  }, []);
  const chooseCard = useCallback((cardId: string) => {
    setSelectedId(cardId);
    setHoverCardId(null);
  }, []);
  const playAt = useCallback(
    (row: number, col: number) => {
      if (copyPending !== null) {
        pickCopy(row, col);
      } else if (selectedId !== null) {
        const blocked = blockedEvolutionMessage(game, selectedId, row, col);
        if (blocked !== null) {
          showRejection(blocked);
          return;
        }
        requestPlay(selectedId, row, col);
      }
      setHoverCell(null);
      setHoverCardId(null);
    },
    [copyPending, pickCopy, requestPlay, selectedId, game, showRejection],
  );
  const playCardAt = useCallback(
    (cardId: string, row: number, col: number) => {
      const blocked = blockedEvolutionMessage(game, cardId, row, col);
      if (blocked !== null) {
        showRejection(blocked);
        return;
      }
      requestPlay(cardId, row, col);
      setHoverCell(null);
      setHoverCardId(null);
    },
    [requestPlay, game, showRejection],
  );
  const passTurn = useCallback(() => {
    submit({ type: 'pass' });
    setHoverCell(null);
    setHoverCardId(null);
  }, [submit]);

  const newCard: Card | null = freshId === null ? null : (hand.find((item) => item.id === freshId) ?? null);
  const status: OnlineStatus = connectionError !== null ? 'error' : desync ? 'desync' : ready ? 'ready' : 'loading';
  const error = connectionError ?? (desync ? t('La partida se desincronizó: tu mano no coincide con el estado de la sala. Vuelve al menú y crea otra sala.') : actionError);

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
    event: current === null ? null : eventFromLast(current.pub.last, seat),
    recent,
    newCard,
    hoverCell,
    summary: { mine: score.totals.P1, rival: score.totals.AI, played: log.current.played, evolutions: log.current.evolutions },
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
    status,
    error,
    waitingForRival: ready && game.status === 'playing' && game.current === 'AI',
    sending,
  };
}

/** Estado de relleno mientras se espera el primero de la sala: tablero inicial sin cartas. */
const EMPTY_GAME: GameState = {
  board: Array.from({ length: 3 }, () => Array.from({ length: 5 }, (_, col) => ({ owner: col === 0 ? ('P1' as const) : col === 4 ? ('AI' as const) : null, pawns: col === 0 || col === 4 ? 1 : 0, card: null }))),
  hands: { P1: [], AI: [] },
  decks: { P1: [], AI: [] },
  current: 'P1',
  consecutivePasses: 0,
  status: 'playing',
  turn: 0,
};
