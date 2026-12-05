import type { PublicProfile } from './profile.ts';

/** Lo que el perfil y el ranking necesitan del servidor (en el juego es Firebase; en las pruebas, una nube simulada). */
export interface ProfileBackend {
  /** Valor crudo del perfil de la cuenta, o null si aún no tiene nombre. */
  read(uid: string): Promise<unknown>;
  /** Reserva el nombre para la cuenta: `taken` si ya es de otra persona. */
  claim(uid: string, name: string): Promise<'ok' | 'taken'>;
  write(uid: string, profile: PublicProfile): Promise<void>;
  ranking(limit: number): Promise<readonly { readonly uid: string; readonly raw: unknown }[]>;
  /** Los jugadores con al menos `minWins` victorias (los `limit` mejores de ellos), para calcular el puesto de quien no está entre los primeros. */
  rankingFrom?(minWins: number, limit: number): Promise<readonly { readonly uid: string; readonly raw: unknown }[]>;
}

/** El perfil y el ranking en Firebase, que solo se descarga cuando hace falta (con la sesión iniciada). */
export const lazyProfile: ProfileBackend = {
  read: async (uid) => (await import('./profileStore.ts')).readProfile(uid),
  claim: async (uid, name) => (await import('./profileStore.ts')).claimName(uid, name),
  write: async (uid, profile) => (await import('./profileStore.ts')).writeProfile(uid, profile),
  ranking: async (limit) => (await import('./profileStore.ts')).readRanking(limit),
  rankingFrom: async (minWins, limit) => (await import('./profileStore.ts')).readRankingFrom(minWins, limit),
};
