import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { BetPanel } from '../components/BetPanel.tsx';
import { DuelScreen } from '../components/DuelScreen.tsx';
import { LabelsContext, ONLINE_LABELS } from '../components/labels.ts';
import type { Labels } from '../components/labels.ts';
import { pickCount } from '../game/bets.ts';
import type { Bet, Owe, Owned, Picks } from '../game/bets.ts';
import type { ClaimRequest, Reward } from '../game/collection.ts';
import type { DeckSelection } from '../game/deckbuilder.ts';
import type { Card } from '../game/types.ts';
import { useBetSettlement } from '../hooks/useBetSettlement.ts';
import type { CollectionApi } from '../hooks/useCollection.ts';
import type { FriendAction, FriendView } from '../hooks/useFriends.ts';
import { useDropReward } from '../hooks/useDropReward.ts';
import { CLAIM_AFTER_SECONDS, betOutcome, debtAction } from './betFlow.ts';
import { getPlayerId, isOnlineAvailable, prepareConnection } from './firebaseService.ts';
import { Lobby } from './Lobby.tsx';
import type { OnlineSession } from './Lobby.tsx';
import { EmoteBar } from './EmoteBar.tsx';
import { useEmotes } from './useEmotes.ts';
import { announcePresence, declareForfeit, markLeft, readBetInfo, watchPresence, watchRoom } from './rooms.ts';
import type { RoomView } from './roomModel.ts';
import { isValidRoomCode } from './roomCode.ts';
import { otherSeat, playerAt, seatOf } from './seats.ts';
import { useOnlineDuel } from './useOnlineDuel.ts';
import { t } from '../i18n/index.ts';

const SESSION_KEY = 'sangre_de_kanto_sala_v1';

function readStoredSession(): OnlineSession | null {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return null;
    const { code, seat } = raw as { code?: unknown; seat?: unknown };
    return typeof code === 'string' && isValidRoomCode(code) && (seat === 'P1' || seat === 'P2') ? { code, seat } : null;
  } catch {
    return null;
  }
}

const storeSession = (session: OnlineSession | null): void => {
  try {
    if (session === null) sessionStorage.removeItem(SESSION_KEY);
    else sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // sin almacenamiento de sesión no se podrá reanudar tras recargar, pero la partida sigue
  }
};

/** Lo que el multijugador necesita de la colección: las apuestas se anotan, se pagan y se cobran allí. */
export type BetCollection = Pick<CollectionApi, 'registerOwe' | 'clearOwe' | 'settleLoss' | 'settleWin' | 'expiredDebts'>;

interface OnlineGameProps {
  /** Las cartas que tiene el jugador: de ellas sale su mazo. */
  readonly collection: readonly Card[];
  /** La Pokédex completa y lo que tiene el jugador de cada carta (para las apuestas). */
  readonly catalog: readonly Card[];
  readonly owned: Owned;
  /** Apuestas en las que has jugado y de las que puedes deber cartas. */
  readonly debts: readonly Owe[];
  readonly bets: BetCollection;
  readonly myDeck: DeckSelection | null;
  /** Guarda en la nube lo pendiente de la colección (true si la cuenta está al día). */
  readonly ensureSynced: () => Promise<boolean>;
  /** Reclama el premio de una partida terminada. */
  readonly claim: (request: ClaimRequest) => Reward | null;
  readonly policyBlocked: boolean;
  readonly onOpenDeckBuilder: () => void;
  /** Volver al menú principal. */
  readonly onExit: () => void;
  /** Nombre de entrenador de la cuenta (null si aún no lo ha elegido). */
  readonly accountName?: string | null;
  /** Amigos para invitar a la sala mientras se espera rival, y la sala a la que entrar al abrir el lobby (al aceptar una invitación). */
  readonly friends?: readonly FriendView[];
  readonly onInviteFriend?: (uid: string, code: string, bet: Bet) => Promise<FriendAction>;
  readonly onCancelInvites?: () => void;
  readonly autoJoinCode?: string | null;
  readonly onAutoJoinHandled?: () => void;
}

const cardNames = (picks: Picks, catalog: readonly Card[]): string =>
  Object.entries(picks)
    .map(([id, count]) => `${catalog.find((card) => card.id === id)?.name ?? `#${id}`}${count > 1 ? ` ×${count}` : ''}`)
    .join(', ');

/** Modo multijugador: el lobby (salas abiertas, crear o unirse) y, una vez emparejados, la partida. Tras recargar la página reanuda la sala en curso. */
export function OnlineGame({ collection, catalog, owned, debts, bets, myDeck, ensureSynced, claim, policyBlocked, onOpenDeckBuilder, onExit, accountName = null, friends, onInviteFriend, onCancelInvites, autoJoinCode = null, onAutoJoinHandled }: OnlineGameProps) {
  const [session, setSession] = useState<OnlineSession | null>(null);
  const [resuming, setResuming] = useState(() => readStoredSession() !== null);
  const [banner, setBanner] = useState<ReactNode>(null);

  useEffect(() => {
    const stored = readStoredSession();
    if (stored === null) return undefined;
    const playerId = getPlayerId();
    let settled = false;
    let stop: () => void = () => undefined;
    const settle = (resume: boolean): void => {
      if (settled) return;
      settled = true;
      if (resume) setSession(stored);
      else storeSession(null);
      setResuming(false);
      queueMicrotask(() => stop());
    };
    let cancelled = false;
    void prepareConnection().then(() => {
      if (cancelled) return;
      try {
        stop = watchRoom(
          stored.code,
          (room) => {
            if (room === null || seatOf(playerId, room) !== stored.seat) settle(false);
            else if (room.status === 'playing') settle(true);
            else if (room.status === 'finished') {
              // una partida con apuesta terminada y sin cobrar se reanuda para que el ganador pueda elegir las cartas
              readBetInfo(stored.code).then((info) => settle(info !== null && info.bet > 0 && info.settlement === null)).catch(() => settle(false));
            } else settle(false);
          },
          () => settle(false),
        );
      } catch {
        settle(false);
      }
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  const lobbyOpen = session === null && !resuming;
  useEffect(() => {
    if (!lobbyOpen) return undefined;
    const expired = bets.expiredDebts(Date.now());
    if (expired.length > 0) bets.clearOwe(expired);
    const codes = debts.map((debt) => debt.code).filter((code) => !expired.includes(code));
    if (codes.length === 0 || !isOnlineAvailable()) return undefined;
    const playerId = getPlayerId();
    let cancelled = false;
    void (async () => {
      await prepareConnection();
      const paid: Picks[] = [];
      const forgotten: string[] = [];
      for (const code of codes) {
        try {
          const action = debtAction(await readBetInfo(code), playerId);
          if (action.kind === 'clear') forgotten.push(code);
          else if (action.kind === 'pay') {
            const given = bets.settleLoss(code, action.picks);
            if (pickCount(given) > 0) paid.push(given);
          }
        } catch {
          // sin conexión: la deuda se queda anotada y se vuelve a mirar la próxima vez
        }
      }
      if (forgotten.length > 0) bets.clearOwe(forgotten);
      if (!cancelled && paid.length > 0) {
        setBanner(
          <p data-debt-banner role="status" className="rounded-lg border border-amber-400/60 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
            {t('Mientras no estabas se saldó una apuesta que perdiste. Entregaste:')}{' '}{paid.map((picks) => cardNames(picks, catalog)).join('; ')}.
          </p>,
        );
      }
    })();
    return () => {
      cancelled = true;
    };
    // las deudas se miran una vez al abrir el lobby; cobrar una cambia `debts` y no debe repetir el recorrido
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lobbyOpen]);

  const enter = useCallback((next: OnlineSession) => {
    storeSession(next);
    setSession(next);
  }, []);

  const leave = useCallback(() => {
    storeSession(null);
    setSession(null);
  }, []);

  if (resuming) {
    return (
      <main className="app-root app-bg flex w-full items-center justify-center text-slate-300">
        <p role="status" className="animate-pulse text-sm">{t('Reanudando la partida…')}</p>
      </main>
    );
  }
  if (session === null) {
    return <Lobby collection={collection} catalog={catalog} owned={owned} myDeck={myDeck} onOpenDeckBuilder={onOpenDeckBuilder} onBack={onExit} onEnter={enter} banner={banner} ensureSynced={ensureSynced} accountName={accountName} {...(friends === undefined ? {} : { friends })} {...(onInviteFriend === undefined ? {} : { onInviteFriend })} {...(onCancelInvites === undefined ? {} : { onCancelInvites })} autoJoinCode={autoJoinCode} {...(onAutoJoinHandled === undefined ? {} : { onAutoJoinHandled })} />;
  }
  return <OnlineMatch session={session} catalog={catalog} bets={bets} claim={claim} policyBlocked={policyBlocked} onLeave={leave} />;
}

interface OnlineMatchProps {
  readonly session: OnlineSession;
  readonly catalog: readonly Card[];
  readonly bets: BetCollection;
  readonly claim: (request: ClaimRequest) => Reward | null;
  readonly policyBlocked: boolean;
  readonly onLeave: () => void;
}

function Notice({ tone, children, action }: { readonly tone: 'warn' | 'error' | 'info'; readonly children: string; readonly action?: { readonly label: string; readonly run: () => void } }) {
  const style = tone === 'error' ? 'border-red-400/60 bg-red-950/50 text-red-200' : tone === 'warn' ? 'border-amber-400/60 bg-amber-950/40 text-amber-200' : 'border-sky-400/50 bg-sky-950/40 text-sky-200';
  return (
    <p role={tone === 'info' ? 'status' : 'alert'} data-online-notice className={`flex w-full max-w-[var(--game-w)] shrink-0 items-center gap-2 rounded-lg border px-3 py-1 text-xs ${style}`}>
      <span className="min-w-0 flex-1">{children}</span>
      {action !== undefined && (
        <button type="button" onClick={action.run} className="shrink-0 rounded-md border border-current px-2 py-0.5 font-semibold hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          {action.label}
        </button>
      )}
    </p>
  );
}

/** Una partida online en curso: la misma pantalla que contra la IA, alimentada por Firebase, con aviso si el rival se desconecta y apuesta si la sala la tiene. */
function OnlineMatch({ session, catalog, bets, claim, policyBlocked, onLeave }: OnlineMatchProps) {
  const playerId = useMemo(() => getPlayerId(), []);
  const { code, seat } = session;
  const duel = useOnlineDuel({ code, playerId, seat });
  const reward = useDropReward(duel.winner, `online:${code}`, 'online', claim, duel.summary);
  const [room, setRoom] = useState<RoomView | null | undefined>(undefined);
  const [rivalGone, setRivalGone] = useState(false);
  const [canClaim, setCanClaim] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [presenceError, setPresenceError] = useState<string | null>(null);
  const rivalId = room === undefined || room === null ? null : playerAt(otherSeat(seat), room);
  const emotes = useEmotes(code, playerId, rivalId);
  const { settlement, info } = useBetSettlement({ code, playerId, rivalId, gameWinner: duel.winner, catalog, collection: bets });
  const { bet, phase } = settlement;

  useEffect(() => {
    let cancelled = false;
    let stopPresence: (() => void) | null = null;
    announcePresence(code, playerId)
      .then((stop) => {
        if (cancelled) stop();
        else stopPresence = stop;
      })
      .catch(() => {
        if (!cancelled) setPresenceError(t('No se pudo registrar tu presencia: si te desconectas, tu rival no recibirá el aviso.'));
      });
    const stopRoom = watchRoom(code, setRoom);
    return () => {
      cancelled = true;
      stopPresence?.();
      stopRoom();
    };
  }, [code, playerId]);

  useEffect(() => {
    if (rivalId === null) return undefined;
    return watchPresence(code, rivalId, setRivalGone);
  }, [code, rivalId]);

  useEffect(() => {
    if (!rivalGone) {
      setCanClaim(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setCanClaim(true), CLAIM_AFTER_SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [rivalGone]);

  const leave = useCallback(() => {
    void markLeft(code, playerId);
    onLeave();
  }, [code, playerId, onLeave]);

  /** Abandonar a propósito una partida con apuesta que sigue en juego cuenta como perderla. Salir por un error o con la partida terminada no. */
  const abandon = useCallback(() => {
    if (bet > 0 && phase === 'undecided') void declareForfeit(code, playerId).catch(() => undefined);
    leave();
  }, [code, playerId, bet, phase, leave]);

  const claimVictory = useCallback(() => {
    if (rivalId !== null) void declareForfeit(code, rivalId).catch(() => undefined);
  }, [code, rivalId]);

  const finished = duel.game.status === 'finished';
  const rivalName = room === undefined || room === null ? '' : seat === 'P1' ? room.guestName : room.hostName;
  const rival = rivalName === '' ? t('Tu rival') : rivalName;
  const outcome = betOutcome({ bet, playerId, rivalId, gameWinner: duel.winner, info });
  const forfeit = info !== null && info.forfeit !== null ? (info.forfeit === playerId ? 'me' : info.forfeit === rivalId ? 'rival' : null) : null;
  const panelOpen = phase !== 'none' && phase !== 'undecided' && dismissed !== phase;
  const gameOver = finished || forfeit !== null;

  const labels: Labels = bet > 0 ? { ...ONLINE_LABELS, resetConfirm: t('¿Abandonar la partida? Perderás la apuesta ({v1}): el rival elegirá cuáles de tu colección.', { v1: bet === 1 ? t('1 carta') : t('{bet} cartas', { bet: bet }) }) } : ONLINE_LABELS;

  const notices = (
    <>
      {policyBlocked && (
        <p data-policy-blocked className="w-full max-w-[var(--game-w)] shrink-0 rounded-lg border border-amber-400/60 bg-amber-950/40 px-3 py-1 text-xs text-amber-200">
          {t('El navegador está bloqueando las imágenes porque el servidor de Sancho es una versión anterior. Apágalo y vuelve a abrirlo (Iniciar-Sancho) para verlas.')}
        </p>
      )}
      <EmoteBar channel={emotes} rivalName={rival} />
      {duel.status === 'loading' && <Notice tone="info">{t('Preparando la partida…')}</Notice>}
      {duel.error !== null && <Notice tone="error" action={{ label: t('Volver al menú'), run: leave }}>{duel.error}</Notice>}
      {!gameOver && rivalGone && canClaim && bet > 0 && <Notice tone="warn" action={{ label: t('Reclamar victoria'), run: claimVictory }}>{t('{rival} lleva un rato desconectado. Puedes reclamar la victoria y quedarte con su apuesta.', { rival: rival })}</Notice>}
      {!gameOver && rivalGone && !(canClaim && bet > 0) && <Notice tone="warn" action={{ label: t('Volver al menú'), run: leave }}>{t('{rival} se ha desconectado. Si vuelve, la partida continuará; si no, puedes salir.', { rival: rival })}</Notice>}
      {!gameOver && room === null && <Notice tone="error" action={{ label: t('Volver al menú'), run: leave }}>{t('La sala ya no existe.')}</Notice>}
      {presenceError !== null && <Notice tone="warn">{presenceError}</Notice>}
      {phase === 'choose' && dismissed === 'choose' && <Notice tone="info" action={{ label: t('Elegir cartas'), run: () => setDismissed(null) }}>{t('Has ganado la apuesta: elige {v1} que te llevas.', { v1: settlement.required === 1 ? t('la carta') : t('las cartas') })}</Notice>}
      {!gameOver && duel.waitingForRival && !rivalGone && duel.error === null && <Notice tone="info">{t('Esperando jugada de {v1}...', { v1: rival === 'Tu rival' ? t('tu rival') : rival })}</Notice>}
    </>
  );

  return (
    <LabelsContext.Provider value={labels}>
      <DuelScreen duel={duel} notices={notices} onRestart={abandon} summaryRestartLabel={t('Volver al lobby')} reward={reward} />
      {panelOpen && (
        <BetPanel
          phase={phase}
          bet={bet}
          rivalName={rivalName === '' ? t('tu rival') : rivalName}
          catalog={catalog}
          pool={settlement.pool}
          required={settlement.required}
          picks={settlement.picks}
          given={settlement.given}
          working={settlement.working}
          error={settlement.error}
          forfeit={forfeit}
          iWon={outcome === 'won'}
          onSubmit={settlement.submit}
          onClose={() => setDismissed(phase)}
          onLeave={leave}
        />
      )}
    </LabelsContext.Provider>
  );
}
