import { deckField, parseCollection, progressFields } from './collection.ts';
import { trimStats } from './stats.ts';
import type { CollectionState, CollectionStorage } from './collection.ts';
import type { Card } from './types.ts';
import { asRecord } from './wire.ts';

/**
 * Colección de una cuenta en Realtime Database, en `users/{uid}`:
 *   owned/{número de Pokédex}  copias de cada carta (nodo estructurado: las reglas de la base de datos lo usan para comprobar lo que se apuesta)
 *   meta                          el resto (garantía, premios online del día, partidas premiadas, deudas, estadísticas, mazo propio, cartas que has tenido y euros gastados) como texto JSON
 *   at                            hora del servidor de la última escritura
 */
export interface CloudWire {
  readonly owned: Readonly<Record<string, number>>;
  readonly meta: string;
  /** Hora del servidor del último sobre abierto. Nodo propio (no va en `meta`) para que las reglas de Firebase puedan vigilarlo. */
  readonly packAt?: number;
}

/** Tamaño máximo de `meta` (las reglas de Firebase lo comprueban igual). */
export const MAX_META_LENGTH = 12000;

const metaOf = (state: CollectionState, stats: CollectionState['stats']): string =>
  JSON.stringify({ pity: state.pity, online: state.online, claimed: state.claimed, ...(state.owes === undefined || state.owes.length === 0 ? {} : { owes: state.owes }), ...(stats === undefined ? {} : { stats }), ...deckField(state), ...progressFields(state) });

/**
 * La colección tal y como se guarda en la nube. Si las estadísticas harían pasarse del tamaño máximo de `meta`, se recortan las cartas menos usadas
 * (las estadísticas son lo único prescindible de `meta`: sin la garantía o las partidas premiadas se perdería lo que importa).
 */
export function toCloud(state: CollectionState): CloudWire {
  let meta = metaOf(state, state.stats);
  for (let keep = 120; meta.length > MAX_META_LENGTH && state.stats !== undefined && keep >= 0; keep -= 20) meta = metaOf(state, trimStats(state.stats, keep));
  return { owned: { ...state.owned }, meta, ...(state.packAt === undefined ? {} : { packAt: state.packAt }) };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Lee lo que hay en `users/{uid}` (el valor crudo de Firebase). Devuelve null si no hay nada o no es fiable: se reutiliza la misma validación que la
 * colección guardada en el navegador (cartas que existen, copias enteras, garantía razonable y posibilidad de armar un mazo).
 */
export function fromCloud(raw: unknown, catalog: readonly Card[]): CollectionState | null {
  if (!isRecord(raw) || typeof raw.meta !== 'string' || raw.meta.length > MAX_META_LENGTH) return null;
  const owned = asRecord(raw.owned);
  if (owned === null) return null;
  let meta: unknown;
  try {
    meta = JSON.parse(raw.meta);
  } catch {
    return null;
  }
  if (!isRecord(meta)) return null;
  return parseCollection(JSON.stringify({ v: 1, owned, pity: meta.pity, online: meta.online, claimed: meta.claimed, owes: meta.owes, stats: meta.stats, decks: meta.decks, activeDeck: meta.activeDeck, deck: meta.deck, seen: meta.seen, spent: meta.spent, coins: meta.coins, packAt: raw.packAt }), catalog);
}

/**
 * Huella estable de una colección, para saber si dos son iguales sin comparar objeto a objeto. No cuenta las cartas que has tenido (`seen`): es un registro que solo crece
 * y que cada dispositivo une al del otro, y que difiera no es motivo para decir que la colección «ha cambiado en otro dispositivo». Tampoco cuenta `packAt`: el servidor
 * lo escribe con su propia hora, y que difiera unos milisegundos de la estimación local no es un cambio de otro dispositivo.
 */
export function fingerprint(state: CollectionState): string {
  const { seen: _seen, packAt: _packAt, ...rest } = state;
  const wire = toCloud(rest);
  const owned = Object.keys(wire.owned).sort((a, b) => Number(a) - Number(b)).map((id) => `${id}:${wire.owned[id]}`).join(',');
  return `${owned}|${wire.meta}`;
}

export type SyncSource = 'cloud' | 'cache' | 'guest' | 'initial';

export interface SyncPlan {
  readonly state: CollectionState;
  readonly source: SyncSource;
  /** Hay que subirla a la nube (no venía de allí). */
  readonly upload: boolean;
}

/**
 * Decide con qué colección se queda una cuenta al conectar: la de la nube si existe; si no (cuenta nueva), la que ya tuviera guardada en este navegador
 * (`cache`), si no la del modo invitado (`guest`, solo si no es la inicial sin tocar) y, si no, la inicial. Lo que no venga de la nube se sube.
 */
export function planInitialSync(input: { readonly cloud: CollectionState | null; readonly cache: CollectionState | null; readonly guest: CollectionState | null; readonly initial: CollectionState }): SyncPlan {
  if (input.cloud !== null) return { state: input.cloud, source: 'cloud', upload: false };
  if (input.cache !== null) return { state: input.cache, source: 'cache', upload: true };
  if (input.guest !== null && fingerprint(input.guest) !== fingerprint(input.initial)) return { state: input.guest, source: 'guest', upload: true };
  return { state: input.initial, source: 'initial', upload: true };
}

/**
 * Almacenamiento con prefijo: la copia local de cada cuenta va en su propia clave, así dos cuentas en el mismo navegador no se mezclan y el modo invitado
 * conserva la suya.
 */
export function scopedStorage(base: CollectionStorage | null, scope: string): CollectionStorage | null {
  if (base === null) return null;
  return {
    getItem: (key) => base.getItem(`${key}:${scope}`),
    setItem: (key, value) => base.setItem(`${key}:${scope}`, value),
  };
}
