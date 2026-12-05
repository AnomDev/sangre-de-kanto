import { BOARD_COLS, BOARD_ROWS, INITIAL_HAND_SIZE, MAX_PAWNS, PASSES_TO_END, PLAYERS } from './types.ts';
import type {
  ActionResult,
  Board,
  Card,
  Cell,
  CellChange,
  EngineErrorCode,
  Evolution,
  GameOptions,
  GameState,
  MatchOptions,
  Move,
  PlayerId,
  Position,
  PowerChange,
  PreviewResult,
  RowScore,
  Score,
} from './types.ts';
import { CARD_LIBRARY, validateCard } from './cards.ts';
import { shuffle } from './deck.ts';
import { typeBreakdown } from './elements.ts';
import { allowedEvolutions, canEvolveOnto, evolutionOptions, evolveCard, isEvolutionOf } from './evolution.ts';
import { pokedexId } from './pokemonCards.ts';
import { t } from '../i18n/index.ts';

export const ERROR_MESSAGES: Readonly<Record<EngineErrorCode, string>> = {
  get GAME_OVER() { return t('La partida ya ha terminado.'); },
  get CARD_NOT_IN_HAND() { return t('Esa carta no está en tu mano.'); },
  get OUT_OF_BOUNDS() { return t('La casilla está fuera del tablero.'); },
  get CELL_OCCUPIED() { return t('Esa casilla ya tiene una carta. Solo puedes jugar encima una copia del mismo Pokémon, si es tuya y puede evolucionar.'); },
  get NOT_OWNER() { return t('Solo puedes jugar en casillas que controlas.'); },
  get NOT_ENOUGH_PAWNS() { return t('La casilla no tiene Pokéballs suficientes para el coste de la carta.'); },
  get INVALID_COPY() { return t('Ditto solo puede transformarse en una carta de su misma fila.'); },
  get INVALID_EVOLUTION() { return t('Ese Pokémon no puede evolucionar a esa forma.'); },
  get EVOLUTION_BLOCKED() { return t('No puede evolucionar: falta una carta del tipo de su evolución en su fila.'); },
};

export function otherPlayer(player: PlayerId): PlayerId {
  return player === 'P1' ? 'AI' : 'P1';
}

export function isInBounds(row: number, col: number): boolean {
  return Number.isInteger(row) && Number.isInteger(col) && row >= 0 && row < BOARD_ROWS && col >= 0 && col < BOARD_COLS;
}

export function createBoard(): Board {
  return Array.from({ length: BOARD_ROWS }, () =>
    Array.from({ length: BOARD_COLS }, (_, col): Cell => {
      const owner: PlayerId | null = col === 0 ? 'P1' : col === BOARD_COLS - 1 ? 'AI' : null;
      return { owner, pawns: owner === null ? 0 : 1, card: null };
    }),
  );
}

/** Crea una partida sin mazos de robo: cada jugador juega la mano que se le da (por defecto, el mazo completo). */
export function createGame(options: GameOptions = {}): GameState {
  const hands: Record<PlayerId, readonly Card[]> = {
    P1: options.hands?.P1 ?? CARD_LIBRARY,
    AI: options.hands?.AI ?? CARD_LIBRARY,
  };
  for (const player of PLAYERS) assertValidCards(hands[player], `la mano de ${player}`);
  return {
    board: createBoard(),
    hands: { P1: [...hands.P1], AI: [...hands.AI] },
    decks: { P1: [], AI: [] },
    current: options.firstPlayer ?? 'P1',
    consecutivePasses: 0,
    status: 'playing',
    turn: 0,
  };
}

function assertValidCards(cards: readonly Card[], where: string): void {
  const ids = new Set<string>();
  for (const card of cards) {
    const problems = validateCard(card);
    if (problems.length > 0) throw new Error(`Carta inválida "${card.id}" en ${where}: ${problems.join('; ')}`);
    if (ids.has(card.id)) throw new Error(`Carta repetida "${card.id}" en ${where}`);
    ids.add(card.id);
  }
}

/** Roba la primera carta del mazo del jugador. Si el mazo está vacío no cambia nada. */
function drawCard(state: GameState, player: PlayerId): { state: GameState; drawn: Card | null } {
  const [drawn, ...rest] = state.decks[player];
  if (drawn === undefined) return { state, drawn: null };
  return {
    drawn,
    state: {
      ...state,
      hands: { ...state.hands, [player]: [...state.hands[player], drawn] },
      decks: { ...state.decks, [player]: rest },
    },
  };
}

/**
 * Crea una partida completa: cada jugador recibe su propia copia barajada del mazo, empieza con
 * `handSize` cartas en mano (5 por defecto) y roba una carta al inicio de cada uno de sus turnos,
 * incluido el primero.
 */
export function createMatch(options: MatchOptions = {}): GameState {
  const fallback = options.deck ?? CARD_LIBRARY;
  const handSize = options.handSize ?? INITIAL_HAND_SIZE;
  if (!Number.isInteger(handSize) || handSize < 0) throw new Error(`Tamaño de mano inválido: ${String(handSize)}`);
  const source: Record<PlayerId, readonly Card[]> = { P1: options.decks?.P1 ?? fallback, AI: options.decks?.AI ?? fallback };
  for (const player of PLAYERS) assertValidCards(source[player], `el mazo de ${player}`);
  const decks: Record<PlayerId, readonly Card[]> = { P1: shuffle(source.P1, options.rng), AI: shuffle(source.AI, options.rng) };
  const hands: Record<PlayerId, readonly Card[]> = { P1: decks.P1.slice(0, handSize), AI: decks.AI.slice(0, handSize) };
  const base: GameState = {
    board: createBoard(),
    hands,
    decks: { P1: decks.P1.slice(handSize), AI: decks.AI.slice(handSize) },
    current: options.firstPlayer ?? 'P1',
    consecutivePasses: 0,
    status: 'playing',
    turn: 0,
  };
  return drawCard(base, base.current).state;
}

/**
 * Casillas del tablero a las que llega el patrón de una carta jugada en (row, col).
 * Para la IA el patrón se espeja horizontalmente. Las casillas fuera del tablero se descartan.
 */
export function getInfluenceCells(pattern: Card['influencePattern'], row: number, col: number, player: PlayerId): Position[] {
  const cells: Position[] = [];
  for (const [dRow, dCol] of pattern) {
    const targetRow = row + dRow;
    const targetCol = col + (player === 'AI' ? -dCol : dCol);
    if (isInBounds(targetRow, targetCol)) cells.push({ row: targetRow, col: targetCol });
  }
  return cells;
}

/**
 * Aplica la influencia de `card` jugada por `player` en (row, col) sobre un tablero que ya contiene la carta.
 * Las casillas ocupadas por una carta no cambian nunca.
 */
function resolveInfluence(board: Board, card: Card, row: number, col: number, player: PlayerId): { board: Board; changes: CellChange[] } {
  const next: Cell[][] = board.map((cells) => cells.slice());
  const changes: CellChange[] = [];
  for (const target of getInfluenceCells(card.influencePattern, row, col, player)) {
    const before = next[target.row][target.col];
    if (before.card !== null) continue;
    let after: Cell;
    if (before.owner === null) {
      after = { owner: player, pawns: 1, card: null };
    } else if (before.owner === player) {
      if (before.pawns >= MAX_PAWNS) continue;
      after = { owner: player, pawns: before.pawns + 1, card: null };
    } else {
      after = { owner: player, pawns: before.pawns, card: null };
    }
    next[target.row][target.col] = after;
    changes.push({ row: target.row, col: target.col, before, after });
  }
  return { board: next, changes };
}

/** Poder efectivo de una casilla: el poder base de su carta más el modificador acumulado por habilidades. */
export function cellPower(cell: Cell): number {
  return cell.card === null ? 0 : cell.card.power + (cell.bonus ?? 0);
}

/** Filas que hay que ir perdiendo al jugar una carta RESET (Arceus) para que salte el reseteo. Una fila vacía o empatada no cuenta como perdida. */
export const RESET_LOST_ROWS = 1;
/** Poder con el que queda una carta RESET (Arceus) cuando salta el reseteo. */
export const RESET_POWER = 4;

interface AbilityResult {
  readonly board: Board;
  readonly powerChanges: PowerChange[];
}

/**
 * Ejecuta la habilidad `onPlay` de `card` (ya colocada en row, col) sobre las cartas del tablero.
 * Una carta cuyo poder efectivo llega a 0 o menos se destruye (casi siempre una rival; con BACKLASH, una tuya): sale del tablero y su casilla
 * vuelve a su dueño con 1 peón.
 */
function applyAbility(board: Board, card: Card, row: number, col: number, player: PlayerId): AbilityResult {
  const ability = card.ability;
  if (ability === undefined || ability.type === 'TRANSFORM') return { board, powerChanges: [] };
  const next: Cell[][] = board.map((cells) => cells.slice());
  const powerChanges: PowerChange[] = [];
  const everyCell = (): Position[] => next.flatMap((cells, r) => cells.map((_, c): Position => ({ row: r, col: c })));
  const isSelf = (target: Position): boolean => target.row === row && target.col === col;
  const shift = (target: Position, delta: number): void => {
    const cell = next[target.row][target.col];
    if (cell.card === null || cell.owner === null) return;
    const before = cellPower(cell);
    const after = before + delta;
    if (after <= 0) {
      next[target.row][target.col] = { owner: cell.owner, pawns: 1, card: null };
      powerChanges.push({ ...target, kind: 'destroy', delta, before, after, card: cell.card, owner: cell.owner });
    } else {
      next[target.row][target.col] = { ...cell, bonus: (cell.bonus ?? 0) + delta };
      powerChanges.push({ ...target, kind: delta > 0 ? 'buff' : 'debuff', delta, before, after, card: cell.card, owner: cell.owner });
    }
  };
  const holds = (target: Position, allies: boolean): boolean => {
    const cell = next[target.row][target.col];
    return cell.card !== null && cell.owner !== null && (cell.owner === player) === allies;
  };
  const strongestRival = (): Position | null => {
    let best: Position | null = null;
    let bestPower = 0;
    for (const target of everyCell()) {
      if (!holds(target, false)) continue;
      const power = cellPower(next[target.row][target.col]);
      const nearer = best !== null && power === bestPower && target.row === row && best.row !== row;
      if (best === null || power > bestPower || nearer) {
        best = target;
        bestPower = power;
      }
    }
    return best;
  };
  const { type, value } = ability;
  if (type === 'BUFF_ALLIES') {
    for (const target of getInfluenceCells(card.influencePattern, row, col, player)) if (holds(target, true)) shift(target, value);
  } else if (type === 'DEBUFF_ENEMIES') {
    for (const target of getInfluenceCells(card.influencePattern, row, col, player)) if (holds(target, false)) shift(target, -value);
  } else if (type === 'ROW_COMMANDER') {
    for (const target of everyCell()) if (target.row === row && !isSelf(target) && holds(target, true)) shift(target, value);
  } else if (type === 'ROW_BLAST') {
    for (const target of everyCell()) if (target.row === row && holds(target, false)) shift(target, -value);
  } else if (type === 'GLOBAL_BUFF') {
    for (const target of everyCell()) if (!isSelf(target) && holds(target, true)) shift(target, value);
  } else if (type === 'GLOBAL_DEBUFF') {
    for (const target of everyCell()) if (holds(target, false)) shift(target, -value);
  } else if (type === 'SMITE' || type === 'DRAIN') {
    const target = strongestRival();
    if (target !== null) {
      shift(target, -value);
      if (type === 'DRAIN') shift({ row, col }, value);
    }
  } else if (type === 'SELF_SURGE') {
    const allies = everyCell().filter((target) => !isSelf(target) && holds(target, true)).length;
    if (allies > 0) shift({ row, col }, allies * value);
  } else if (type === 'BACKLASH') {
    for (const target of everyCell()) if (target.row !== row && holds(target, true)) shift(target, -value);
  } else if (type === 'BLESSING') {
    for (const target of everyCell()) if (target.row !== row && holds(target, true)) shift(target, value);
  } else if (type === 'CLEAR_SKY') {
    for (const target of everyCell()) {
      const cell = next[target.row][target.col];
      const distance = player === 'P1' ? target.col : BOARD_COLS - 1 - target.col;
      if (distance >= value || isSelf(target) || !holds(target, true) || cell.card === null || cell.owner === null) continue;
      const before = cellPower(cell);
      next[target.row][target.col] = { owner: cell.owner, pawns: 1, card: null };
      powerChanges.push({ ...target, kind: 'destroy', delta: -before, before, after: 0, card: cell.card, owner: cell.owner });
    }
  } else if (type === 'PHOENIX_PACT') {
    let victim: Position | null = null;
    let victimPower = 0;
    for (const target of everyCell()) {
      if (isSelf(target) || !holds(target, true)) continue;
      const power = cellPower(next[target.row][target.col]);
      if (victim === null || power > victimPower) {
        victim = target;
        victimPower = power;
      }
    }
    if (victim !== null) {
      const lost = next[victim.row][victim.col];
      next[victim.row][victim.col] = { owner: otherPlayer(player), pawns: 1, card: null };
      powerChanges.push({ ...victim, kind: 'destroy', delta: -victimPower, before: victimPower, after: 0, card: lost.card as Card, owner: player });
    }
  } else if (type === 'RESET') {
    const without = next.map((cells, r) => cells.map((cell, c): Cell => (r === row && c === col ? { owner: player, pawns: 0, card: null } : cell)));
    const rival = otherPlayer(player);
    const lostRows = scoreBoard(without).rows.filter((score) => score.winner === rival).length;
    if (lostRows >= RESET_LOST_ROWS) {
      for (const target of everyCell()) {
        const cell = next[target.row][target.col];
        if (isSelf(target) || cell.card === null || cell.owner === null || cell.card.cost < value) continue;
        const before = cellPower(cell);
        next[target.row][target.col] = { owner: cell.owner, pawns: 1, card: null };
        powerChanges.push({ ...target, kind: 'destroy', delta: -before, before, after: 0, card: cell.card, owner: cell.owner });
      }
      const delta = RESET_POWER - cellPower(next[row][col]);
      if (delta !== 0) shift({ row, col }, delta);
    }
  }
  return { board: next, powerChanges };
}

interface Simulation {
  readonly board: Board;
  readonly changes: CellChange[];
  readonly powerChanges: PowerChange[];
  readonly evolution?: Evolution;
}

/**
 * Resuelve una jugada ya validada: coloca la carta, expande su influencia y ejecuta su habilidad. Si la casilla ya tiene una carta propia
 * del mismo Pokémon es una evolución: la carta del tablero se sustituye por su forma evolucionada (conservando el modificador de poder
 * que ya acumulaba) y esa forma expande su influencia y ejecuta su habilidad como si se acabara de jugar.
 */
function simulatePlay(board: Board, card: Card, row: number, col: number, player: PlayerId, copy?: Position, into?: string): Simulation {
  const existing = board[row][col];
  if (existing.card !== null) {
    const evolved = evolveCard({ id: card.id, power: existing.card.power }, into ?? allowedEvolutions(card, board, row, col)[0]?.id) as Card;
    const swapped = board.map((cells, r) => (r === row ? cells.map((cell, c): Cell => (c === col ? { owner: player, pawns: 0, card: evolved, ...(existing.bonus === undefined ? {} : { bonus: existing.bonus }) } : cell)) : cells));
    const spread = resolveInfluence(swapped, evolved, row, col, player);
    const skill = applyAbility(spread.board, evolved, row, col, player);
    return { board: skill.board, changes: spread.changes, powerChanges: skill.powerChanges, evolution: { from: existing.card, to: evolved } };
  }
  const played = copy === undefined ? card : transformInto(card, board[copy.row][copy.col].card as Card);
  const placed = placeCardOnBoard(board, played, row, col, player);
  const influenced = resolveInfluence(placed, played, row, col, player);
  const ability = applyAbility(influenced.board, played, row, col, player);
  return { board: ability.board, changes: influenced.changes, powerChanges: ability.powerChanges };
}

/**
 * Se transforma en `target` conservando solo su identidad (id y coste) y pagando `value` de poder; el resto (tipo, patrón, habilidad e ilustración)
 * es el del original, y el nombre es «Original (Ditto)».
 */
function transformInto(ditto: Card, target: Card): Card {
  const penalty = ditto.ability?.value ?? 0;
  const { description: _description, ...rest } = target;
  const original = target.copyOf ?? target.name;
  const art = target.copyId ?? (pokedexId(target) === null ? undefined : String(pokedexId(target)));
  return {
    ...rest,
    id: ditto.id,
    name: `${original} (${ditto.name})`,
    cost: ditto.cost,
    power: Math.max(1, target.power - penalty),
    copyOf: original,
    ...(art === undefined ? {} : { copyId: art }),
  };
}

/** Casillas con una carta (propia o rival) de la fila `row` en las que Ditto puede transformarse: solo la fila donde se coloca. */
export function getCopyTargets(board: Board, row: number): Position[] {
  const targets: Position[] = [];
  (board[row] ?? []).forEach((cell, col) => { if (cell.card !== null) targets.push({ row, col }); });
  return targets;
}

/** La carta puede elegir una carta del tablero en la que transformarse (Ditto). */
export const canTransform = (card: Pick<Card, 'ability'>): boolean => card.ability?.type === 'TRANSFORM';

/**
 * Devuelve el motivo por el que no se puede jugar esa carta ahí, o null si la jugada es legal. Además de las casillas vacías propias con
 * peones suficientes, se puede jugar sobre una carta propia del mismo Pokémon para evolucionarla, sin pagar peones. `copy` solo vale con Ditto
 * y debe apuntar a una carta del tablero. `into` solo vale al evolucionar y debe ser una de las formas del Pokémon (sin él se evoluciona a la primera).
 */
export function getPlacementError(state: GameState, cardId: string, row: number, col: number, copy?: Position, into?: string): EngineErrorCode | null {
  if (state.status === 'finished') return 'GAME_OVER';
  const card = state.hands[state.current].find((item) => item.id === cardId);
  if (card === undefined) return 'CARD_NOT_IN_HAND';
  if (!isInBounds(row, col)) return 'OUT_OF_BOUNDS';
  const cell = state.board[row][col];
  if (cell.card !== null) {
    if (cell.owner !== state.current || !canEvolveOnto(cell.card, card)) return 'CELL_OCCUPIED';
    const forms = allowedEvolutions(card, state.board, row, col);
    if (forms.length === 0) return 'EVOLUTION_BLOCKED';
    if (into === undefined || forms.some((form) => form.id === into)) return null;
    return isEvolutionOf(card, into) ? 'EVOLUTION_BLOCKED' : 'INVALID_EVOLUTION';
  }
  if (into !== undefined) return 'INVALID_EVOLUTION';
  if (cell.owner !== state.current) return 'NOT_OWNER';
  if (cell.pawns < card.cost) return 'NOT_ENOUGH_PAWNS';
  if (copy !== undefined && (!canTransform(card) || copy.row !== row || !isInBounds(copy.row, copy.col) || state.board[copy.row][copy.col].card === null)) return 'INVALID_COPY';
  return null;
}

export function getLegalMoves(state: GameState): Move[] {
  if (state.status === 'finished') return [];
  const moves: Move[] = [];
  for (const card of state.hands[state.current]) {
    for (let row = 0; row < BOARD_ROWS; row++) {
      for (let col = 0; col < BOARD_COLS; col++) {
        if (getPlacementError(state, card.id, row, col) !== null) continue;
        const onBoard = state.board[row][col].card;
        if (onBoard !== null) {
          const options = evolutionOptions(card);
          if (options.length > 1) for (const form of allowedEvolutions(card, state.board, row, col)) moves.push({ cardId: card.id, row, col, into: form.id });
          else moves.push({ cardId: card.id, row, col });
          continue;
        }
        moves.push({ cardId: card.id, row, col });
        if (canTransform(card)) for (const copy of getCopyTargets(state.board, row)) moves.push({ cardId: card.id, row, col, copy });
      }
    }
  }
  return moves;
}

/** Resultado que tendría la jugada (tablero final, cambios de casillas y efectos de la habilidad), sin modificar el estado. */
export function previewPlay(state: GameState, cardId: string, row: number, col: number, copy?: Position, into?: string): PreviewResult {
  const error = getPlacementError(state, cardId, row, col, copy, into);
  if (error !== null) return { ok: false, error };
  const card = state.hands[state.current].find((item) => item.id === cardId) as Card;
  const { board, changes, powerChanges, evolution } = simulatePlay(state.board, card, row, col, state.current, copy, into);
  return { ok: true, board, changes, powerChanges, ...(evolution === undefined ? {} : { evolution }) };
}

function placeCardOnBoard(board: Board, card: Card, row: number, col: number, player: PlayerId): Board {
  return board.map((cells, r) => (r === row ? cells.map((cell, c): Cell => (c === col ? { owner: player, pawns: 0, card } : cell)) : cells));
}

export function playCard(state: GameState, cardId: string, row: number, col: number, copy?: Position, into?: string): ActionResult {
  const error = getPlacementError(state, cardId, row, col, copy, into);
  if (error !== null) return { ok: false, error };
  const player = state.current;
  const card = state.hands[player].find((item) => item.id === cardId) as Card;
  const { board, changes, powerChanges, evolution } = simulatePlay(state.board, card, row, col, player, copy, into);
  const played: GameState = {
    board,
    hands: { ...state.hands, [player]: state.hands[player].filter((item) => item.id !== cardId) },
    decks: state.decks,
    current: otherPlayer(player),
    consecutivePasses: 0,
    status: 'playing',
    turn: state.turn + 1,
  };
  const { state: next, drawn } = drawCard(played, played.current);
  return { ok: true, changes, powerChanges, drawn, state: next, ...(evolution === undefined ? {} : { evolution }) };
}

export function pass(state: GameState): ActionResult {
  if (state.status === 'finished') return { ok: false, error: 'GAME_OVER' };
  const consecutivePasses = state.consecutivePasses + 1;
  const finished = consecutivePasses >= PASSES_TO_END;
  const passed: GameState = {
    ...state,
    current: otherPlayer(state.current),
    consecutivePasses,
    status: finished ? 'finished' : 'playing',
    turn: state.turn + 1,
  };
  if (finished) return { ok: true, changes: [], powerChanges: [], drawn: null, state: passed };
  const { state: next, drawn } = drawCard(passed, passed.current);
  return { ok: true, changes: [], powerChanges: [], drawn, state: next };
}

/**
 * Poder con el que una carta cuenta para la puntuación: su poder base más el modificador de habilidades (`cellPower`) más el de
 * tipos de su fila (ventajas, desventajas y afinidad), sin bajar de 0. Las habilidades destruyen según `cellPower`: los tipos no destruyen cartas.
 */
export function effectivePower(board: Board, row: number, col: number): number {
  const cell = board[row][col];
  if (cell.card === null) return 0;
  return Math.max(0, cellPower(cell) + typeBreakdown(board, row, col).delta);
}

/** Puntuación por fila y total, con el poder efectivo de cada carta. En cada fila solo suma el jugador con más poder; un empate no suma nada. */
export function scoreBoard(board: Board): Score {
  const rows: RowScore[] = board.map((cells, row) => {
    const power: Record<PlayerId, number> = { P1: 0, AI: 0 };
    cells.forEach((cell, col) => {
      if (cell.card !== null && cell.owner !== null) power[cell.owner] += effectivePower(board, row, col);
    });
    const winner: PlayerId | null = power.P1 > power.AI ? 'P1' : power.AI > power.P1 ? 'AI' : null;
    return { row, P1: power.P1, AI: power.AI, winner, points: winner === null ? 0 : power[winner] };
  });
  const totals: Record<PlayerId, number> = { P1: 0, AI: 0 };
  for (const row of rows) if (row.winner !== null) totals[row.winner] += row.points;
  return { rows, totals };
}

/** Ganador de la partida terminada ('draw' si empatan); null mientras se sigue jugando. */
export function getWinner(state: GameState): PlayerId | 'draw' | null {
  if (state.status !== 'finished') return null;
  const { totals } = scoreBoard(state.board);
  return totals.P1 > totals.AI ? 'P1' : totals.AI > totals.P1 ? 'AI' : 'draw';
}
