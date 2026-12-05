import { parseProfile, rankProfiles } from './profile.ts';
import type { RankRow } from './profile.ts';
import { isTestAccount } from '../game/collection.ts';
import type { ProfileBackend } from './lazyProfile.ts';

/** Cuántos jugadores se enseñan. */
export const RANKING_LIMIT = 100;

/**
 * Hasta cuántos jugadores se leen para calcular el puesto de alguien que no está entre los primeros. Firebase no sabe contar posiciones, así que hay que leer a todos
 * los que tienen más victorias (o las mismas): con este tope, un puesto más allá de él se enseña sin número exacto en lugar de descargar toda la base de datos.
 */
export const POSITION_SCAN_LIMIT = 2000;

export interface RankingView {
  /** Las filas que se enseñan, en orden (como mucho `RANKING_LIMIT`). */
  readonly rows: readonly RankRow[];
  /** La fila de quien mira cuando no está entre los primeros y ocupa el último hueco de la lista (null = no hace falta). */
  readonly mine: { readonly uid: string; readonly exact: boolean } | null;
}

/**
 * Lo que enseña el ranking: los primeros `RANKING_LIMIT` y, si quien mira no está entre ellos (por ejemplo, va por el puesto 203), sus propios datos en el último hueco,
 * con su puesto real: salen los 99 primeros y él. Si no se puede saber su puesto exacto (hay más de `POSITION_SCAN_LIMIT` por delante) se le enseña igualmente, marcado como no exacto.
 * Cualquier fallo al buscarlo se ignora: lo principal es la lista.
 */
export async function loadRankingView(backend: ProfileBackend, uid: string | null, myName: string | null, limit: number = RANKING_LIMIT, scan: number = POSITION_SCAN_LIMIT): Promise<RankingView> {
  const top = rankProfiles(await backend.ranking(limit + 1)).slice(0, limit);
  if (uid === null || myName === null || isTestAccount(myName) || top.some((row) => row.uid === uid) || backend.rankingFrom === undefined) return { rows: top, mine: null };
  try {
    const profile = parseProfile(await backend.read(uid));
    if (profile === null || isTestAccount(profile.name)) return { rows: top, mine: null };
    const around = rankProfiles(await backend.rankingFrom(profile.wins, scan));
    const found = around.find((row) => row.uid === uid);
    const exact = found !== undefined;
    const me: RankRow = found ?? { ...profile, uid, position: Math.max(limit + 1, around.length + 1) };
    if (me.position <= limit) return { rows: top, mine: null };
    return { rows: [...top.slice(0, limit - 1), me], mine: { uid, exact } };
  } catch {
    return { rows: top, mine: null };
  }
}
