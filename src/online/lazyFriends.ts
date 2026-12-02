import type { Bet } from '../game/bets.ts';

type Unsubscribe = () => void;
type Watcher = (me: string, onRaw: (raw: unknown) => void, onError: (error: unknown) => void) => Unsubscribe;

/** Lo que los amigos necesitan del servidor (en el juego es Firebase). */
export interface FriendsBackend {
  findUidByName(name: string): Promise<string | null>;
  readTrainerName(uid: string): Promise<string | null>;
  sendRequest(me: string, to: string): Promise<void>;
  acceptRequest(me: string, from: string): Promise<void>;
  declineRequest(me: string, from: string): Promise<void>;
  removeFriend(me: string, friend: string): Promise<void>;
  sendInvite(me: string, to: string, code: string, bet: Bet): Promise<void>;
  removeInvite(to: string, from: string): Promise<void>;
  /** Responde «espera» a la invitación de `to`. */
  sendWaitReply(me: string, to: string): Promise<void>;
  /** Borra la respuesta de `from` una vez vista. */
  removeReply(me: string, from: string): Promise<void>;
  watchFriends: Watcher;
  watchRequests: Watcher;
  watchInvites: Watcher;
  /** Observa las respuestas «espera» que te mandan a tus invitaciones. */
  watchReplies: Watcher;
  /** Observa la presencia de la cuenta `uid` (conectada o no, y cuándo fue la última vez). */
  watchPresence: Watcher;
  /** Publica que `me` tiene el juego abierto; devuelve la función que lo deja desconectado. */
  publishPresence(me: string): Unsubscribe;
}

type Store = typeof import('./friendsStore.ts');

const load = (): Promise<Store> => import('./friendsStore.ts');

function lazyWatch(pick: (store: Store) => Watcher): Watcher {
  return (me, onRaw, onError) => {
    let cancelled = false;
    let stop: Unsubscribe = () => undefined;
    load()
      .then((store) => {
        if (!cancelled) stop = pick(store)(me, onRaw, onError);
      })
      .catch(onError);
    return () => {
      cancelled = true;
      stop();
    };
  };
}

function lazyPublish(me: string): Unsubscribe {
  let cancelled = false;
  let stop: Unsubscribe = () => undefined;
  load()
    .then((store) => {
      if (!cancelled) stop = store.publishPresence(me);
    })
    .catch(() => undefined);
  return () => {
    cancelled = true;
    stop();
  };
}

/** Los amigos en Firebase, que solo se descarga cuando hace falta (con la sesión iniciada y el nombre elegido). */
export const lazyFriends: FriendsBackend = {
  findUidByName: async (name) => (await load()).findUidByName(name),
  readTrainerName: async (uid) => (await load()).readTrainerName(uid),
  sendRequest: async (me, to) => (await load()).sendRequest(me, to),
  acceptRequest: async (me, from) => (await load()).acceptRequest(me, from),
  declineRequest: async (me, from) => (await load()).declineRequest(me, from),
  removeFriend: async (me, friend) => (await load()).removeFriend(me, friend),
  sendInvite: async (me, to, code, bet) => (await load()).sendInvite(me, to, code, bet),
  removeInvite: async (to, from) => (await load()).removeInvite(to, from),
  sendWaitReply: async (me, to) => (await load()).sendWaitReply(me, to),
  removeReply: async (me, from) => (await load()).removeReply(me, from),
  watchFriends: lazyWatch((store) => store.watchFriends),
  watchRequests: lazyWatch((store) => store.watchRequests),
  watchInvites: lazyWatch((store) => store.watchInvites),
  watchReplies: lazyWatch((store) => store.watchReplies),
  watchPresence: lazyWatch((store) => store.watchPresence),
  publishPresence: lazyPublish,
};
