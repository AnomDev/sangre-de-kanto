import { isBet } from '../game/bets.ts';
import type { Bet } from '../game/bets.ts';
import { isValidRoomCode } from './roomCode.ts';

/** Una invitación más antigua que esto se ignora: la sala ya no estará esperando. */
export const INVITE_MAX_AGE_MS = 5 * 60 * 1000;

const UID_PATTERN = /^[A-Za-z0-9_-]{6,128}$/;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Una invitación a una sala, tal y como llega de Firebase (el nombre de quien invita se busca aparte, en su perfil). */
export interface RawInvite {
  readonly fromUid: string;
  readonly code: string;
  readonly bet: Bet;
  /** Cuándo se envió (milisegundos). */
  readonly at: number;
}

/** Las cuentas de un nodo `{ uid: marca de tiempo }` (amigos o solicitudes): ignora lo que no sea una cuenta con marca de tiempo. */
export function parseUidSet(raw: unknown): string[] {
  if (!isRecord(raw)) return [];
  return Object.entries(raw)
    .filter(([uid, value]) => UID_PATTERN.test(uid) && typeof value === 'number')
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .map(([uid]) => uid);
}

/** La respuesta «espera» de un amigo a tu invitación, tal y como llega de Firebase (el nombre se busca aparte, en su perfil). */
export interface RawReply {
  readonly fromUid: string;
  /** Cuándo la envió (milisegundos). */
  readonly at: number;
}

/** Las respuestas vigentes de `inviteReplies/{yo}`: ignora las mal formadas, las caducadas y las que no vienen de un amigo. Las más nuevas, primero. */
export function parseReplies(raw: unknown, now: number, friendUids: ReadonlySet<string>): RawReply[] {
  if (!isRecord(raw)) return [];
  const replies: RawReply[] = [];
  for (const [fromUid, value] of Object.entries(raw)) {
    if (!UID_PATTERN.test(fromUid) || !friendUids.has(fromUid) || !isRecord(value)) continue;
    const { kind, at } = value;
    if (kind !== 'wait' || typeof at !== 'number' || !Number.isFinite(at)) continue;
    if (now - at > INVITE_MAX_AGE_MS || at - now > INVITE_MAX_AGE_MS) continue;
    replies.push({ fromUid, at });
  }
  return replies.sort((a, b) => b.at - a.at);
}

/** Si una cuenta tiene el juego abierto y cuándo fue la última vez que lo tuvo (milisegundos; null si no hay dato). */
export interface Presence {
  readonly online: boolean;
  readonly at: number | null;
}

/** Lee `presence/{uid}`: null si no hay nada (el amigo no ha abierto nunca una versión con presencia) o no es fiable. */
export function parsePresence(raw: unknown): Presence | null {
  if (!isRecord(raw) || typeof raw.online !== 'boolean') return null;
  const at = typeof raw.at === 'number' && Number.isFinite(raw.at) && raw.at > 0 ? raw.at : null;
  return { online: raw.online, at };
}

/** Fecha y hora de la última conexión como DD/MM/YYYY HH:MM (hora local). */
export function formatLastSeen(at: number): string {
  const date = new Date(at);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Las invitaciones vigentes de `invites/{yo}`: ignora las mal formadas, las caducadas y las que vienen de alguien que no es amigo. Las más nuevas, primero. */
export function parseInvites(raw: unknown, now: number, friendUids: ReadonlySet<string>): RawInvite[] {
  if (!isRecord(raw)) return [];
  const invites: RawInvite[] = [];
  for (const [fromUid, value] of Object.entries(raw)) {
    if (!UID_PATTERN.test(fromUid) || !friendUids.has(fromUid) || !isRecord(value)) continue;
    const { code, bet, at } = value;
    if (typeof code !== 'string' || !isValidRoomCode(code) || !isBet(bet) || typeof at !== 'number' || !Number.isFinite(at)) continue;
    if (now - at > INVITE_MAX_AGE_MS || at - now > INVITE_MAX_AGE_MS) continue;
    invites.push({ fromUid, code, bet, at });
  }
  return invites.sort((a, b) => b.at - a.at);
}
