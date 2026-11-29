import { useEffect, useRef, useState } from 'react';
import type { ClaimRequest, GameMode, Reward } from '../game/collection.ts';
import type { MatchSummary } from '../game/stats.ts';
import type { PlayerId } from '../game/types.ts';

/**
 * Cuando una partida termina, reclama su premio una sola vez y lo devuelve para enseñarlo en el resumen final.
 * `gameKey` identifica la partida (una nueva clave = otra partida): la misma clave nunca se reclama dos veces.
 * `winner` es el de la vista del jugador: 'P1' es él mismo. `summary` (marcador, cartas jugadas y evoluciones) alimenta las estadísticas: se lee en el momento
 * de reclamar, así que su valor al terminar la partida es el que cuenta.
 */
export function useDropReward(winner: PlayerId | 'draw' | null, gameKey: string, mode: GameMode, claim: (request: ClaimRequest) => Reward | null, summary?: MatchSummary): Reward | null {
  const [reward, setReward] = useState<Reward | null>(null);
  const claimedKey = useRef<string | null>(null);
  const latest = useRef(summary);
  latest.current = summary;

  useEffect(() => {
    if (winner === null) {
      setReward(null);
      return;
    }
    if (claimedKey.current === gameKey) return;
    claimedKey.current = gameKey;
    const match = latest.current;
    setReward(claim({ key: gameKey, mode, outcome: winner === 'P1' ? 'win' : winner === 'draw' ? 'draw' : 'loss', ...(match === undefined ? {} : { match }) }));
  }, [winner, gameKey, mode, claim]);

  return reward;
}
