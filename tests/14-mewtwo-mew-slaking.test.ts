import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_WEIGHTS, evaluateMove } from '../src/game/ai.ts';
import { MAX_COPIES, UNIQUE_CARDS, addCard, autoComplete, canAdd, copyLimit, validateDeck } from '../src/game/deckbuilder.ts';
import { seededRng } from '../src/game/deck.ts';
import { EVOLUTION_LINKS } from '../src/game/pokedexData.ts';
import { createGame, effectivePower, getLegalMoves, getPlacementError, playCard, previewPlay, scoreBoard } from '../src/game/gameEngine.ts';
import { POWER_OVERRIDES, describeAbility, pokedexId } from '../src/game/pokemonCards.ts';
import { tradeValue } from '../src/game/trade.ts';
import type { Card, Cell, GameState } from '../src/game/types.ts';
import { catalog, randomOwned } from './_util.ts';

const byNumber = (id: number): Card => catalog.find((card) => pokedexId(card) === id) as Card;
const mewtwo = byNumber(150);
const mew = byNumber(151);
const slaking = byNumber(289);

const plain = (id: string, power: number): Card => ({ id, name: id, cost: 1, power, influencePattern: [[0, 1]] });
const held = (owner: 'P1' | 'AI', card: Card, bonus?: number): Cell => ({ owner, pawns: 0, card, ...(bonus === undefined ? {} : { bonus }) });

/** Tablero 3x5: la carta que se juega va a la casilla (1,0) con 3 peones; `cells` coloca el resto. */
function scenario(play: Card, cells: readonly [number, number, Cell][]): GameState {
  const state = createGame({ hands: { P1: [play], AI: [] }, firstPlayer: 'P1' });
  const board = state.board.map((row) => row.slice());
  board[1][0] = { owner: 'P1', pawns: 3, card: null };
  for (const [row, col, cell] of cells) board[row][col] = cell;
  return { ...state, board };
}
const power = (state: GameState, row: number, col: number): number => effectivePower(state.board, row, col);

test('LAS TRES CARTAS tienen los datos acordados', () => {
  assert.equal(mewtwo.power, 11);
  assert.deepEqual(mewtwo.ability, { type: 'BACKLASH', value: 1 });
  assert.equal(mewtwo.cost, 3);
  assert.equal(mew.power, 3);
  assert.deepEqual(mew.ability, { type: 'BLESSING', value: 2 });
  assert.equal(mew.cost, 3);
  assert.deepEqual(slaking.ability, { type: 'SELF_SURGE', value: 1 }, 'la Furia de Slaking es +1 por carta propia que haya al jugarlo');
  assert.equal(slaking.cost, 3);
  assert.equal(slaking.power, 5);
  assert.deepEqual(POWER_OVERRIDES, { 150: 11, 151: 3, 289: 5, 250: 11, 384: 11, 493: 11 });
});

test('Mewtwo, Ho-Oh, Rayquaza y Arceus son las únicas cartas de 11, y el resto del juego queda por debajo', () => {
  const elite = new Set(['150', '250', '384', '493']);
  const others = catalog.filter((card) => !elite.has(card.id));
  assert.ok(others.every((card) => card.power < mewtwo.power), `la más fuerte de las demás: ${[...others].sort((a, b) => b.power - a.power)[0].name}`);
  assert.deepEqual(catalog.filter((card) => card.power === 11).map((card) => card.id).sort(), ['150', '250', '384', '493']);
  const price = Math.min(...[...elite].map((id) => tradeValue(catalog.find((card) => card.id === id) as Card)));
  assert.ok(others.every((card) => tradeValue(card) <= price), `las cuatro de 11 valen al menos ${price} € frente a ${[...others].sort((a, b) => tradeValue(b) - tradeValue(a))[0].name}`);
});

test('Slaking: poder 5 (el mínimo que deja la regla de evoluciones) y su Furia +1 cuenta las cartas propias al jugarlo; con el tablero lleno no alcanza a Mewtwo', () => {
  const vigoroth = byNumber(288);
  assert.equal(slaking.power, vigoroth.power + 1, 'una evolución nunca es peor que su forma anterior: 4 + 1');
  const five: [number, number, Cell][] = [[0, 0, held('P1', plain('a', 3))], [0, 1, held('P1', plain('b', 3))], [2, 0, held('P1', plain('c', 3))], [2, 1, held('P1', plain('d', 3))], [1, 3, held('P1', plain('e', 3))]];
  const played = playCard(scenario(slaking, five), slaking.id, 1, 0);
  assert.ok(played.ok);
  assert.equal(power(played.state, 1, 0), slaking.power + 5, 'poder base + 1 por cada una de las 5 cartas propias');
  assert.ok(power(played.state, 1, 0) < mewtwo.power, 'con 5 cartas propias vale 10, menos que el 11 de Mewtwo');
  const eight: [number, number, Cell][] = [...five, [0, 2, held('P1', plain('f', 3))], [2, 2, held('P1', plain('g', 3))], [0, 3, held('P1', plain('h', 3))]];
  const late = playCard(scenario(slaking, eight), slaking.id, 1, 0);
  assert.ok(late.ok);
  assert.equal(power(late.state, 1, 0), 13, 'con 8 cartas propias sí la supera: es la carta de final de partida');
  console.log(`PODER REAL: Slaking con 5 cartas propias ${power(played.state, 1, 0)}, con 8 ${power(late.state, 1, 0)}; Mewtwo ${mewtwo.power}; Machamp con 5 ${byNumber(68).power + 10}`);
});

test('MEWTWO: al jugarla, tus cartas de las otras filas pierden 1 y las de su fila, las rivales y ella misma, no', () => {
  const state = scenario(mewtwo, [
    [0, 0, held('P1', plain('arriba', 5))],
    [2, 3, held('P1', plain('abajo', 6), 1)],
    [1, 3, held('P1', plain('misma-fila', 4))],
    [0, 4, held('AI', plain('rival-arriba', 5))],
    [1, 4, held('AI', plain('rival-misma-fila', 5))],
  ]);
  const result = playCard(state, mewtwo.id, 1, 0);
  assert.ok(result.ok);
  assert.equal(power(result.state, 1, 0), 11, 'Mewtwo conserva su 11');
  assert.equal(power(result.state, 0, 0), 4, 'otra fila: -1');
  assert.equal(power(result.state, 2, 3), 6, 'otra fila con bonus previo: 6+1-1');
  assert.equal(power(result.state, 1, 3), 4, 'su misma fila: intacta');
  assert.equal(power(result.state, 0, 4), 5, 'las rivales no se tocan');
  assert.equal(power(result.state, 1, 4), 5);
  assert.deepEqual(result.powerChanges.map((change) => change.owner).filter((owner) => owner !== 'P1'), [], 'solo afecta a cartas propias');
});

test('MEWTWO: solo mueren las cartas propias de poder 1; las de poder 2 o más quedan vivas, y su casilla de la destruida vuelve a ti con 1 peón', () => {
  const state = scenario(mewtwo, [
    [0, 0, held('P1', plain('uno', 1))],
    [2, 0, held('P1', plain('dos', 2))],
    [0, 2, held('P1', plain('con-bonus-negativo', 3), -2)],
  ]);
  const result = playCard(state, mewtwo.id, 1, 0);
  assert.ok(result.ok);
  assert.deepEqual(result.state.board[0][0], { owner: 'P1', pawns: 1, card: null }, 'poder 1 -> muere');
  assert.deepEqual(result.state.board[0][2], { owner: 'P1', pawns: 1, card: null }, 'poder efectivo 1 (3-2) -> muere');
  assert.equal(power(result.state, 2, 0), 1, 'poder 2 -> queda en 1');
  assert.equal(result.powerChanges.filter((change) => change.kind === 'destroy').length, 2);
});

test('MEWTWO: con el tablero vacío no hace daño a nadie y sigue valiendo 11', () => {
  const result = playCard(scenario(mewtwo, []), mewtwo.id, 1, 0);
  assert.ok(result.ok);
  assert.equal(result.powerChanges.length, 0);
  assert.equal(power(result.state, 1, 0), 11);
});

test('MEWTWO: la vista previa enseña lo mismo que pasa de verdad, incluidas tus cartas dañadas', () => {
  const state = scenario(mewtwo, [[0, 0, held('P1', plain('arriba', 5))], [2, 0, held('P1', plain('floja', 1))]]);
  const preview = previewPlay(state, mewtwo.id, 1, 0);
  const real = playCard(state, mewtwo.id, 1, 0);
  assert.ok(preview.ok && real.ok);
  assert.deepEqual(preview.board, real.state.board);
  assert.deepEqual(preview.powerChanges, real.powerChanges);
  assert.deepEqual(preview.powerChanges.map((change) => change.kind).sort(), ['debuff', 'destroy']);
});

test('MEW: al jugarla, tus cartas de las otras filas ganan 2 y las de su fila, las rivales y ella misma, no', () => {
  const state = scenario(mew, [
    [0, 0, held('P1', plain('arriba', 5))],
    [2, 3, held('P1', plain('abajo', 6), -1)],
    [1, 3, held('P1', plain('misma-fila', 4))],
    [0, 4, held('AI', plain('rival', 5))],
  ]);
  const result = playCard(state, mew.id, 1, 0);
  assert.ok(result.ok);
  assert.equal(power(result.state, 1, 0), 3, 'Mew conserva su 3');
  assert.equal(power(result.state, 0, 0), 7);
  assert.equal(power(result.state, 2, 3), 7, '6-1+2');
  assert.equal(power(result.state, 1, 3), 4, 'su misma fila: sin mejora');
  assert.equal(power(result.state, 0, 4), 5, 'rival intacta');
  assert.ok(result.powerChanges.every((change) => change.kind === 'buff' && change.owner === 'P1'));
});

test('MEW es el espejo exacto de Mewtwo: mismas cartas afectadas, signo contrario (200 tableros al azar)', () => {
  const rng = seededRng(131);
  for (let index = 0; index < 200; index++) {
    const cells: [number, number, Cell][] = [];
    for (let row = 0; row < 3; row++) for (let col = 1; col < 5; col++) if (rng() < 0.5) cells.push([row, col, held(rng() < 0.7 ? 'P1' : 'AI', plain(`c${row}${col}`, 3 + Math.floor(rng() * 5)))]);
    const down = playCard(scenario(mewtwo, cells), mewtwo.id, 1, 0);
    const up = playCard(scenario(mew, cells), mew.id, 1, 0);
    assert.ok(down.ok && up.ok);
    const touched = (changes: readonly { row: number; col: number }[]): string[] => changes.map((change) => `${change.row},${change.col}`).sort();
    assert.deepEqual(touched(up.powerChanges), touched(down.powerChanges), `tablero ${index}`);
    for (const change of up.powerChanges) assert.ok(change.row !== 1 && change.owner === 'P1');
  }
});

test('IA: cuenta el daño que Mewtwo hace a sus propias cartas (poder que pierden y filas que dejaba de ganar)', () => {
  const tableFull: [number, number, Cell][] = [[0, 0, held('P1', plain('a', 1))], [0, 1, held('P1', plain('b', 1))], [2, 0, held('P1', plain('c', 1))], [2, 1, held('P1', plain('d', 1))]];
  const state = scenario(mewtwo, tableFull);
  const evaluation = evaluateMove(state, { cardId: mewtwo.id, row: 1, col: 0 });
  assert.ok(evaluation !== null);
  const { conquered, stolen, pawnLevels, netPower, flippedRows, selfHarm, lostRows } = evaluation.breakdown;
  assert.equal(selfHarm, 4, 'cuatro cartas de poder 1 destruidas');
  assert.equal(lostRows, 2, 'pierde las dos filas que iba ganando');
  assert.equal(evaluation.score, conquered * AI_WEIGHTS.conquer + stolen * AI_WEIGHTS.steal + pawnLevels * AI_WEIGHTS.pawn + netPower * AI_WEIGHTS.power + flippedRows * AI_WEIGHTS.rowFlipBonus - selfHarm * AI_WEIGHTS.power - lostRows * AI_WEIGHTS.rowFlipBonus, 'la puntuación descuenta el daño propio');
  const alone = evaluateMove(scenario(mewtwo, []), { cardId: mewtwo.id, row: 1, col: 0 });
  assert.ok(alone !== null && alone.breakdown.selfHarm === 0 && alone.breakdown.lostRows === 0 && alone.score > 0, 'sin cartas propias, Mewtwo es solo una carta de 11');
  assert.ok(alone.score - evaluation.score >= 4 * AI_WEIGHTS.power, 'el mismo Mewtwo vale menos con el tablero propio lleno');
  const plainCard = evaluateMove(scenario(mew, tableFull), { cardId: mew.id, row: 1, col: 0 });
  assert.ok(plainCard !== null && plainCard.breakdown.selfHarm === 0 && plainCard.breakdown.lostRows === 0, 'las demás cartas no se penalizan');
});

test('MAZO: Mewtwo es única (una copia aunque tengas más) y las demás siguen con 2', () => {
  assert.ok(UNIQUE_CARDS.has('150') && UNIQUE_CARDS.size === 1);
  assert.equal(copyLimit('150'), 1);
  assert.equal(copyLimit('150', { '150': 5 }), 1);
  assert.equal(copyLimit('150', { '150': 0 }), 0);
  assert.equal(copyLimit('151', { '151': 5 }), MAX_COPIES);
  assert.equal(copyLimit('25', { '25': 1 }), 1);
  const rich = { ...randomOwned(seededRng(141), 100), '150': 3 };
  const first = canAdd([], mewtwo, catalog, rich);
  assert.deepEqual(first, { ok: true });
  const second = canAdd(['150'], mewtwo, catalog, rich);
  assert.ok(!second.ok && second.reason === 'MAX_COPIES' && /única/.test(second.message), JSON.stringify(second));
  assert.deepEqual(addCard(['150'], mewtwo, catalog, rich), ['150']);
  const twice = validateDeck([...autoComplete(['150'], catalog, seededRng(5), rich).filter((id) => id !== '150'), '150', '150'], catalog, rich);
  assert.ok(twice.some((problem) => /única/.test(problem)), twice.join(' | '));
});

test('MAZO: el autocompletado nunca mete dos Mewtwo (300 colecciones con Mewtwo)', () => {
  const rng = seededRng(142);
  for (let index = 0; index < 300; index++) {
    const owned = { ...randomOwned(rng, 120), '150': 1 + Math.floor(rng() * 5) };
    const deck = autoComplete(['150'], catalog, rng, owned);
    assert.equal(deck.filter((id) => id === '150').length, 1, `colección ${index}`);
    assert.deepEqual(validateDeck(deck, catalog, owned), []);
  }
});

test('DITTO copiando a Mewtwo hereda su handicap y no se salta nada: pierde 1 de poder y también hace retroceso', () => {
  const ditto = byNumber(132);
  const state = createGame({ hands: { P1: [ditto], AI: [] }, firstPlayer: 'P1' });
  const board = state.board.map((row) => row.slice());
  board[1][0] = { owner: 'P1', pawns: 1, card: null };
  board[0][0] = held('P1', plain('arriba', 4));
  board[2][4] = held('AI', mewtwo);
  const result = playCard({ ...state, board }, ditto.id, 1, 0, { row: 2, col: 4 });
  assert.ok(result.ok);
  assert.equal(power(result.state, 1, 0), mewtwo.power - 1);
  assert.equal(power(result.state, 0, 0), 3, 'su carta de otra fila pierde 1 como con un Mewtwo de verdad');
});

test('TEXTOS: las dos habilidades nuevas se describen y no dejan huecos sin rellenar', () => {
  for (const ability of [mewtwo.ability, mew.ability]) {
    const text = describeAbility(ability!);
    assert.ok(text.length > 20 && !/\{\w+\}/.test(text) && /otras filas/.test(text), text);
  }
});

test('JUEGO COMPLETO: 150 partidas con Mewtwo y Mew en mano jugando movimientos legales sin romper nada', () => {
  let mewtwoPlayed = 0;
  let mewPlayed = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const rng = seededRng(seed);
    let state = scenario(seed % 2 === 0 ? mewtwo : mew, []);
    const filler = Array.from({ length: 4 }, (_, index) => plain(`r${index}`, 1 + Math.floor(rng() * 4)));
    state = { ...state, hands: { P1: [...state.hands.P1, ...filler], AI: filler.map((card) => ({ ...card, id: `ai-${card.id}` })) } };
    for (let step = 0; step < 60 && state.status === 'playing'; step++) {
      const moves = getLegalMoves(state);
      if (moves.length === 0) break;
      const move = moves[Math.floor(rng() * moves.length)];
      const card = state.hands[state.current].find((item) => item.id === move.cardId) as Card;
      assert.equal(getPlacementError(state, move.cardId, move.row, move.col), null);
      const result = playCard(state, move.cardId, move.row, move.col);
      assert.ok(result.ok);
      if (state.current === 'P1' && card.id === '150') mewtwoPlayed++;
      if (state.current === 'P1' && card.id === '151') mewPlayed++;
      for (const row of result.state.board) for (const cell of row) {
        assert.ok(cell.card === null || (cell.owner !== null && cell.pawns === 0), 'carta sin dueño o con peones');
        if (cell.card !== null) assert.ok(cell.card.power + (cell.bonus ?? 0) > 0, 'carta viva con poder 0 o negativo');
      }
      state = result.state;
      void scoreBoard(state.board);
    }
  }
  assert.ok(mewtwoPlayed > 0 && mewPlayed > 0, `se jugaron Mewtwo ${mewtwoPlayed} y Mew ${mewPlayed} veces`);
});

const hooh = byNumber(250);
const rayquaza = byNumber(384);
const arceus = byNumber(493);
const costly = (id: string, power: number, cost: number): Card => ({ ...plain(id, power), cost });

test('HO-OH, RAYQUAZA Y ARCEUS tienen 11 de poder, coste 3 y su handicap', () => {
  for (const card of [hooh, rayquaza, arceus]) {
    assert.equal(card.power, 11, card.name);
    assert.equal(card.cost, 3, card.name);
  }
  assert.equal(hooh.ability?.type, 'PHOENIX_PACT');
  assert.deepEqual(rayquaza.ability, { type: 'CLEAR_SKY', value: 3 });
  assert.deepEqual(arceus.ability, { type: 'RESET', value: 2 });
  for (const card of [hooh, rayquaza, arceus]) {
    const text = describeAbility(card.ability!);
    assert.ok(text.length > 20 && !/\{\w+\}/.test(text), text);
  }
});

test('HO-OH: destruye tu carta más fuerte (la primera por orden si hay empate) y su casilla pasa al rival con 1 peón; no toca las rivales ni a ella', () => {
  const state = scenario(hooh, [
    [0, 0, held('P1', plain('floja', 3))],
    [2, 3, held('P1', plain('fuerte', 7), 1)],
    [1, 3, held('P1', plain('otra', 8))],
    [0, 4, held('AI', plain('rival-enorme', 9))],
  ]);
  const result = playCard(state, hooh.id, 1, 0);
  assert.ok(result.ok);
  assert.deepEqual(result.state.board[1][3], { owner: 'AI', pawns: 1, card: null }, '8 empata con 7+1: se destruye la primera por orden de fila (la fila 1)');
  assert.equal(power(result.state, 2, 3), 8, 'la que empata queda viva');
  assert.equal(power(result.state, 0, 4), 9, 'las rivales no se tocan');
  assert.equal(power(result.state, 1, 0), 11, 'Ho-Oh conserva su 11');
  assert.deepEqual(result.powerChanges.map((change) => [change.kind, change.owner]), [['destroy', 'P1']]);
});

test('HO-OH: sin otras cartas tuyas no pierde nada y sigue valiendo 11', () => {
  const result = playCard(scenario(hooh, [[0, 4, held('AI', plain('rival', 5))]]), hooh.id, 1, 0);
  assert.ok(result.ok);
  assert.equal(result.powerChanges.length, 0);
  assert.equal(power(result.state, 1, 0), 11);
});

const clearSky = (columns: number): Card => ({ ...rayquaza, ability: { type: 'CLEAR_SKY', value: columns } });
const dead = (owner: 'P1' | 'AI'): Cell => ({ owner, pawns: 1, card: null });

/** Tablero 3x5 donde juega el rival: Rayquaza va a la casilla (1,4) con 3 peones. */
function rivalScenario(play: Card, cells: readonly [number, number, Cell][]): GameState {
  const state = createGame({ hands: { P1: [], AI: [play] }, firstPlayer: 'AI' });
  const board = state.board.map((row) => row.slice());
  board[1][4] = { owner: 'AI', pawns: 3, card: null };
  for (const [row, col, cell] of cells) board[row][col] = cell;
  return { ...state, board };
}

test('RAYQUAZA (jugador): destruye tus cartas de las 2 columnas de la izquierda, sea cual sea su poder; no toca las demás, las rivales ni a ella', () => {
  const state = scenario(clearSky(2), [
    [0, 0, held('P1', plain('columna-0', 8))],
    [2, 1, held('P1', plain('columna-1', 6))],
    [0, 2, held('P1', plain('columna-2', 5))],
    [2, 4, held('P1', plain('columna-4', 5))],
    [0, 1, held('AI', plain('rival-en-mi-columna', 4))],
  ]);
  const result = playCard(state, rayquaza.id, 1, 0);
  assert.ok(result.ok);
  assert.deepEqual(result.state.board[0][0], dead('P1'), 'poder 8 muere igual');
  assert.deepEqual(result.state.board[2][1], dead('P1'));
  assert.equal(power(result.state, 0, 2), 5);
  assert.equal(power(result.state, 2, 4), 5);
  assert.equal(power(result.state, 0, 1), 4, 'las rivales no se tocan');
  assert.equal(power(result.state, 1, 0), 11, 'Rayquaza está en la columna 0 y se salva a sí misma');
  assert.deepEqual(result.powerChanges.map((change) => [change.kind, change.owner]), [['destroy', 'P1'], ['destroy', 'P1']]);
});

test('RAYQUAZA (la carta real, 3 columnas): destruye las tuyas de las 3 columnas de tu lado y deja las 2 de más allá', () => {
  const result = playCard(scenario(rayquaza, [[0, 0, held('P1', plain('c0', 7))], [2, 1, held('P1', plain('c1', 7))], [0, 2, held('P1', plain('c2', 7))], [2, 3, held('P1', plain('c3', 7))], [0, 4, held('P1', plain('c4', 7))]]), rayquaza.id, 1, 0);
  assert.ok(result.ok);
  assert.deepEqual(result.powerChanges.map((change) => change.col).sort(), [0, 1, 2]);
  assert.equal(power(result.state, 2, 3), 7);
  assert.equal(power(result.state, 0, 4), 7);
});

test('RAYQUAZA (rival): lo mismo reflejado, las 2 columnas de la derecha', () => {
  const state = rivalScenario(clearSky(2), [
    [0, 4, held('AI', plain('columna-4', 8))],
    [2, 3, held('AI', plain('columna-3', 6))],
    [0, 2, held('AI', plain('columna-2', 5))],
    [2, 0, held('AI', plain('columna-0', 5))],
    [0, 3, held('P1', plain('del-jugador', 4))],
  ]);
  const result = playCard(state, rayquaza.id, 1, 4);
  assert.ok(result.ok);
  assert.deepEqual(result.state.board[0][4], dead('AI'));
  assert.deepEqual(result.state.board[2][3], dead('AI'));
  assert.equal(power(result.state, 0, 2), 5);
  assert.equal(power(result.state, 2, 0), 5);
  assert.equal(power(result.state, 0, 3), 4);
  assert.equal(power(result.state, 1, 4), 11);
});

test('RAYQUAZA: el valor es el número de columnas (con 1 solo cae la más cercana) y con el tablero vacío sigue valiendo 11', () => {
  const cells: [number, number, Cell][] = [[0, 0, held('P1', plain('a', 5))], [2, 1, held('P1', plain('b', 5))]];
  const one = playCard(scenario(clearSky(1), cells), rayquaza.id, 1, 0);
  assert.ok(one.ok);
  assert.deepEqual(one.state.board[0][0], dead('P1'));
  assert.equal(power(one.state, 2, 1), 5);
  const empty = playCard(scenario(rayquaza, []), rayquaza.id, 1, 0);
  assert.ok(empty.ok);
  assert.equal(empty.powerChanges.length, 0);
  assert.equal(power(empty.state, 1, 0), 11);
});

test('RAYQUAZA: destruye exactamente las cartas propias de sus 2 columnas más cercanas (200 tableros al azar, jugando cada bando)', () => {
  const rng = seededRng(171);
  for (let index = 0; index < 200; index++) {
    const side = index % 2 === 0 ? 'P1' : 'AI';
    const home = side === 'P1' ? 0 : 4;
    const cells: [number, number, Cell][] = [];
    for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) {
      if (row === 1 && col === home) continue;
      if (rng() < 0.5) cells.push([row, col, held(rng() < 0.6 ? side : side === 'P1' ? 'AI' : 'P1', plain(`c${row}${col}`, 1 + Math.floor(rng() * 7)))]);
    }
    const state = side === 'P1' ? scenario(clearSky(2), cells) : rivalScenario(clearSky(2), cells);
    const result = playCard(state, rayquaza.id, 1, home);
    assert.ok(result.ok);
    const expected = cells.filter(([, col, cell]) => cell.owner === side && Math.abs(col - home) < 2).map(([row, col]) => `${row},${col}`).sort();
    assert.deepEqual(result.powerChanges.map((change) => `${change.row},${change.col}`).sort(), expected, `tablero ${index}`);
    for (const [row, col, cell] of cells) if (!expected.includes(`${row},${col}`)) assert.deepEqual(result.state.board[row][col], cell, `intacta ${row},${col} (tablero ${index})`);
  }
});

test('ARCEUS: si vas perdiendo alguna fila, destruye las cartas de coste 2 y 3 (tuyas y rivales), deja las de coste 1 y queda con poder 4', () => {
  const state = scenario(arceus, [
    [0, 0, held('AI', costly('rival-caro-arriba', 6, 2))],
    [2, 0, held('AI', costly('rival-barato-abajo', 5, 1))],
    [0, 1, held('P1', costly('mia-cara', 1, 3))],
    [2, 1, held('P1', costly('mia-barata', 1, 1))],
    [2, 4, held('AI', costly('rival-caro-abajo', 4, 3))],
  ]);
  const result = playCard(state, arceus.id, 1, 0);
  assert.ok(result.ok);
  assert.equal(power(result.state, 1, 0), 4, 'Arceus queda con 4');
  assert.deepEqual(result.state.board[0][0], { owner: 'AI', pawns: 1, card: null }, 'rival de coste 2 destruida, la casilla vuelve a su dueño');
  assert.deepEqual(result.state.board[0][1], { owner: 'P1', pawns: 1, card: null }, 'tuya de coste 3 destruida');
  assert.deepEqual(result.state.board[2][4], { owner: 'AI', pawns: 1, card: null });
  assert.equal(power(result.state, 2, 0), 5, 'coste 1 se queda');
  assert.equal(power(result.state, 2, 1), 1, 'coste 1 se queda');
  assert.equal(result.powerChanges.filter((change) => change.kind === 'destroy').length, 3);
});

test('ARCEUS: con una sola fila perdida ya resetea, y si no vas perdiendo (vas ganando, empate o tablero vacío) conserva su 11', () => {
  const lostOne = scenario(arceus, [[0, 0, held('AI', costly('rival', 6, 3))], [2, 0, held('P1', costly('mia', 6, 3))]]);
  const one = playCard(lostOne, arceus.id, 1, 0);
  assert.ok(one.ok);
  assert.equal(power(one.state, 1, 0), 4, 'perder una fila basta');
  assert.deepEqual(one.state.board[0][0], { owner: 'AI', pawns: 1, card: null });
  assert.deepEqual(one.state.board[2][0], { owner: 'P1', pawns: 1, card: null });
  const winning = playCard(scenario(arceus, [[0, 0, held('AI', costly('rival', 3, 3))], [0, 1, held('P1', costly('mia', 6, 3))]]), arceus.id, 1, 0);
  assert.ok(winning.ok);
  assert.equal(power(winning.state, 1, 0), 11, 'si vas ganando la fila, no resetea');
  assert.equal(winning.powerChanges.length, 0);
  const tied = playCard(scenario(arceus, [[0, 0, held('AI', costly('rival', 6, 3))], [0, 1, held('P1', costly('mia', 6, 3))], [2, 0, held('AI', costly('rival2', 6, 3))], [2, 1, held('P1', costly('mia2', 6, 3))]]), arceus.id, 1, 0);
  assert.ok(tied.ok);
  assert.equal(power(tied.state, 1, 0), 11, 'empatar no es perder');
  const empty = playCard(scenario(arceus, []), arceus.id, 1, 0);
  assert.ok(empty.ok);
  assert.equal(power(empty.state, 1, 0), 11);
});

test('ARCEUS: la vista previa coincide con lo que pasa y la IA descuenta el poder propio que pierde', () => {
  const cells: [number, number, Cell][] = [
    [0, 0, held('AI', costly('rival-arriba', 6, 2))],
    [2, 0, held('AI', costly('rival-abajo', 6, 2))],
    [0, 1, held('P1', costly('mia-cara', 3, 3))],
  ];
  const state = scenario(arceus, cells);
  const preview = previewPlay(state, arceus.id, 1, 0);
  const real = playCard(state, arceus.id, 1, 0);
  assert.ok(preview.ok && real.ok);
  assert.deepEqual(preview.board, real.state.board);
  assert.deepEqual(preview.powerChanges, real.powerChanges);
  const evaluation = evaluateMove(state, { cardId: arceus.id, row: 1, col: 0 });
  assert.ok(evaluation !== null && evaluation.breakdown.selfHarm === 3 + 7, `selfHarm ${evaluation?.breakdown.selfHarm}: su carta de 3 destruida y los 7 puntos que pierde Arceus`);
});

test('JUEGO COMPLETO: 150 partidas con Ho-Oh, Rayquaza o Arceus en mano jugando movimientos legales sin romper nada', () => {
  const played = { '250': 0, '384': 0, '493': 0 } as Record<string, number>;
  for (let seed = 1; seed <= 150; seed++) {
    const rng = seededRng(seed);
    const star = [hooh, rayquaza, arceus][seed % 3];
    let state = scenario(star, []);
    const filler = Array.from({ length: 5 }, (_, index) => costly(`r${index}`, 1 + Math.floor(rng() * 4), 1 + Math.floor(rng() * 3)));
    state = { ...state, hands: { P1: [...state.hands.P1, ...filler], AI: filler.map((card) => ({ ...card, id: `ai-${card.id}` })) } };
    for (let step = 0; step < 60 && state.status === 'playing'; step++) {
      const moves = getLegalMoves(state);
      if (moves.length === 0) break;
      const move = moves[Math.floor(rng() * moves.length)];
      const result = playCard(state, move.cardId, move.row, move.col);
      assert.ok(result.ok);
      if (state.current === 'P1' && move.cardId === star.id) played[star.id]++;
      for (const row of result.state.board) for (const cell of row) {
        assert.ok(cell.card === null || (cell.owner !== null && cell.pawns === 0), 'carta sin dueño o con peones');
        if (cell.card !== null) assert.ok(cell.card.power + (cell.bonus ?? 0) > 0, 'carta viva con poder 0 o negativo');
      }
      state = result.state;
    }
  }
  assert.ok(played['250'] > 0 && played['384'] > 0 && played['493'] > 0, JSON.stringify(played));
});
