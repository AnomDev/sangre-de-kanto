import { useCallback, useEffect, useRef, useState } from 'react';
import { EMOTE_COOLDOWN_MS, createEmoteReceiver, emoteById } from './emotes.ts';
import type { Emote } from './emotes.ts';
import { sendEmote, watchEmote } from './rooms.ts';

export interface EmoteChannel {
  /** Último mensaje rápido del rival mientras sigue a la vista (null cuando caduca). */
  readonly incoming: Emote | null;
  /** Lo último que envié yo, mientras sigue a la vista. */
  readonly sent: Emote | null;
  /** Hay que esperar un poco antes de enviar otro. */
  readonly cooling: boolean;
  /** Se produjo un fallo al enviar el último mensaje. */
  readonly failed: boolean;
  readonly send: (id: string) => void;
}

/**
 * Mensajes rápidos entre los dos jugadores de una sala. El emote que el rival ya había enviado antes de entrar (o de recargar) se toma como
 * punto de partida y no se muestra: solo se enseñan los que llegan después.
 */
export function useEmotes(code: string, playerId: string, rivalId: string | null): EmoteChannel {
  const [incoming, setIncoming] = useState<Emote | null>(null);
  const [sent, setSent] = useState<Emote | null>(null);
  const [cooling, setCooling] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastSent = useRef(0);
  const sentTimer = useRef<number | undefined>(undefined);
  const coolTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (rivalId === null) return undefined;
    const receive = createEmoteReceiver();
    let timer: number | undefined;
    const stop = watchEmote(
      code,
      rivalId,
      (signal) => {
        const emote = receive(signal);
        if (emote === null) return;
        setIncoming(emote);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => setIncoming(null), emote.showMs);
      },
      () => undefined,
    );
    return () => {
      stop();
      window.clearTimeout(timer);
      setIncoming(null);
    };
  }, [code, rivalId]);

  useEffect(
    () => () => {
      window.clearTimeout(sentTimer.current);
      window.clearTimeout(coolTimer.current);
    },
    [],
  );

  const send = useCallback(
    (id: string) => {
      const emote = emoteById(id);
      const now = Date.now();
      if (emote === null || now - lastSent.current < EMOTE_COOLDOWN_MS) return;
      lastSent.current = now;
      setCooling(true);
      window.clearTimeout(coolTimer.current);
      coolTimer.current = window.setTimeout(() => setCooling(false), EMOTE_COOLDOWN_MS);
      setFailed(false);
      setSent(emote);
      window.clearTimeout(sentTimer.current);
      sentTimer.current = window.setTimeout(() => setSent(null), 2000);
      sendEmote(code, playerId, id).catch(() => {
        setFailed(true);
        setSent(null);
      });
    },
    [code, playerId],
  );

  return { incoming, sent, cooling, failed, send };
}
