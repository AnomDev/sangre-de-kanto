import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { BET_OPTIONS, betLabel, deckStake, maxGiveable } from '../game/bets.ts';
import type { Bet, Owned } from '../game/bets.ts';
import { buildPokemonDeck } from '../game/pokemonCards.ts';
import { materializeDeck } from '../game/deckbuilder.ts';
import type { DeckSelection } from '../game/deckbuilder.ts';
import type { Card } from '../game/types.ts';
import type { FriendAction, FriendView } from '../hooks/useFriends.ts';
import { FIREBASE_BLOCKED_MESSAGE, FIREBASE_TIMEOUT_MESSAGE, ONLINE_TIMEOUT_MS, OnlineTimeoutError, isFirebaseBlockedUri, withTimeout } from './connection.ts';
import { FirebaseNotConfiguredError, connectionMode, getPlayerId, getTrainerName, isOnlineAvailable, prepareConnection, setTrainerName } from './firebaseService.ts';
import { ROOM_NAME_MAX, roomTitle, sanitizeRoomName } from './lobbyModel.ts';
import type { LobbyEntry } from './lobbyModel.ts';
import { dealOpeningHand, onlineDeckProblem } from './matchUpdates.ts';
import { ROOM_CODE_LENGTH, isValidRoomCode, normalizeRoomCode } from './roomCode.ts';
import { JoinRoomError } from './roomModel.ts';
import { createRoom, joinRoom, leaveRoomData, readBetInfo, removeLobbyEntry, watchLobby, watchRoom } from './rooms.ts';
import type { Seat } from './seats.ts';
import { t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';

export interface OnlineSession {
  readonly code: string;
  readonly seat: Seat;
}

interface LobbyProps {
  /** Las cartas que tiene el jugador: de ellas sale su mazo. */
  readonly collection: readonly Card[];
  /** La Pokédex completa y lo que tiene el jugador de cada carta: hacen falta para saber si puede pagar una apuesta. */
  readonly catalog?: readonly Card[];
  readonly owned?: Owned;
  readonly myDeck: DeckSelection | null;
  readonly onOpenDeckBuilder: () => void;
  readonly onBack: () => void;
  readonly onEnter: (session: OnlineSession) => void;
  /** Aviso de arriba (por ejemplo, las cartas que se te descontaron de una apuesta mientras no estabas). */
  readonly banner?: ReactNode;
  /** Guarda en la nube lo pendiente y devuelve true si la copia de la cuenta está al día. Las reglas solo dejan apostar cartas que ya están guardadas. */
  readonly ensureSynced?: () => Promise<boolean>;
  /** Nombre de entrenador de la cuenta: si lo tiene, es el que se usa en las salas y no se puede cambiar aquí. */
  readonly accountName?: string | null;
  /** Tus amigos: mientras esperas rival puedes invitarlos a la sala. */
  readonly friends?: readonly FriendView[];
  readonly onInviteFriend?: (uid: string, code: string, bet: Bet) => Promise<FriendAction>;
  /** Retira las invitaciones mandadas (al cerrar la sala o al entrar un rival). */
  readonly onCancelInvites?: () => void;
  /** Sala a la que entrar nada más abrir el lobby (viene de aceptar la invitación de un amigo). */
  readonly autoJoinCode?: string | null;
  readonly onAutoJoinHandled?: () => void;
}

/** Mensaje comprensible para un error de Firebase o de las salas. `blocked`: el navegador bloqueó antes la conexión con Firebase. */
export function describeOnlineError(error: unknown, blocked = false): string {
  if (error instanceof OnlineTimeoutError) return blocked ? FIREBASE_BLOCKED_MESSAGE : t('{FIREBASE_TIMEOUT_MESSAGE} [conexión: {v2}]', { FIREBASE_TIMEOUT_MESSAGE: FIREBASE_TIMEOUT_MESSAGE, v2: connectionMode() === 'longpolling' ? t('modo alternativo (long polling)') : 'WebSocket' });
  if (error instanceof FirebaseNotConfiguredError || error instanceof JoinRoomError) return error.message;
  const message = error instanceof Error ? error.message : String(error);
  if (/permission[_ ]denied/i.test(message)) return t('Firebase rechazó la operación: revisa las reglas de la base de datos (archivo database.rules.json).');
  if (/network|offline|timeout|failed to fetch/i.test(message)) return t('No hay conexión con Firebase. Comprueba tu red e inténtalo de nuevo.');
  return message === '' ? t('Ocurrió un error desconocido.') : message;
}

const INPUT = 'w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400';
const PRIMARY = 'rounded-lg px-4 py-2 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-50';
const BET_BADGE: Record<Bet, string> = { 0: 'bg-slate-700 text-slate-200', 1: 'bg-amber-400 text-amber-950', 5: 'bg-red-500 text-white' };
const NO_CARDS: readonly Card[] = [];
const NO_OWNED: Owned = {};

function BetBadge({ bet }: { readonly bet: Bet }) {
  return <span data-bet-badge={bet} className={`shrink-0 rounded px-1.5 py-0.5 text-[0.65rem] font-extrabold uppercase leading-none ${BET_BADGE[bet]}`}>{bet === 0 ? t('Sin apuesta') : bet === 1 ? t('1 carta') : t('{bet} cartas', { bet: bet })}</span>;
}

interface OpenRoomsProps {
  readonly rooms: readonly LobbyEntry[];
  readonly available: boolean;
  readonly busy: boolean;
  readonly listError: string | null;
  /** Se puede pagar esa apuesta con la colección del jugador. */
  readonly affords: (bet: Bet) => boolean;
  readonly cannotAfford: (bet: Bet) => string;
  readonly onJoin: (code: string) => void;
}

/** Lista de salas abiertas del lobby público: nombre, anfitrión, apuesta y botón para entrar (desactivado si no puedes pagar la apuesta). */
export function OpenRooms({ rooms, available, busy, listError, affords, cannotAfford, onJoin }: OpenRoomsProps) {
  return (
    <section data-open-rooms className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900/80 p-3">
      <h2 className="text-sm font-bold">{t('Salas abiertas')}</h2>
      {listError !== null && <p data-list-error role="alert" className="mt-1 text-xs text-amber-300">{listError}</p>}
      {rooms.length === 0 ? (
        <p data-no-rooms className="mt-1 text-xs text-slate-400">{available ? t('Ahora mismo no hay ninguna sala abierta. Crea la tuya y espera a un rival.') : t('Sin conexión con Firebase no se pueden ver las salas.')}</p>
      ) : (
        <ul className="mt-2 flex max-h-56 flex-col gap-1.5 overflow-y-auto pr-1">
          {rooms.map((room) => {
            const blockedBet = !affords(room.bet);
            return (
              <li key={room.code} data-open-room={room.code} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5">
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span data-open-room-name className="truncate text-sm font-bold">{room.name}</span>
                  <span className="truncate text-[0.7rem] text-slate-400">{room.hostName === '' ? t('Entrenador anónimo') : t('de {host}', { host: room.hostName })}</span>
                </span>
                <BetBadge bet={room.bet} />
                <button type="button" data-join-open disabled={!available || busy || blockedBet} title={blockedBet ? cannotAfford(room.bet) : t('Entrar en {name}', { name: room.name })} onClick={() => onJoin(room.code)} className="shrink-0 rounded-lg bg-sky-500 px-3 py-1 text-xs font-bold text-sky-950 hover:bg-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40">
                  {t('Entrar')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const NO_FRIENDS: readonly FriendView[] = [];

/** Lobby del modo multijugador: salas abiertas, crear una sala (con nombre y apuesta) o unirse con un código. */
export function Lobby({ collection, catalog = NO_CARDS, owned = NO_OWNED, myDeck, onOpenDeckBuilder, onBack, onEnter, banner, ensureSynced, accountName = null, friends = NO_FRIENDS, onInviteFriend, onCancelInvites, autoJoinCode = null, onAutoJoinHandled }: LobbyProps) {
  const playerId = useMemo(() => getPlayerId(), []);
  const [name, setName] = useState(() => accountName ?? getTrainerName());
  const [roomName, setRoomName] = useState('');
  const [bet, setBet] = useState<Bet>(0);
  const [isPublic, setIsPublic] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<{ readonly code: string; readonly title: string; readonly bet: Bet; readonly isPublic: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [openRooms, setOpenRooms] = useState<readonly LobbyEntry[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ readonly code: string; readonly title: string; readonly bet: Bet } | null>(null);
  const [invited, setInvited] = useState<readonly string[]>([]);
  const [inviting, setInviting] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const cancelInvitesRef = useRef(onCancelInvites);
  cancelInvitesRef.current = onCancelInvites;
  const autoJoined = useRef(false);
  const blockedRef = useRef(false);
  const stopWatch = useRef<(() => void) | null>(null);
  const alive = useRef(true);
  const available = isOnlineAvailable();
  const waitingCode = waiting === null ? null : waiting.code;
  const giveable = useMemo(() => maxGiveable(owned, catalog), [owned, catalog]);
  const affords = (value: Bet): boolean => value === 0 || catalog.length === 0 || giveable >= value;

  useEffect(() => {
    const onViolation = (event: SecurityPolicyViolationEvent): void => {
      if (!isFirebaseBlockedUri(event.blockedURI)) return;
      blockedRef.current = true;
      setBlocked(true);
    };
    document.addEventListener('securitypolicyviolation', onViolation);
    return () => document.removeEventListener('securitypolicyviolation', onViolation);
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stopWatch.current?.();
      stopWatch.current = null;
    };
  }, []);

  useEffect(() => {
    if (waitingCode === null) return undefined;
    return () => {
      cancelInvitesRef.current?.();
      setInvited([]);
      setInviting(null);
      setInviteError(null);
    };
  }, [waitingCode]);

  useEffect(() => {
    if (!available || waitingCode !== null) return undefined;
    let cancelled = false;
    let stop: () => void = () => undefined;
    void prepareConnection().then(() => {
      if (cancelled) return;
      try {
        stop = watchLobby(playerId, (rooms) => { setOpenRooms(rooms); setListError(null); }, () => setListError(t('No se pudo leer la lista de salas abiertas.')));
      } catch {
        setListError(t('No se pudo leer la lista de salas abiertas.'));
      }
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [available, waitingCode, playerId]);

  const buildDeck = (): readonly Card[] => {
    const deck = myDeck === null ? buildPokemonDeck(collection) : materializeDeck(myDeck, collection);
    const problem = onlineDeckProblem(deck);
    if (problem !== null) throw new Error(problem);
    return deck;
  };

  const cannotAfford = (value: Bet): string => t('No puedes aceptar una apuesta de {value} {v2}: sin quedarte sin mazo solo puedes perder {giveable}.', { value: value, v2: value === 1 ? t('carta') : t('cartas'), giveable: giveable });
  const NOT_SYNCED = t('Tu colección todavía no se ha guardado en tu cuenta (sin conexión o con un error). Para apostar hace falta que esté guardada: inténtalo de nuevo en unos segundos.');
  /** Con apuesta, la colección que se pone en juego tiene que estar ya en la nube. */
  const synced = async (value: Bet): Promise<boolean> => value === 0 || ensureSynced === undefined || (await ensureSynced());

  const create = async (): Promise<void> => {
    setError(null);
    if (!affords(bet)) {
      setError(cannotAfford(bet));
      return;
    }
    setBusy('create');
    try {
      setTrainerName(name);
      await prepareConnection();
      if (!(await synced(bet))) {
        setError(NOT_SYNCED);
        return;
      }
      const deck = buildDeck();
      const request = { name: sanitizeRoomName(roomName), bet, isPublic, ...(bet > 0 ? { stake: deckStake(deck, owned, catalog) } : {}) };
      const { code } = await withTimeout(createRoom(playerId, name, dealOpeningHand(deck), request), ONLINE_TIMEOUT_MS, (late) => void leaveRoomData(late.code));
      if (!alive.current) {
        void leaveRoomData(code);
        return;
      }
      setWaiting({ code, title: roomTitle(request.name, name), bet, isPublic });
      stopWatch.current = watchRoom(
        code,
        (room) => {
          if (!alive.current) return;
          if (room === null) {
            stopWatch.current?.();
            stopWatch.current = null;
            setWaiting(null);
            setError(t('La sala se ha cerrado.'));
          } else if (room.status === 'playing' && room.guestId !== null) {
            stopWatch.current?.();
            stopWatch.current = null;
            void removeLobbyEntry(code);
            onEnter({ code, seat: 'P1' });
          }
        },
        (failure) => setError(describeOnlineError(failure, blockedRef.current)),
      );
    } catch (failure) {
      setError(describeOnlineError(failure, blockedRef.current));
    } finally {
      setBusy(null);
    }
  };

  const enter = async (code: string, roomBet: Bet): Promise<void> => {
    setBusy('join');
    try {
      setTrainerName(name);
      await prepareConnection();
      if (!(await synced(roomBet))) {
        setError(NOT_SYNCED);
        return;
      }
      const deck = buildDeck();
      const joined = await withTimeout(joinRoom(code, playerId, name, dealOpeningHand(deck), roomBet > 0 ? deckStake(deck, owned, catalog) : undefined), ONLINE_TIMEOUT_MS);
      if (alive.current) onEnter({ code: joined.code, seat: 'P2' });
    } catch (failure) {
      setError(describeOnlineError(failure, blockedRef.current));
    } finally {
      setBusy(null);
    }
  };

  /** Mira la sala (su apuesta es la que manda, no lo que anuncie la lista) y, si hay apuesta, pide confirmación antes de entrar. */
  const requestJoin = async (rawCode: string): Promise<void> => {
    setError(null);
    setConfirming(null);
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      await enter(rawCode, 0);
      return;
    }
    setBusy('join');
    try {
      await prepareConnection();
      const info = await withTimeout(readBetInfo(code), ONLINE_TIMEOUT_MS);
      if (info !== null && info.bet > 0) {
        if (!affords(info.bet)) setError(cannotAfford(info.bet));
        else setConfirming({ code, title: roomTitle(info.name, ''), bet: info.bet });
        setBusy(null);
        return;
      }
    } catch (failure) {
      setError(describeOnlineError(failure, blockedRef.current));
      setBusy(null);
      return;
    }
    await enter(code, 0);
  };

  const join = (event: FormEvent): void => {
    event.preventDefault();
    void requestJoin(joinCode);
  };

  useEffect(() => {
    if (autoJoinCode === null || autoJoined.current) return;
    autoJoined.current = true;
    onAutoJoinHandled?.();
    void requestJoin(autoJoinCode);
  }, []);

  const inviteFriend = async (friendUid: string): Promise<void> => {
    if (waiting === null || onInviteFriend === undefined) return;
    setInviting(friendUid);
    setInviteError(null);
    const outcome = await onInviteFriend(friendUid, waiting.code, waiting.bet);
    if (!alive.current) return;
    setInviting(null);
    if (outcome.ok) setInvited((previous) => [...previous, friendUid]);
    else setInviteError(outcome.message);
  };

  const cancelWaiting = (): void => {
    stopWatch.current?.();
    stopWatch.current = null;
    if (waitingCode !== null) void leaveRoomData(waitingCode);
    setWaiting(null);
  };

  const copy = async (code: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(t('No se pudo copiar automáticamente: selecciona el código y cópialo a mano.'));
    }
  };

  const back = (): void => {
    cancelWaiting();
    onBack();
  };
  useBackHandler(true, () => {
    if (confirming !== null) setConfirming(null);
    else back();
  });

  return (
    <main data-lobby className="app-root app-bg flex w-full flex-col items-center gap-3 overflow-auto px-4 py-5 text-slate-100">
      <header className="flex w-full max-w-md items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-extrabold tracking-tight">{t('Multijugador online')}</h1>
          <p className="text-xs text-slate-400">{t('Partida 1 contra 1: entra en una sala abierta, crea la tuya o usa un código.')}</p>
        </div>
        <button type="button" data-lobby-deck onClick={() => { setTrainerName(name); cancelWaiting(); onOpenDeckBuilder(); }} className="shrink-0 rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          {t('▤ Mi mazo')}
        </button>
        <button type="button" data-lobby-back onClick={back} className="shrink-0 rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          {t('Volver')}
        </button>
      </header>

      {banner !== undefined && banner !== null && <div data-lobby-banner className="w-full max-w-md">{banner}</div>}

      {!available && (
        <p data-not-configured role="alert" className="w-full max-w-md rounded-lg border border-amber-400/60 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
          {t('Multijugador no configurado. Copia {example} como {env}, pega las credenciales de tu proyecto de Firebase y vuelve a compilar ({command}).', { example: '.env.example', env: '.env', command: 'npm run build' })}
        </p>
      )}

      {blocked && (
        <p data-firebase-blocked role="alert" className="w-full max-w-md rounded-lg border border-amber-400/60 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
          {FIREBASE_BLOCKED_MESSAGE}
        </p>
      )}

      {error !== null && !(blocked && error === FIREBASE_BLOCKED_MESSAGE) && (
        <p data-lobby-error role="alert" className="w-full max-w-md rounded-lg border border-red-400/60 bg-red-950/50 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      <section className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900/80 p-3">
        <label htmlFor="trainer-name" className="text-xs font-semibold uppercase tracking-wider text-slate-400">{accountName === null ? t('Nombre de entrenador (opcional)') : t('Nombre de entrenador')}</label>
        <input id="trainer-name" data-trainer-name className={`${INPUT} mt-1`} value={name} maxLength={20} placeholder="Ash" autoComplete="nickname" disabled={waiting !== null || accountName !== null} readOnly={accountName !== null} onChange={(event) => setName(event.target.value)} />
        {accountName !== null && <p data-trainer-name-locked className="mt-1 text-xs text-slate-500">{t('Es el nombre de tu cuenta y no se puede cambiar.')}</p>}
        <p className="mt-1 text-xs text-slate-500">{myDeck === null ? t('Jugarás con un mazo aleatorio de tus cartas.') : t('Jugarás con tu mazo guardado.')}</p>
      </section>

      {confirming !== null && (
        <section data-confirm-bet role="alertdialog" aria-label={t('Confirmar apuesta')} className="w-full max-w-md rounded-xl border-2 border-amber-400 bg-amber-950/30 p-3">
          <p className="text-sm font-bold text-amber-200">{t('«{title}» tiene una apuesta de {bet} {v3}', { title: confirming.title, bet: confirming.bet, v3: confirming.bet === 1 ? t('carta') : t('cartas') })}</p>
          <p className="mt-1 text-xs text-slate-300">{t('Si pierdes, tu rival elegirá {v1} de tu colección y se las llevará. Si ganas, las eliges tú de la suya. Abandonar la partida cuenta como perderla. Un empate no cuesta nada.', { v1: confirming.bet === 1 ? t('1 carta') : t('{bet} cartas', { bet: confirming.bet }) })}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" data-confirm-yes disabled={busy !== null} onClick={() => { const target = confirming; setConfirming(null); void enter(target.code, target.bet); }} className={`${PRIMARY} bg-amber-400 text-amber-950 hover:bg-amber-300`}>{t('Entrar y apostar')}</button>
            <button type="button" data-confirm-no onClick={() => setConfirming(null)} className={`${PRIMARY} border border-slate-500 text-slate-200 hover:border-slate-300`}>{t('Cancelar')}</button>
          </div>
        </section>
      )}

      {waiting !== null ? (
        <section data-waiting className="w-full max-w-md rounded-xl border-2 border-sky-500 bg-sky-950/40 p-4 text-center">
          <p className="flex items-center justify-center gap-2 text-sm font-bold text-slate-100"><span data-waiting-title className="truncate">{waiting.title}</span><BetBadge bet={waiting.bet} /></p>
          <p className="mt-1 text-sm text-slate-300">{waiting.isPublic ? t('Tu sala aparece en la lista de salas abiertas. También puedes pasar este código:') : t('Sala privada: comparte este código con tu rival:')}</p>
          <p data-room-code aria-label={t('Código de sala {v1}', { v1: waiting.code.split('').join(' ') })} className="my-2 select-all font-mono text-5xl font-black tracking-[0.25em] text-sky-300">{waiting.code}</p>
          <div className="flex justify-center gap-2">
            <button type="button" data-copy-code onClick={() => void copy(waiting.code)} className={`${PRIMARY} bg-sky-500 text-sky-950 hover:bg-sky-400`}>
              {copied ? t('¡Copiado!') : t('Copiar código')}
            </button>
            <button type="button" data-cancel-room onClick={cancelWaiting} className={`${PRIMARY} border border-slate-500 text-slate-200 hover:border-slate-300`}>
              {t('Cancelar')}
            </button>
          </div>
          <p role="status" className="mt-3 animate-pulse text-sm text-slate-300">{t('Esperando a que se una tu rival…')}</p>
          {friends.length > 0 && onInviteFriend !== undefined && (
            <div data-invite-friends className="mt-3 border-t border-sky-900 pt-3 text-left">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('Invitar a un amigo')}</p>
              <ul className="mt-1.5 flex max-h-40 flex-col gap-1.5 overflow-y-auto pr-1">
                {friends.map((friend) => {
                  const sent = invited.includes(friend.uid);
                  return (
                    <li key={friend.uid} data-invite-friend={friend.uid} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5">
                      <span className="min-w-0 flex-1 truncate text-sm font-bold">{friend.name}</span>
                      <button type="button" data-invite-send disabled={sent || inviting !== null} onClick={() => void inviteFriend(friend.uid)} className="shrink-0 rounded-lg bg-sky-500 px-3 py-1 text-xs font-bold text-sky-950 hover:bg-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-50">
                        {sent ? t('Invitado') : inviting === friend.uid ? t('Invitando…') : t('Invitar')}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {inviteError !== null && <p data-invite-error role="alert" className="mt-1.5 text-xs text-amber-300">{inviteError}</p>}
              <p className="mt-1.5 text-[0.7rem] text-slate-500">{t('Les saltará un aviso si tienen el juego abierto.')}</p>
            </div>
          )}
        </section>
      ) : (
        <>
          <OpenRooms rooms={openRooms} available={available} busy={busy !== null} listError={listError} affords={affords} cannotAfford={cannotAfford} onJoin={(code) => void requestJoin(code)} />

          <section className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900/80 p-3">
            <h2 className="text-sm font-bold">{t('Crear sala')}</h2>
            <p className="mb-2 text-xs text-slate-400">{t('Serás el Jugador 1 (azul). Tu rival entra desde la lista de salas abiertas o con el código.')}</p>
            <label htmlFor="room-name" className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('Nombre de la sala (opcional)')}</label>
            <input id="room-name" data-room-name className={`${INPUT} mt-1`} value={roomName} maxLength={ROOM_NAME_MAX} placeholder={t('Revancha de Kanto')} autoComplete="off" onChange={(event) => setRoomName(event.target.value)} />
            <fieldset className="mt-2">
              <legend className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('Apuesta')}</legend>
              <div className="mt-1 flex gap-1.5" role="radiogroup" aria-label={t('Apuesta')}>
                {BET_OPTIONS.map((option) => {
                  const ok = affords(option);
                  return (
                    <button key={option} type="button" role="radio" aria-checked={bet === option} data-bet-option={option} disabled={!ok} title={ok ? betLabel(option) : cannotAfford(option)} onClick={() => setBet(option)} className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40 ${bet === option ? 'border-amber-400 bg-amber-900/40 text-amber-200' : 'border-slate-600 bg-slate-950 text-slate-300 hover:border-slate-300'}`}>
                      {option === 0 ? t('Sin apuesta') : option === 1 ? t('1 carta') : t('{option} cartas', { option: option })}
                    </button>
                  );
                })}
              </div>
              <p data-bet-help className="mt-1 text-[0.7rem] text-slate-400">
                {bet === 0 ? t('Se juega solo por el premio de siempre.') : t('Quien pierda entrega {v1} y las elige el ganador entre las que pueda dar sin quedarse sin mazo. Abandonar cuenta como perder; empatar no cuesta nada.', { v1: bet === 1 ? t('1 carta') : t('{bet} cartas', { bet: bet }) })}
                {catalog.length > 0 && giveable < 5 ? t(' Con tu colección puedes perder como máximo {giveable}.', { giveable: giveable }) : ''}
              </p>
            </fieldset>
            <label className="mt-2 flex items-center gap-2 text-sm text-slate-200">
              <input type="checkbox" data-room-public checked={isPublic} onChange={(event) => setIsPublic(event.target.checked)} className="h-4 w-4 accent-sky-400" />
              {t('Mostrar en la lista de salas abiertas')}
            </label>
            <button type="button" data-create-room disabled={!available || busy !== null} onClick={() => void create()} className={`${PRIMARY} mt-3 w-full bg-emerald-500 text-emerald-950 hover:bg-emerald-400`}>
              {busy === 'create' ? t('Creando…') : t('Crear sala')}
            </button>
          </section>

          <form onSubmit={join} className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900/80 p-3">
            <h2 className="text-sm font-bold">{t('Unirse con un código')}</h2>
            <p className="mb-2 text-xs text-slate-400">{t('Serás el Jugador 2 (rojo). Escribe el código de {ROOM_CODE_LENGTH} caracteres que te han pasado (sirve también para salas privadas).', { ROOM_CODE_LENGTH: ROOM_CODE_LENGTH })}</p>
            <div className="flex gap-2">
              <input
                data-join-code
                aria-label={t('Código de sala')}
                className={`${INPUT} font-mono uppercase tracking-[0.3em]`}
                value={joinCode}
                maxLength={ROOM_CODE_LENGTH + 2}
                placeholder="KNT42"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(event) => setJoinCode(normalizeRoomCode(event.target.value))}
              />
              <button type="submit" data-join-room disabled={!available || busy !== null || joinCode.length !== ROOM_CODE_LENGTH} className={`${PRIMARY} shrink-0 bg-sky-500 text-sky-950 hover:bg-sky-400`}>
                {busy === 'join' ? t('Entrando…') : t('Unirse')}
              </button>
            </div>
          </form>
        </>
      )}
    </main>
  );
}
