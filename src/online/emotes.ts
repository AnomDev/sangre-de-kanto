import { t } from '../i18n/index.ts';
export interface Emote {
  readonly id: string;
  readonly glyph: string;
  /** Texto corto que se ve en el panel y en el aviso del rival. */
  readonly label: string;
  /** Milisegundos que el aviso permanece en pantalla. */
  readonly showMs: number;
}

/** Lista cerrada de mensajes rápidos. Las reglas de la base de datos (`database.rules.json`, nodo `emotes`) validan exactamente estos ids. */
export const EMOTES: readonly Emote[] = [
  { id: 'hi', glyph: '👋', get label() { return t('¡Hola!'); }, showMs: 3000 },
  { id: 'laugh', glyph: '😂', get label() { return t('Jajaja'); }, showMs: 3000 },
  { id: 'nice', glyph: '👏', get label() { return t('¡Buena jugada!'); }, showMs: 3000 },
  { id: 'think', glyph: '🤔', get label() { return t('Pensando…'); }, showMs: 3000 },
  { id: 'sad', glyph: '😢', get label() { return t('Qué pena'); }, showMs: 3000 },
  { id: 'fear', glyph: '😱', get label() { return t('¡Ay!'); }, showMs: 3000 },
  { id: 'no', glyph: '🚫', get label() { return t('Ni hablar'); }, showMs: 3000 },
  { id: 'stuck', glyph: '🆘', get label() { return t('Se me ha bloqueado la partida'); }, showMs: 8000 },
];

/** Tiempo mínimo entre dos mensajes del mismo jugador (también lo exigen las reglas de la base de datos, con un margen menor). */
export const EMOTE_COOLDOWN_MS = 1500;

export const emoteById = (id: string): Emote | null => EMOTES.find((emote) => emote.id === id) ?? null;

/** Un mensaje rápido recibido: qué emote es y la marca de tiempo del servidor (distingue dos mensajes iguales seguidos). */
export interface EmoteSignal {
  readonly emote: Emote;
  readonly at: number;
}

/**
 * Filtro de lo que llega de la escucha del emote del rival. La primera lectura solo fija el punto de partida (lo que mandó antes de que entraras o
 * recargaras no se vuelve a enseñar); después devuelve el emote solo si es más nuevo que el último visto, así una relectura tras reconectar no repite nada.
 */
export function createEmoteReceiver(): (signal: EmoteSignal | null) => Emote | null {
  let started = false;
  let last: number | null = null;
  return (signal) => {
    if (!started) {
      started = true;
      last = signal === null ? null : signal.at;
      return null;
    }
    if (signal === null || (last !== null && signal.at <= last)) return null;
    last = signal.at;
    return signal.emote;
  };
}

/** Lee el nodo del emote de un jugador. Null si no existe o no es válido. */
export function parseEmote(value: unknown): EmoteSignal | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, at } = value as { id?: unknown; at?: unknown };
  if (typeof id !== 'string' || typeof at !== 'number' || !Number.isFinite(at)) return null;
  const emote = emoteById(id);
  return emote === null ? null : { emote, at };
}
