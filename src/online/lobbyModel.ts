import { isBet } from '../game/bets.ts';
import type { Bet, Owned, Picks } from '../game/bets.ts';
import { asRecord } from '../game/wire.ts';
import { sanitizeName } from './identity.ts';
import { isValidRoomCode } from './roomCode.ts';
import { t } from '../i18n/index.ts';

/** Largo máximo del nombre de una sala (el nombre del entrenador sigue en 20). */
export const ROOM_NAME_MAX = 30;
/** Una sala del lobby más antigua que esto se oculta aunque siga escrita (el servidor la borra al desconectarse su creador). */
export const LOBBY_MAX_AGE_MS = 2 * 60 * 60 * 1000;
export const LOBBY_MAX_ROOMS = 50;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Nombre de sala apto para mostrarse: sin caracteres de control ni < >, espacios normalizados y como mucho `ROOM_NAME_MAX` caracteres. */
export function sanitizeRoomName(raw: string): string {
  const clean = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(clean).slice(0, ROOM_NAME_MAX).join('').trim();
}

/** Nombre con el que se anuncia la sala: el elegido o, si no hay, «Sala de <entrenador>» / «Sala sin nombre». */
export function roomTitle(name: string, hostName: string): string {
  const own = sanitizeRoomName(name);
  if (own !== '') return own;
  const host = sanitizeName(hostName);
  return host === '' ? t('Sala sin nombre') : t('Sala de {host}', { host: host });
}

/** Una sala abierta tal y como se enseña en el lobby público. */
export interface LobbyEntry {
  readonly code: string;
  readonly name: string;
  readonly hostId: string;
  readonly hostName: string;
  readonly bet: Bet;
  /** Cuándo se abrió (milisegundos). */
  readonly at: number;
}

/** Lo que se escribe en `lobby/{código}` al abrir una sala. `at` es el `serverTimestamp()` de Firebase. */
export function buildLobbyWire(hostId: string, hostName: string, name: string, bet: Bet, at: number | object): Record<string, unknown> {
  const host = sanitizeName(hostName);
  return { name: roomTitle(name, hostName), hostId, ...(host === '' ? {} : { hostName: host }), bet, at };
}

/**
 * Interpreta `lobby` tal y como lo devuelve Firebase: ignora las entradas mal formadas o antiguas, las propias (`ownId`) si se indica,
 * ordena de la más nueva a la más antigua y se queda con las `LOBBY_MAX_ROOMS` primeras.
 */
export function parseLobby(raw: unknown, now: number, ownId?: string): LobbyEntry[] {
  if (!isRecord(raw)) return [];
  const entries: LobbyEntry[] = [];
  for (const [code, value] of Object.entries(raw)) {
    if (!isValidRoomCode(code) || !isRecord(value)) continue;
    const { name, hostId, hostName, bet, at } = value;
    if (typeof hostId !== 'string' || hostId === '' || (ownId !== undefined && hostId === ownId)) continue;
    if (!isBet(bet) || typeof at !== 'number' || !Number.isFinite(at)) continue;
    if (now - at > LOBBY_MAX_AGE_MS || at - now > LOBBY_MAX_AGE_MS) continue;
    const title = sanitizeRoomName(typeof name === 'string' ? name : '');
    const host = sanitizeName(typeof hostName === 'string' ? hostName : '');
    entries.push({ code, name: title === '' ? roomTitle('', host) : title, hostId, hostName: host, bet, at });
  }
  return entries.sort((a, b) => b.at - a.at).slice(0, LOBBY_MAX_ROOMS);
}

/** Lo que una sala dice sobre su apuesta y su liquidación (todo opcional: las salas sin apuesta no lo tienen). */
export interface BetInfo {
  readonly name: string;
  readonly bet: Bet;
  /** Colección que cada jugador puso en juego al entrar (id de jugador -> número de Pokédex -> copias). */
  readonly stakes: Readonly<Record<string, Owned>>;
  /** Cartas que el ganador eligió del perdedor, y quién las eligió. Null mientras no haya elegido. */
  readonly settlement: { readonly by: string; readonly picks: Picks } | null;
  /** Jugador que abandonó la partida (o al que se le reclamó la victoria). */
  readonly forfeit: string | null;
  readonly status: string;
}

function counts(value: unknown, max: number): Record<string, number> {
  const result: Record<string, number> = {};
  const record = asRecord(value);
  if (record === null) return result;
  for (const [id, count] of Object.entries(record)) {
    if (/^\d{1,3}$/.test(id) && typeof count === 'number' && Number.isInteger(count) && count >= 1 && count <= max) result[id] = count;
  }
  return result;
}

/** Interpreta el valor crudo de `rooms/{código}`. Null si no es una sala. */
export function parseBetInfo(raw: unknown): BetInfo | null {
  if (!isRecord(raw)) return null;
  const stakes: Record<string, Owned> = {};
  if (isRecord(raw.stakes)) for (const [playerId, value] of Object.entries(raw.stakes)) stakes[playerId] = counts(value, 99);
  let settlement: BetInfo['settlement'] = null;
  if (isRecord(raw.settlement) && typeof raw.settlement.by === 'string') {
    const picks = counts(raw.settlement.picks, 5);
    if (Object.keys(picks).length > 0) settlement = { by: raw.settlement.by, picks };
  }
  return {
    name: sanitizeRoomName(typeof raw.roomName === 'string' ? raw.roomName : ''),
    bet: isBet(raw.bet) ? raw.bet : 0,
    stakes,
    settlement,
    forfeit: typeof raw.forfeit === 'string' && raw.forfeit !== '' ? raw.forfeit : null,
    status: typeof raw.status === 'string' ? raw.status : '',
  };
}
