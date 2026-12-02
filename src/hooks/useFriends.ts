import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Bet } from '../game/bets.ts';
import { isPermissionDenied } from '../game/cloudSync.ts';
import { ONLINE_TIMEOUT_MS, withTimeout } from '../online/connection.ts';
import { parseInvites, parsePresence, parseReplies, parseUidSet } from '../online/friendsModel.ts';
import type { Presence, RawInvite, RawReply } from '../online/friendsModel.ts';
import { lazyFriends } from '../online/lazyFriends.ts';
import type { FriendsBackend } from '../online/lazyFriends.ts';
import { prepareLazy } from '../online/lazyCloud.ts';
import { checkName } from '../online/profile.ts';
import { t } from '../i18n/index.ts';

/** `off` = sin cuenta o sin nombre de entrenador (no hay amigos); `loading` hasta recibir las listas; `ready`; `error` si Firebase no deja leerlas. */
export type FriendsStatus = 'off' | 'loading' | 'ready' | 'error';

export interface FriendView {
  readonly uid: string;
  /** Nombre de entrenador (mientras se busca, `…`). */
  readonly name: string;
  /** Si tiene el juego abierto y cuándo fue la última vez; null si no se sabe (todavía no ha llegado, o no ha abierto una versión con presencia). */
  readonly presence?: Presence | null;
}

export interface InviteView extends FriendView {
  readonly code: string;
  readonly bet: Bet;
  readonly at: number;
}

/** Un amigo al que has invitado te contesta que espere. */
export interface ReplyView extends FriendView {
  readonly at: number;
}

export type FriendAction = { readonly ok: true; readonly message?: string } | { readonly ok: false; readonly message: string };

export interface FriendsApi {
  readonly status: FriendsStatus;
  readonly error: string | null;
  readonly friends: readonly FriendView[];
  /** Solicitudes de amistad que te han mandado. */
  readonly requests: readonly FriendView[];
  /** Invitaciones a una partida de tus amigos, vigentes. La más nueva, primero. */
  readonly invites: readonly InviteView[];
  /** Respuestas «espera» de los amigos a los que has invitado, vigentes. La más nueva, primero. */
  readonly replies: readonly ReplyView[];
  /** Pide la amistad a un entrenador por su nombre (si él ya te la había pedido, os hace amigos). */
  sendRequest(name: string): Promise<FriendAction>;
  accept(uid: string): Promise<FriendAction>;
  decline(uid: string): Promise<FriendAction>;
  remove(uid: string): Promise<FriendAction>;
  /** Invita a un amigo a la sala `code`. */
  invite(uid: string, code: string, bet: Bet): Promise<FriendAction>;
  /** Retira las invitaciones que hayas mandado (la sala se cierra o ya ha entrado alguien). */
  cancelInvites(): void;
  /** Rechaza (borra) una invitación recibida. */
  dismissInvite(uid: string): void;
  /** Le dice al amigo que te invitó que espere (le llega un aviso dentro del juego). La invitación sigue vigente. */
  replyWait(uid: string): void;
  /** Da por vista la respuesta de un amigo. */
  dismissReply(uid: string): void;
}

const NO_NAMES: Readonly<Record<string, string>> = {};
const NO_PRESENCES: Readonly<Record<string, Presence | null>> = {};
const CLOCK_MS = 30_000;

const failure = (error: unknown): string =>
  isPermissionDenied(error)
    ? t('Firebase no deja usar los amigos: faltan por publicar las reglas nuevas (database.rules.json) en Realtime Database > Reglas.')
    : t('No se pudo conectar con tu cuenta. Inténtalo de nuevo en unos segundos.');

/**
 * Amigos de la cuenta, en tiempo real: la lista, las solicitudes que te han mandado y las invitaciones a partida. Solo está activo con la sesión iniciada y el
 * nombre de entrenador elegido (`enabled`); sin eso no se descarga nada de Firebase. Las invitaciones llegan mientras el juego está abierto.
 */
export function useFriends(uid: string | null, enabled: boolean, backend: FriendsBackend = lazyFriends): FriendsApi {
  const active = enabled && uid !== null;
  const [status, setStatus] = useState<FriendsStatus>(active ? 'loading' : 'off');
  const [error, setError] = useState<string | null>(null);
  const [friendUids, setFriendUids] = useState<readonly string[]>([]);
  const [requestUids, setRequestUids] = useState<readonly string[]>([]);
  const [rawInvites, setRawInvites] = useState<unknown>(null);
  const [rawReplies, setRawReplies] = useState<unknown>(null);
  const [names, setNames] = useState<Readonly<Record<string, string>>>(NO_NAMES);
  const [presences, setPresences] = useState<Readonly<Record<string, Presence | null>>>(NO_PRESENCES);
  const [now, setNow] = useState(() => Date.now());
  const asked = useRef(new Set<string>());
  const sentTo = useRef(new Set<string>());
  const friendSet = useMemo(() => new Set(friendUids), [friendUids]);
  const friendRef = useRef(friendSet);
  friendRef.current = friendSet;
  const requestRef = useRef<readonly string[]>(requestUids);
  requestRef.current = requestUids;

  useEffect(() => {
    asked.current = new Set();
    sentTo.current = new Set();
    setFriendUids([]);
    setRequestUids([]);
    setRawInvites(null);
    setRawReplies(null);
    setNames(NO_NAMES);
    setPresences(NO_PRESENCES);
    setError(null);
    if (!active || uid === null) {
      setStatus('off');
      return undefined;
    }
    const me: string = uid;
    setStatus('loading');
    let cancelled = false;
    const stops: (() => void)[] = [];
    const fail = (cause: unknown): void => {
      if (cancelled) return;
      setError(failure(cause));
      setStatus('error');
    };
    prepareLazy()
      .then(() => {
        if (cancelled) return;
        stops.push(
          backend.watchFriends(
            me,
            (raw) => {
              setFriendUids(parseUidSet(raw));
              setStatus('ready');
              setError(null);
            },
            fail,
          ),
          backend.watchRequests(me, (raw) => setRequestUids(parseUidSet(raw)), fail),
          backend.watchInvites(me, (raw) => { setRawInvites(raw); setNow(Date.now()); }, fail),
          backend.watchReplies(me, (raw) => { setRawReplies(raw); setNow(Date.now()); }, () => undefined),
          backend.publishPresence(me),
        );
      })
      .catch(fail);
    return () => {
      cancelled = true;
      for (const stop of stops) stop();
    };
  }, [uid, active, backend]);

  const invites: readonly RawInvite[] = useMemo(() => parseInvites(rawInvites, now, friendSet), [rawInvites, now, friendSet]);
  const replies: readonly RawReply[] = useMemo(() => parseReplies(rawReplies, now, friendSet), [rawReplies, now, friendSet]);
  const hasInvites = invites.length > 0 || replies.length > 0;
  useEffect(() => {
    if (!hasInvites) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, [hasInvites]);

  const inviterUids = useMemo(() => [...invites.map((invite) => invite.fromUid), ...replies.map((reply) => reply.fromUid)], [invites, replies]);
  useEffect(() => {
    for (const other of [...friendUids, ...requestUids, ...inviterUids]) {
      if (asked.current.has(other)) continue;
      asked.current.add(other);
      backend
        .readTrainerName(other)
        .then((name) => setNames((previous) => ({ ...previous, [other]: name ?? '?' })))
        .catch(() => asked.current.delete(other));
    }
  }, [friendUids, requestUids, inviterUids, backend]);

  const friendKey = friendUids.join('|');
  useEffect(() => {
    if (status !== 'ready' || friendKey === '') return undefined;
    const stops = friendKey.split('|').map((other) =>
      backend.watchPresence(
        other,
        (raw) => setPresences((previous) => ({ ...previous, [other]: parsePresence(raw) })),
        () => undefined,
      ),
    );
    return () => {
      for (const stop of stops) stop();
    };
  }, [status, friendKey, backend]);

  const nameOf = useCallback((other: string): string => names[other] ?? '…', [names]);
  const friends = useMemo(() => friendUids.map((other): FriendView => ({ uid: other, name: nameOf(other), presence: presences[other] ?? null })), [friendUids, nameOf, presences]);
  const requests = useMemo(() => requestUids.map((other): FriendView => ({ uid: other, name: nameOf(other) })), [requestUids, nameOf]);
  const inviteViews = useMemo(() => invites.map((invite): InviteView => ({ uid: invite.fromUid, name: nameOf(invite.fromUid), code: invite.code, bet: invite.bet, at: invite.at })), [invites, nameOf]);
  const replyViews = useMemo(() => replies.map((reply): ReplyView => ({ uid: reply.fromUid, name: nameOf(reply.fromUid), at: reply.at })), [replies, nameOf]);

  const run = useCallback(
    async (job: (me: string) => Promise<FriendAction>): Promise<FriendAction> => {
      if (uid === null) return { ok: false, message: t('Necesitas iniciar sesión para tener amigos.') };
      try {
        await prepareLazy();
        return await job(uid);
      } catch (cause) {
        return { ok: false, message: failure(cause) };
      }
    },
    [uid],
  );

  const accept = useCallback((other: string): Promise<FriendAction> => run(async (me) => {
    await withTimeout(backend.acceptRequest(me, other), ONLINE_TIMEOUT_MS);
    return { ok: true };
  }), [run, backend]);

  const sendRequest = useCallback((input: string): Promise<FriendAction> => run(async (me) => {
    const checked = checkName(input);
    if (!checked.ok) return checked;
    const found = await withTimeout(backend.findUidByName(checked.name), ONLINE_TIMEOUT_MS);
    if (found === null) return { ok: false, message: t('No hay ningún entrenador con ese nombre.') };
    if (found === me) return { ok: false, message: t('Ese eres tú.') };
    if (friendRef.current.has(found)) return { ok: false, message: t('Ya sois amigos.') };
    if (requestRef.current.includes(found)) {
      await withTimeout(backend.acceptRequest(me, found), ONLINE_TIMEOUT_MS);
      return { ok: true, message: t('{name} ya te había pedido amistad: ahora sois amigos.', { name: checked.name }) };
    }
    await withTimeout(backend.sendRequest(me, found), ONLINE_TIMEOUT_MS);
    return { ok: true, message: t('Solicitud enviada a {name}. Cuando la acepte, será tu amigo.', { name: checked.name }) };
  }), [run, backend]);

  const decline = useCallback((other: string): Promise<FriendAction> => run(async (me) => {
    await withTimeout(backend.declineRequest(me, other), ONLINE_TIMEOUT_MS);
    return { ok: true };
  }), [run, backend]);

  const remove = useCallback((other: string): Promise<FriendAction> => run(async (me) => {
    await withTimeout(backend.removeFriend(me, other), ONLINE_TIMEOUT_MS);
    return { ok: true };
  }), [run, backend]);

  const invite = useCallback((other: string, code: string, bet: Bet): Promise<FriendAction> => run(async (me) => {
    await withTimeout(backend.sendInvite(me, other, code, bet), ONLINE_TIMEOUT_MS);
    sentTo.current.add(other);
    return { ok: true };
  }), [run, backend]);

  const cancelInvites = useCallback((): void => {
    if (uid === null) return;
    const pending = [...sentTo.current];
    sentTo.current = new Set();
    for (const other of pending) backend.removeInvite(other, uid).catch(() => undefined);
  }, [uid, backend]);

  const dismissInvite = useCallback((from: string): void => {
    if (uid === null) return;
    backend.removeInvite(uid, from).catch(() => undefined);
  }, [uid, backend]);

  const replyWait = useCallback((to: string): void => {
    if (uid === null) return;
    backend.sendWaitReply(uid, to).catch(() => undefined);
  }, [uid, backend]);

  const dismissReply = useCallback((from: string): void => {
    if (uid === null) return;
    backend.removeReply(uid, from).catch(() => undefined);
  }, [uid, backend]);

  return { status, error, friends, requests, invites: inviteViews, replies: replyViews, sendRequest, accept, decline, remove, invite, cancelInvites, dismissInvite, replyWait, dismissReply };
}
