import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { browserStorage, claimReward, distinctOwned, loadCollection, ownedCards, saveCollection, trackProgress } from '../game/collection.ts';
import type { ClaimRequest, CollectionState, Reward } from '../game/collection.ts';
import { scopedStorage } from '../game/cloudCollection.ts';
import { CloudSync, isPermissionDenied } from '../game/cloudSync.ts';
import type { SyncStatus } from '../game/cloudSync.ts';
import { canOpenPack, rollPack } from '../game/packs.ts';
import type { PackResult } from '../game/packs.ts';
import { applyBetLoss, applyBetWin, clearOwes, expiredOwes, registerOwe } from '../game/bets.ts';
import type { Picks } from '../game/bets.ts';
import { tradeCards } from '../game/trade.ts';
import type { TradeRequest, TradeResult } from '../game/trade.ts';
import type { Card } from '../game/types.ts';
import type { SavedDeck } from '../game/decks.ts';
import { ONLINE_TIMEOUT_MS, withTimeout } from '../online/connection.ts';
import { lazyCloud, prepareLazy } from '../online/lazyCloud.ts';
import { lazyPack } from '../online/lazyPack.ts';
import { t } from '../i18n/index.ts';

export type { SyncStatus } from '../game/cloudSync.ts';

const EMPTY: readonly Card[] = [];

export interface CollectionApi {
  readonly state: CollectionState;
  /** `loading` mientras se lee la colección de la cuenta; hasta entonces no se debe jugar con ella. */
  readonly status: 'loading' | 'ready';
  readonly sync: SyncStatus;
  /** Aviso para el jugador (se subió la colección del navegador, cambió en otro dispositivo, no hay conexión...). */
  readonly notice: string | null;
  dismissNotice(): void;
  /** Guarda ahora lo pendiente en la nube. Devuelve true si la nube ya tiene la colección actual (siempre true en modo invitado). */
  flush(): Promise<boolean>;
  /** Guarda los mazos propios y cuál se usa (`activeId`; null = ninguno, se juega con uno aleatorio). Sin mazos, lo olvida todo. */
  setDecks(decks: readonly SavedDeck[], activeId: string | null): void;
  /** Cartas que tienes (las que se pueden meter en un mazo), en el orden de la Pokédex. Vacío sin Pokédex. */
  readonly cards: readonly Card[];
  /** Cartas distintas que tienes. */
  readonly distinct: number;
  /** Hora actual del SERVIDOR (ms), o null si todavía no se conoce (sin cuenta o sin conexión). */
  serverNow(): number | null;
  /** Abre el sobre diario: lo comprueba con el reloj del servidor, suma sus cartas y las guarda junto con la hora de apertura. Solo con cuenta. */
  openPack(unlimited?: boolean): Promise<PackResult>;
  /** Premia una partida terminada. Devuelve el premio, o null si esa partida ya estaba premiada. */
  claim(request: ClaimRequest): Reward | null;
  /** Hace un cambio en la tienda y lo guarda. Devuelve el resultado, con el motivo si no se pudo. */
  trade(request: TradeRequest): TradeResult;
  /** Anota que has entrado en una sala con apuesta: si pierdes y no estás cuando el ganador elija, la deuda se cobra la próxima vez que abras el multijugador. */
  registerOwe(code: string): void;
  /** Olvida las deudas de esas salas (las ganaste, empataste, desaparecieron o caducaron). */
  clearOwe(codes: readonly string[]): void;
  /** Entrega las cartas que eligió el ganador de esa sala (solo una vez por sala). Devuelve las que entregó de verdad. */
  settleLoss(code: string, picks: Picks): Picks;
  /** Recibe las cartas que elegiste como ganador de esa sala (solo una vez por sala). */
  settleWin(code: string, picks: Picks): void;
  /** Códigos de las deudas que ya caducaron. */
  expiredDebts(now: number): string[];
}

/**
 * Colección del jugador. Sin cuenta (`uid` null) vive en este navegador, como siempre. Con cuenta vive en la nube (`users/{uid}`): la sincronización
 * (`CloudSync`) la lee al abrir, guarda cada cambio al momento (con copia en este navegador por si no hay conexión) y recoge los de otros dispositivos.
 * Las operaciones siguen siendo síncronas: se aplican en memoria y la escritura en la nube va en segundo plano, en orden.
 * Sin catálogo (se juega con el mazo básico) no hay colección y no se premia nada.
 */
export function useCollection(catalog: readonly Card[] | null, uid: string | null = null): CollectionApi {
  const cards = catalog ?? EMPTY;
  const storage = useMemo(() => (uid === null ? browserStorage() : scopedStorage(browserStorage(), uid)), [uid]);
  const [state, setState] = useState<CollectionState>(() => loadCollection(cards, storage));
  const [status, setStatus] = useState<'loading' | 'ready'>(uid === null || catalog === null ? 'ready' : 'loading');
  const [sync, setSync] = useState<SyncStatus>(uid === null ? 'local' : 'synced');
  const [notice, setNotice] = useState<string | null>(null);
  const [offset, setOffset] = useState<number | null>(null);
  const latest = useRef(state);
  const cloud = useRef<CloudSync | null>(null);

  const adopt = useCallback(
    (incoming: CollectionState): void => {
      // las cartas que llegas a tener se anotan siempre, vengan de un premio, un cambio, una apuesta o la nube
      const next = trackProgress(latest.current, incoming);
      latest.current = next;
      saveCollection(next, storage);
      setState(next);
    },
    [storage],
  );

  useEffect(() => {
    if (uid === null || catalog === null) return undefined;
    const link = new CloudSync({
      uid,
      catalog,
      backend: lazyCloud,
      cache: storage,
      guest: browserStorage(),
      getLatest: () => latest.current,
      onAdopt: adopt,
      onStatus: setSync,
      onNotice: setNotice,
      onReady: () => setStatus('ready'),
      prepare: prepareLazy,
      limit: (promise) => withTimeout(promise, ONLINE_TIMEOUT_MS),
    });
    cloud.current = link;
    void link.start();
    return () => {
      link.stop();
      cloud.current = null;
    };
  }, [uid, catalog, storage, adopt]);

  useEffect(() => {
    if (uid === null || catalog === null) return undefined;
    const stop = lazyPack.watchOffset(setOffset);
    return () => {
      stop();
      setOffset(null);
    };
  }, [uid, catalog]);

  useEffect(() => {
    if (uid === null || sync !== 'error') return undefined;
    const retry = (): void => void cloud.current?.flush();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [uid, sync]);

  const commit = useCallback(
    (next: CollectionState): void => {
      if (next === latest.current) return;
      adopt(next);
      void cloud.current?.flush();
    },
    [adopt],
  );

  const flush = useCallback((): Promise<boolean> => (cloud.current === null ? Promise.resolve(true) : cloud.current.flush()), []);

  const claim = useCallback(
    (request: ClaimRequest): Reward | null => {
      if (catalog === null) return null;
      const result = claimReward(latest.current, catalog, request);
      commit(result.state);
      return result.reward;
    },
    [catalog, commit],
  );

  const trade = useCallback(
    (request: TradeRequest): TradeResult => {
      if (catalog === null) return { ok: false, error: 'UNKNOWN_CARD', message: t('La tienda necesita la Pokédex descargada.'), price: null, offered: 0 };
      const result = tradeCards(latest.current, catalog, request);
      if (result.ok) commit(result.state);
      return result;
    },
    [catalog, commit],
  );

  const registerDebt = useCallback((code: string): void => commit(registerOwe(latest.current, code, Date.now())), [commit]);
  const clearDebt = useCallback((codes: readonly string[]): void => commit(clearOwes(latest.current, codes)), [commit]);
  const settleLoss = useCallback(
    (code: string, picks: Picks): Picks => {
      if (catalog === null) return {};
      const result = applyBetLoss(latest.current, catalog, code, picks);
      commit(result.state);
      return result.given;
    },
    [catalog, commit],
  );
  const settleWin = useCallback(
    (code: string, picks: Picks): void => {
      if (catalog !== null) commit(applyBetWin(latest.current, catalog, code, picks));
    },
    [catalog, commit],
  );
  const expiredDebts = useCallback((now: number): string[] => expiredOwes(latest.current, now), []);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const setDecks = useCallback(
    (decks: readonly SavedDeck[], activeId: string | null): void => {
      const { decks: _oldDecks, activeDeck: _oldActive, ...rest } = latest.current;
      const active = activeId !== null && decks.some((deck) => deck.id === activeId) ? activeId : null;
      commit(decks.length === 0 ? rest : { ...rest, decks: decks.map((deck) => ({ ...deck, cards: [...deck.cards] })), ...(active === null ? {} : { activeDeck: active }) });
    },
    [commit],
  );

  const serverNow = useCallback((): number | null => (offset === null ? null : Date.now() + offset), [offset]);

  const openPack = useCallback(async (unlimited = false): Promise<PackResult> => {
    const link = cloud.current;
    if (uid === null || catalog === null || link === null) return { ok: false, message: t('Necesitas una cuenta para abrir sobres.') };
    if (offset === null) return { ok: false, message: t('Todavía no se ha podido leer la hora del servidor. Inténtalo de nuevo en unos segundos.') };
    try {
      const outcome = await link.exclusive(async () => {
        const now = Date.now() + offset;
        const before = latest.current;
        // esta comprobación es solo una comodidad de la pantalla: quien impone las 8 horas, y la excepción de la cuenta admin, es la regla de `packAt` en database.rules.json
        if (!canOpenPack(before.packAt, now, unlimited === true)) return { kind: 'wait' as const };
        const rolled = rollPack(before, catalog, now);
        if (rolled.cards.length === 0) return { kind: 'empty' as const };
        const packAt = await lazyPack.write(uid, rolled.state);
        adopt({ ...rolled.state, packAt });
        return { kind: 'opened' as const, cards: rolled.cards };
      });
      if (outcome.kind === 'wait') return { ok: false, message: t('Todavía no toca abrir otro sobre.') };
      if (outcome.kind === 'empty') return { ok: false, message: t('No hay cartas para el sobre: falta la Pokédex.') };
      return { ok: true, cards: outcome.cards };
    } catch (error) {
      if (link.accountUnreadable) return { ok: false, message: t('No se han podido leer los datos de tu cuenta, así que de momento no se pueden abrir sobres.') };
      return { ok: false, message: isPermissionDenied(error) ? t('El servidor no ha aceptado abrir el sobre. Puede que aún no toque o que falten por publicar las reglas nuevas (database.rules.json).') : t('No se pudo abrir el sobre: comprueba tu conexión e inténtalo de nuevo.') };
    }
  }, [uid, catalog, offset, adopt]);

  const owned = useMemo(() => ownedCards(cards, state), [cards, state]);
  return { state, status, sync, notice, dismissNotice, flush, setDecks, cards: owned, distinct: distinctOwned(state), serverNow, openPack, claim, trade, registerOwe: registerDebt, clearOwe: clearDebt, settleLoss, settleWin, expiredDebts };
}
