import { ABILITY_TYPES, BOARD_COLS, BOARD_ROWS, MAX_PAWNS, PASSES_TO_END } from '../game/types.ts';
import type { AbilityType, Board, Card, Cell, GameState, Offset, PlayerId, PowerChange, PowerChangeKind } from '../game/types.ts';
import { validateCard } from '../game/cards.ts';
import { officialArtworkUrl, pokedexId } from '../game/pokemonCards.ts';
import { toEngine, toSeat } from './seats.ts';
import type { Seat } from './seats.ts';

/*
 * Formato en Firebase. Realtime Database no guarda null, undefined, arrays vacíos ni objetos vacíos, y no se puede fiar de lo que
 * llega (cualquiera con el código de sala puede escribir): por eso cada campo opcional se omite en lugar de ir a null, toda lectura
 * se valida y devuelve null si algo no cuadra. En Firebase los asientos son P1/P2; al leer se traducen a los ids del motor (P1/AI).
 */

const WIRE_VERSION = 1;
const MAX_NAME = 40;
const MAX_TEXT = 200;
const MAX_PATTERN = 24;
const MAX_PATTERN_REACH = 4;
const MAX_CARDS_PER_LIST = 30;
const ID_PATTERN = /^[\w#.-]{1,16}$/;
const TYPE_PATTERN = /^[a-z]{3,10}$/;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isInt = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

/** Lista guardada en Firebase: un array, o un objeto con claves numéricas (así devuelve Firebase los arrays con huecos). */
function listOf(raw: unknown, max: number): unknown[] | null {
  if (raw === undefined) return [];
  if (Array.isArray(raw)) return raw.length <= max ? raw : null;
  if (!isRecord(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length > max || keys.some((key) => !/^\d+$/.test(key))) return null;
  return keys.sort((a, b) => Number(a) - Number(b)).map((key) => raw[key]);
}

export interface WireCard {
  readonly id: string;
  readonly n: string;
  readonly c: number;
  readonly p: number;
  /** Patrón de influencia: «dFila,dCol;dFila,dCol». */
  readonly a: string;
  readonly t?: string;
  readonly ab?: string;
  readonly v?: number;
  readonly d?: string;
  /** Solo en una carta que fue Ditto: el nombre del Pokémon en el que se transformó. */
  readonly cp?: string;
  /** Solo en una carta que fue Ditto: el número de Pokédex del Pokémon en el que se transformó. */
  readonly ci?: string;
}

export function encodeCard(card: Card): WireCard {
  return {
    id: card.id,
    n: card.name,
    c: card.cost,
    p: card.power,
    a: card.influencePattern.map(([dRow, dCol]) => `${dRow},${dCol}`).join(';'),
    ...(card.primaryType === undefined ? {} : { t: card.primaryType }),
    ...(card.ability === undefined ? {} : { ab: card.ability.type, v: card.ability.value }),
    ...(card.description === undefined ? {} : { d: card.description }),
    ...(card.copyOf === undefined ? {} : { cp: card.copyOf }),
    ...(card.copyId === undefined ? {} : { ci: card.copyId }),
  };
}

/** Carta leída de Firebase, o null si no es una carta válida. La ilustración se reconstruye desde el número de Pokédex, nunca se acepta una URL ajena. */
export function decodeCard(raw: unknown): Card | null {
  if (!isRecord(raw)) return null;
  const { id, n, c, p, a, t, ab, v, d, cp, ci } = raw;
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) return null;
  if (typeof n !== 'string' || n.trim() === '' || n.length > MAX_NAME) return null;
  if (typeof a !== 'string' || a.length > MAX_TEXT) return null;
  if (!isInt(c, 1, 3) || !isInt(p, 0, 20)) return null;
  const pattern: Offset[] = [];
  for (const part of a.split(';')) {
    const match = /^(-?\d),(-?\d)$/.exec(part);
    if (match === null) return null;
    const dRow = Number(match[1]);
    const dCol = Number(match[2]);
    if (Math.abs(dRow) > MAX_PATTERN_REACH || Math.abs(dCol) > MAX_PATTERN_REACH) return null;
    pattern.push([dRow, dCol]);
  }
  if (pattern.length > MAX_PATTERN) return null;
  if (t !== undefined && (typeof t !== 'string' || !TYPE_PATTERN.test(t))) return null;
  if (d !== undefined && (typeof d !== 'string' || d.length > MAX_TEXT)) return null;
  if (cp !== undefined && (typeof cp !== 'string' || cp.trim() === '' || cp.length > MAX_NAME)) return null;
  if (ci !== undefined && (typeof ci !== 'string' || !/^\d{1,3}$/.test(ci))) return null;
  let ability: { type: AbilityType; value: number } | undefined;
  if (ab !== undefined || v !== undefined) {
    if (typeof ab !== 'string' || !(ABILITY_TYPES as readonly string[]).includes(ab) || !isInt(v, 1, 10)) return null;
    ability = { type: ab as AbilityType, value: v };
  }
  const art = ci === undefined ? pokedexId({ id }) : Number(ci);
  const card: Card = {
    id,
    name: n,
    cost: c,
    power: p,
    influencePattern: pattern,
    ...(t === undefined ? {} : { primaryType: t }),
    ...(ability === undefined ? {} : { ability }),
    ...(d === undefined ? {} : { description: d }),
    ...(cp === undefined ? {} : { copyOf: cp }),
    ...(ci === undefined ? {} : { copyId: ci }),
    ...(art === null ? {} : { imageUrl: officialArtworkUrl(art) }),
  };
  return validateCard(card).length === 0 ? card : null;
}

export interface WireCell {
  /** Peones. Siempre presente, así una casilla vacía nunca es un objeto vacío (que Firebase no guarda). */
  readonly p: number;
  readonly o?: Seat;
  readonly c?: WireCard;
  readonly b?: number;
}

export function encodeCell(cell: Cell): WireCell {
  return {
    p: cell.pawns,
    ...(cell.owner === null ? {} : { o: toSeat(cell.owner) }),
    ...(cell.card === null ? {} : { c: encodeCard(cell.card) }),
    ...(cell.bonus === undefined || cell.bonus === 0 ? {} : { b: cell.bonus }),
  };
}

export function decodeCell(raw: unknown): Cell | null {
  if (!isRecord(raw) || !isInt(raw.p, 0, MAX_PAWNS)) return null;
  let owner: PlayerId | null = null;
  if (raw.o !== undefined) {
    if (raw.o !== 'P1' && raw.o !== 'P2') return null;
    owner = toEngine(raw.o);
  }
  if (raw.c === undefined) {
    if (raw.b !== undefined || (owner === null && raw.p !== 0)) return null;
    return { owner, pawns: raw.p, card: null };
  }
  const card = decodeCard(raw.c);
  if (card === null || owner === null || raw.p !== 0) return null;
  if (raw.b === undefined) return { owner, pawns: 0, card };
  if (!isInt(raw.b, -20, 20) || raw.b === 0) return null;
  return { owner, pawns: 0, card, bonus: raw.b };
}

export interface MoveEffect {
  readonly kind: PowerChangeKind;
  readonly row: number;
  readonly col: number;
  readonly delta: number;
  readonly name: string;
}

/** Última jugada, para que el rival vea qué pasó (la carta, dónde y sus efectos de habilidad). */
export interface LastMove {
  readonly seat: Seat;
  readonly kind: 'play' | 'pass';
  readonly cardName?: string;
  readonly row?: number;
  readonly col?: number;
  readonly effects: readonly MoveEffect[];
  /** Nombre de la forma a la que evolucionó una carta del tablero con esta jugada. */
  readonly evolvedInto?: string;
}

/** Resume una jugada del motor como `LastMove`. */
export function makeLastMove(player: PlayerId, played: { readonly cardName: string; readonly row: number; readonly col: number } | null, powerChanges: readonly PowerChange[] = [], evolvedInto?: string): LastMove {
  const seat = toSeat(player);
  if (played === null) return { seat, kind: 'pass', effects: [] };
  const effects = powerChanges.map((change): MoveEffect => ({ kind: change.kind, row: change.row, col: change.col, delta: change.delta, name: change.card.name }));
  return { seat, kind: 'play', cardName: played.cardName, row: played.row, col: played.col, effects, ...(evolvedInto === undefined ? {} : { evolvedInto }) };
}

interface WireEffect {
  readonly k: PowerChangeKind;
  readonly r: number;
  readonly c: number;
  readonly d: number;
  readonly n: string;
}

interface WireMove {
  readonly s: Seat;
  readonly k: 'play' | 'pass';
  readonly n?: string;
  readonly r?: number;
  readonly c?: number;
  readonly fx?: readonly WireEffect[];
  /** Forma a la que evolucionó una carta con esta jugada. */
  readonly e?: string;
}

function encodeMove(move: LastMove): WireMove {
  return {
    s: move.seat,
    k: move.kind,
    ...(move.kind === 'pass' ? {} : { n: move.cardName ?? '', r: move.row ?? 0, c: move.col ?? 0 }),
    ...(move.evolvedInto === undefined ? {} : { e: move.evolvedInto }),
    ...(move.effects.length === 0 ? {} : { fx: move.effects.map((effect): WireEffect => ({ k: effect.kind, r: effect.row, c: effect.col, d: effect.delta, n: effect.name })) }),
  };
}

const EFFECT_KINDS: readonly string[] = ['buff', 'debuff', 'destroy'];

function decodeMove(raw: unknown): LastMove | null {
  if (!isRecord(raw)) return null;
  if (raw.s !== 'P1' && raw.s !== 'P2') return null;
  if (raw.k !== 'play' && raw.k !== 'pass') return null;
  const fx = listOf(raw.fx, BOARD_ROWS * BOARD_COLS);
  if (fx === null) return null;
  const effects: MoveEffect[] = [];
  for (const item of fx) {
    if (!isRecord(item) || typeof item.k !== 'string' || !EFFECT_KINDS.includes(item.k)) return null;
    if (!isInt(item.r, 0, BOARD_ROWS - 1) || !isInt(item.c, 0, BOARD_COLS - 1) || !isInt(item.d, -20, 20)) return null;
    if (typeof item.n !== 'string' || item.n.length > MAX_NAME) return null;
    effects.push({ kind: item.k as PowerChangeKind, row: item.r, col: item.c, delta: item.d, name: item.n });
  }
  if (raw.k === 'pass') return { seat: raw.s, kind: 'pass', effects };
  if (typeof raw.n !== 'string' || raw.n.length > MAX_NAME || !isInt(raw.r, 0, BOARD_ROWS - 1) || !isInt(raw.c, 0, BOARD_COLS - 1)) return null;
  return { seat: raw.s, kind: 'play', cardName: raw.n, row: raw.r, col: raw.c, effects, ...(typeof raw.e === 'string' && raw.e.length <= MAX_NAME ? { evolvedInto: raw.e } : {}) };
}

/** `rooms/{código}/publicState`: lo que ven los dos jugadores. No incluye cartas de ninguna mano ni de ningún mazo, solo cuántas hay. */
export interface PublicState {
  readonly v: number;
  readonly turn: number;
  readonly current: Seat;
  readonly passes: number;
  readonly status: 'playing' | 'finished';
  readonly board: readonly (readonly WireCell[])[];
  readonly hands: Readonly<Record<Seat, number>>;
  readonly decks: Readonly<Record<Seat, number>>;
  readonly last?: WireMove;
}

export function encodePublicState(game: GameState, last: LastMove | null): PublicState {
  return {
    v: WIRE_VERSION,
    turn: game.turn,
    current: toSeat(game.current),
    passes: game.consecutivePasses,
    status: game.status,
    board: game.board.map((row) => row.map(encodeCell)),
    hands: { P1: game.hands.P1.length, P2: game.hands.AI.length },
    decks: { P1: game.decks.P1.length, P2: game.decks.AI.length },
    ...(last === null ? {} : { last: encodeMove(last) }),
  };
}

export interface DecodedPublicState {
  readonly board: Board;
  readonly current: PlayerId;
  readonly consecutivePasses: number;
  readonly status: GameState['status'];
  readonly turn: number;
  /** Cartas en la mano y el mazo de cada jugador (ids del motor); del rival solo se conoce la cantidad. */
  readonly handCounts: Readonly<Record<PlayerId, number>>;
  readonly deckCounts: Readonly<Record<PlayerId, number>>;
  readonly last: LastMove | null;
}

function decodeBoard(raw: unknown): Board | null {
  if (!isRecord(raw) && !Array.isArray(raw)) return null;
  const rows: Cell[][] = [];
  for (let row = 0; row < BOARD_ROWS; row++) {
    const rawRow = (raw as Record<number, unknown>)[row];
    if (!isRecord(rawRow) && !Array.isArray(rawRow)) return null;
    const cells: Cell[] = [];
    for (let col = 0; col < BOARD_COLS; col++) {
      const cell = decodeCell((rawRow as Record<number, unknown>)[col]);
      if (cell === null) return null;
      cells.push(cell);
    }
    rows.push(cells);
  }
  return rows;
}

function decodeCounts(raw: unknown): Record<PlayerId, number> | null {
  if (!isRecord(raw) || !isInt(raw.P1, 0, MAX_CARDS_PER_LIST) || !isInt(raw.P2, 0, MAX_CARDS_PER_LIST)) return null;
  return { P1: raw.P1, AI: raw.P2 };
}

/** Lee `publicState`; devuelve null si falta algo o no es válido (versión distinta, tablero roto, números fuera de rango...). */
export function decodePublicState(raw: unknown): DecodedPublicState | null {
  if (!isRecord(raw) || raw.v !== WIRE_VERSION) return null;
  if (raw.current !== 'P1' && raw.current !== 'P2') return null;
  if (raw.status !== 'playing' && raw.status !== 'finished') return null;
  if (!isInt(raw.turn, 0, 10000) || !isInt(raw.passes, 0, PASSES_TO_END)) return null;
  const board = decodeBoard(raw.board);
  const handCounts = decodeCounts(raw.hands);
  const deckCounts = decodeCounts(raw.decks);
  if (board === null || handCounts === null || deckCounts === null) return null;
  let last: LastMove | null = null;
  if (raw.last !== undefined) {
    last = decodeMove(raw.last);
    if (last === null) return null;
  }
  return { board, current: toEngine(raw.current), consecutivePasses: raw.passes, status: raw.status, turn: raw.turn, handCounts, deckCounts, last };
}

/** `rooms/{código}/privateHands/{playerId}`: mano y mazo restante de un jugador. Una lista vacía se omite (Firebase no guarda arrays vacíos). */
export interface PrivateHand {
  readonly hand?: readonly WireCard[];
  readonly deck?: readonly WireCard[];
}

export function encodePrivateHand(hand: readonly Card[], deck: readonly Card[]): PrivateHand {
  return {
    ...(hand.length === 0 ? {} : { hand: hand.map(encodeCard) }),
    ...(deck.length === 0 ? {} : { deck: deck.map(encodeCard) }),
  };
}

function decodeCards(raw: unknown): Card[] | null {
  const list = listOf(raw, MAX_CARDS_PER_LIST);
  if (list === null) return null;
  const cards: Card[] = [];
  for (const item of list) {
    const card = decodeCard(item);
    if (card === null) return null;
    cards.push(card);
  }
  return cards;
}

/** Lee la mano privada. Un nodo ausente es una mano y un mazo vacíos; devuelve null si hay cartas inválidas o repetidas. */
export function decodePrivateHand(raw: unknown): { readonly hand: Card[]; readonly deck: Card[] } | null {
  if (raw === undefined || raw === null) return { hand: [], deck: [] };
  if (!isRecord(raw)) return null;
  const hand = decodeCards(raw.hand);
  const deck = decodeCards(raw.deck);
  if (hand === null || deck === null) return null;
  const ids = [...hand, ...deck].map((card) => card.id);
  if (new Set(ids).size !== ids.length) return null;
  return { hand, deck };
}
