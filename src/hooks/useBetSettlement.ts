import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { boundPicks, pickCount, requiredPicks, validatePicks } from '../game/bets.ts';
import type { Bet, Owned, Picks } from '../game/bets.ts';
import type { Card, PlayerId } from '../game/types.ts';
import type { CollectionApi } from './useCollection.ts';
import { betOutcome, betPhase } from '../online/betFlow.ts';
import type { BetPhase } from '../online/betFlow.ts';
import type { BetInfo } from '../online/lobbyModel.ts';
import { watchBetInfo, writeSettlement } from '../online/rooms.ts';
import { t } from '../i18n/index.ts';

export interface BetSettlement {
  readonly bet: Bet;
  readonly phase: BetPhase;
  /** Cartas del mazo con el que jugó el perdedor (y que puede entregar) entre las que elige el ganador; null si no se pudo leer. */
  readonly pool: Owned | null;
  /** Cuántas cartas debe elegir el ganador. */
  readonly required: number;
  /** Cartas que eligió el ganador, cuando ya eligió. */
  readonly picks: Picks | null;
  /** Cartas que este jugador entregó de verdad (si perdió). */
  readonly given: Picks | null;
  readonly working: boolean;
  readonly error: string | null;
  /** El ganador entrega su elección. Devuelve el motivo si no es válida o no se pudo enviar. */
  submit(picks: Picks): Promise<string | null>;
}

interface Options {
  readonly code: string;
  readonly playerId: string;
  readonly rivalId: string | null;
  /** Ganador de la partida en la vista del jugador. */
  readonly gameWinner: PlayerId | 'draw' | null;
  readonly catalog: readonly Card[];
  readonly collection: Pick<CollectionApi, 'registerOwe' | 'clearOwe' | 'settleLoss' | 'settleWin'>;
}

/**
 * Sigue la apuesta de una sala: anota la deuda al empezar, y al acabar la partida deja que el ganador elija las cartas del perdedor y las traspasa
 * (el perdedor las entrega en cuanto se eligen, aunque vuelva más tarde; el ganador las recibe al elegirlas). Cada traspaso ocurre una sola vez por sala.
 */
export function useBetSettlement({ code, playerId, rivalId, gameWinner, catalog, collection }: Options): { readonly settlement: BetSettlement; readonly info: BetInfo | null } {
  const [info, setInfo] = useState<BetInfo | null>(null);
  const [given, setGiven] = useState<Picks | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const api = useRef(collection);
  api.current = collection;

  useEffect(() => watchBetInfo(code, setInfo, () => setError(t('No se pudo leer la apuesta de la sala.'))), [code]);

  const bet: Bet = info?.bet ?? 0;
  const phase = betPhase({ bet, playerId, rivalId, gameWinner, info });
  const settled = info?.settlement ?? null;

  useEffect(() => {
    if (bet > 0) api.current.registerOwe(code);
  }, [bet, code]);

  useEffect(() => {
    if (phase === 'draw') api.current.clearOwe([code]);
  }, [phase, code]);

  useEffect(() => {
    if (phase !== 'done' || settled === null || info === null) return;
    const outcome = betOutcome({ bet, playerId, rivalId, gameWinner, info });
    if (outcome === 'won' && settled.by === playerId) {
      // el ganador solo cobra cartas que el rival puso en juego, sin pasarse de la apuesta
      const won: Picks = rivalId === null ? {} : boundPicks(info.stakes[rivalId] ?? {}, settled.picks, bet);
      if (pickCount(won) > 0) api.current.settleWin(code, won);
      api.current.clearOwe([code]);
    } else if (outcome === 'lost' && rivalId !== null && settled.by === rivalId) {
      // el perdedor solo paga lo que él puso en juego y lo que le cobra su rival, nunca una liquidación de otro origen
      const owed: Picks = boundPicks(info.stakes[playerId] ?? {}, settled.picks, bet);
      if (pickCount(owed) === 0) {
        api.current.clearOwe([code]);
        return;
      }
      const result = api.current.settleLoss(code, owed);
      setGiven((previous) => (previous !== null && Object.keys(previous).length > 0 ? previous : result));
    }
  }, [phase, settled, info, bet, playerId, rivalId, gameWinner, code]);

  const pool = rivalId === null || info === null ? null : (info.stakes[rivalId] ?? null);
  const required = useMemo(() => (pool === null ? 0 : requiredPicks(pool, catalog, bet, false)), [pool, catalog, bet]);

  const submit = useCallback(
    async (picks: Picks): Promise<string | null> => {
      if (pool === null) return t('No se pudo leer la colección de tu rival.');
      const check = validatePicks(pool, catalog, picks, bet, false);
      if (!check.ok) return check.message;
      setWorking(true);
      setError(null);
      try {
        const committed = await writeSettlement(code, playerId, picks);
        return committed ? null : t('Ya se habían elegido las cartas de esta apuesta.');
      } catch (failure) {
        return t('No se pudo enviar la elección: {v1}.', { v1: failure instanceof Error ? failure.message : t('error desconocido') });
      } finally {
        setWorking(false);
      }
    },
    [pool, catalog, bet, code, playerId],
  );

  const settlement: BetSettlement = { bet, phase, pool, required, picks: settled === null ? null : settled.picks, given, working, error, submit };
  return { settlement, info };
}
