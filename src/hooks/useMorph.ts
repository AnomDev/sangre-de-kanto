import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { officialArtworkUrl } from '../game/pokemonCards.ts';
import type { Card } from '../game/types.ts';
import { useMediaQuery } from './useMediaQuery.ts';

/** Duración de la transformación (la misma que `morph-flicker` y `morph-reveal` en `index.css`). */
export const MORPH_MS = 1500;
/** Lo que se tolera entre que la carta cambia y el tablero marca la casilla como «recién jugada» (en el modo online llegan en dos pasos seguidos). */
const MARK_WINDOW_MS = 1000;
const DITTO_ID = '132';

/** Cómo se veía Ditto antes de transformarse en `copy`: la misma carta con su nombre, su ilustración y sin rastro de la copia. */
export function dittoLook(copy: Card): Card {
  const { copyOf: _copyOf, copyId: _copyId, ...rest } = copy;
  return { ...rest, id: DITTO_ID, name: 'Ditto', imageUrl: officialArtworkUrl(DITTO_ID) };
}

/**
 * La carta que se está dejando atrás en una casilla, mientras dura la animación de cambio, o null. Hay dos casos: un Ditto que acaba de salir
 * transformado en otra carta (se muestra Ditto) y una carta que acaba de evolucionar (se muestra su forma anterior). Solo se anima lo que acaba de
 * pasar en esta casilla (`recent`), nunca una carta que ya estaba al abrir la partida. Con «reducir movimiento» no se anima nada.
 */
export function useMorphFrom(card: Card | null, recent: boolean): Card | null {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const previous = useRef<Card | null>(card);
  const pending = useRef<{ readonly source: Card; readonly at: number } | null>(null);
  const [from, setFrom] = useState<Card | null>(null);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = card;
    if (card === null || reduced) return;
    let source: Card | null = null;
    if (before === null && card.copyId !== undefined) source = dittoLook(card);
    else if (before !== null && before.id !== card.id) source = before;
    if (source === null) return;
    if (recent) setFrom(source);
    else pending.current = { source, at: Date.now() };
  }, [card, recent, reduced]);

  useLayoutEffect(() => {
    const waiting = pending.current;
    if (!recent || waiting === null) return;
    pending.current = null;
    if (Date.now() - waiting.at <= MARK_WINDOW_MS) setFrom(waiting.source);
  }, [recent]);

  useEffect(() => {
    if (from === null) return undefined;
    const timer = window.setTimeout(() => setFrom(null), MORPH_MS + 150);
    return () => window.clearTimeout(timer);
  }, [from]);

  return from;
}
