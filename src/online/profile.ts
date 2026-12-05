import { isTestAccount, seenCount } from '../game/collection.ts';
import type { CollectionState } from '../game/collection.ts';
import { POKEDEX_SIZE } from '../game/pokemonCards.ts';
import { percent } from '../game/stats.ts';
import { t } from '../i18n/index.ts';

export const NAME_MIN = 3;
export const NAME_MAX = 16;

/** Letras sin tildes, números, guion y guion bajo: lo que admiten a la vez las reglas de Firebase y las claves del índice de nombres. */
export const NAME_PATTERN = /^[A-Za-z0-9_-]{3,16}$/;

export type NameCheck = { readonly ok: true; readonly name: string } | { readonly ok: false; readonly message: string };

/** Comprueba un nombre de entrenador (se ignoran los espacios de los extremos). */
export function checkName(input: string): NameCheck {
  const name = input.trim();
  if (name === '') return { ok: false, message: t('Escribe un nombre.') };
  if (name.length < NAME_MIN) return { ok: false, message: t('El nombre debe tener al menos {min} caracteres.', { min: NAME_MIN }) };
  if (name.length > NAME_MAX) return { ok: false, message: t('El nombre puede tener como máximo {max} caracteres.', { max: NAME_MAX }) };
  if (!NAME_PATTERN.test(name)) return { ok: false, message: t('Usa solo letras sin tildes, números, guion (-) y guion bajo (_), sin espacios.') };
  return { ok: true, name };
}

/** Clave del nombre en el índice (`names/{clave}`): sin distinguir mayúsculas, así «Ash» y «ash» son el mismo nombre. */
export const nameKey = (name: string): string => name.toLowerCase();

/** Lo que cada jugador publica de sí mismo para el ranking. */
export interface PublicProfile {
  readonly name: string;
  readonly wins: number;
  readonly draws: number;
  readonly losses: number;
  /** Cartas distintas que ha tenido alguna vez. */
  readonly dex: number;
  /** Euros gastados en la tienda de trueque. */
  readonly spent: number;
}

/** Tope de cada cifra del perfil (las reglas de Firebase lo comprueban igual). */
export const PROFILE_MAX = 100_000_000;

/** El perfil público de un jugador a partir de su nombre y su colección. */
export function buildProfile(name: string, state: CollectionState): PublicProfile {
  const stats = state.stats;
  return {
    name,
    wins: stats?.wins ?? 0,
    draws: stats?.draws ?? 0,
    losses: stats?.losses ?? 0,
    dex: seenCount(state),
    spent: state.spent ?? 0,
  };
}

/** Huella de un perfil para saber si hay algo nuevo que publicar. */
export const profileKey = (profile: PublicProfile): string => `${profile.name}|${profile.wins}|${profile.draws}|${profile.losses}|${profile.dex}|${profile.spent}`;

/** Partidas jugadas en total (victorias, empates y derrotas). */
export const gamesPlayed = (profile: Pick<PublicProfile, 'wins' | 'draws' | 'losses'>): number => profile.wins + profile.draws + profile.losses;

/** Porcentaje de victorias sobre las partidas jugadas en total, con un decimal. Null si todavía no ha jugado ninguna. */
export const winRate = (profile: Pick<PublicProfile, 'wins' | 'draws' | 'losses'>): number | null => percent(profile.wins, gamesPlayed(profile));

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= PROFILE_MAX;

/** Lee un perfil que viene de Firebase. Devuelve null si falta algo o no es fiable. */
export function parseProfile(raw: unknown): PublicProfile | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const { name, wins, draws, losses, dex, spent } = record;
  if (typeof name !== 'string' || !NAME_PATTERN.test(name)) return null;
  if (!isCount(wins) || !isCount(draws) || !isCount(losses) || !isCount(dex) || !isCount(spent)) return null;
  // la Pokédex no puede tener más cartas distintas que las que existen: un perfil con más es inventado y no sale en el ranking
  if (dex > POKEDEX_SIZE) return null;
  return { name, wins, draws, losses, dex, spent };
}

export interface RankRow extends PublicProfile {
  readonly uid: string;
  /** 1 es el mejor. */
  readonly position: number;
}

/**
 * Ordena a los jugadores para el ranking: más victorias primero; a igualdad, menos derrotas, más empates, más cartas en la Pokédex y, por último, el nombre
 * (así el orden es siempre el mismo). Los perfiles que no son fiables se descartan, igual que el de la cuenta de pruebas, que no sale en el ranking.
 */
export function rankProfiles(entries: readonly { readonly uid: string; readonly raw: unknown }[]): RankRow[] {
  const profiles: { readonly uid: string; readonly profile: PublicProfile }[] = [];
  for (const entry of entries) {
    const profile = parseProfile(entry.raw);
    if (profile !== null && !isTestAccount(profile.name)) profiles.push({ uid: entry.uid, profile });
  }
  profiles.sort((a, b) => b.profile.wins - a.profile.wins || a.profile.losses - b.profile.losses || b.profile.draws - a.profile.draws || b.profile.dex - a.profile.dex || a.profile.name.localeCompare(b.profile.name, 'en'));
  return profiles.map(({ uid, profile }, index) => ({ ...profile, uid, position: index + 1 }));
}
