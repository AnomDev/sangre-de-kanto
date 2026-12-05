import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_PASS_THRESHOLD, chooseBestMove } from '../src/game/ai.ts';
import { seededRng } from '../src/game/deck.ts';
import { TYPE_BOUND_EVOLUTIONS, allowedEvolutions, evolutionOptions, isTypeBound } from '../src/game/evolution.ts';
import { ERROR_MESSAGES, createGame, createMatch, getLegalMoves, getPlacementError, playCard, previewPlay } from '../src/game/gameEngine.ts';
import { buildPokemonDeck, pokedexId } from '../src/game/pokemonCards.ts';
import { evolutionChoices } from '../src/hooks/useCopyPicker.ts';
import { blockedEvolutionMessage } from '../src/hooks/useRejection.ts';
import type { Card, Cell, GameState, PlayerId } from '../src/game/types.ts';
import { catalog } from './_util.ts';

const eevee = catalog.find((card) => card.id === '133') as Card;
const second: Card = { ...eevee, id: '133#2' };
const FORM_TYPES: Readonly<Record<string, string>> = { '134': 'water', '135': 'electric', '136': 'fire', '196': 'psychic', '197': 'dark', '470': 'grass', '471': 'ice' };

const ofType = (id: string, primaryType: string): Card => ({ id, name: id, cost: 1, power: 2, influencePattern: [[0, 1]], primaryType });
const held = (owner: PlayerId, card: Card): Cell => ({ owner, pawns: 0, card });

/** P1 tiene un Eevee en (1,0) y otro en la mano; `cells` coloca el resto de cartas. Todo lo demás vacío. */
function scenario(cells: readonly [number, number, Cell][]): GameState {
  const state = createGame({ hands: { P1: [second], AI: [] }, firstPlayer: 'P1' });
  const board = state.board.map((row) => row.slice());
  board[1][0] = held('P1', eevee);
  for (const [row, col, cell] of cells) board[row][col] = cell;
  return { ...state, board };
}
const formsAt = (state: GameState): string[] => allowedEvolutions(second, state.board, 1, 0).map((form) => form.id);

test('EEVEE: es el único Pokémon con la evolución condicionada y tiene siete formas', () => {
  assert.deepEqual([...TYPE_BOUND_EVOLUTIONS], [133]);
  assert.ok(isTypeBound(eevee) && isTypeBound(second));
  assert.ok(!isTypeBound(catalog.find((card) => card.id === '236') as Card), 'Tyrogue no');
  assert.ok(!isTypeBound(catalog.find((card) => card.id === '25') as Card));
  assert.deepEqual(evolutionOptions(eevee).map((form) => form.id).sort(), Object.keys(FORM_TYPES).sort());
  for (const form of evolutionOptions(eevee)) assert.equal(form.primaryType, FORM_TYPES[form.id], form.name);
  assert.ok(ERROR_MESSAGES.EVOLUTION_BLOCKED.startsWith('No puede evolucionar') && !/\{\w+\}/.test(ERROR_MESSAGES.EVOLUTION_BLOCKED));
});

test('EEVEE: cada forma solo está permitida si su tipo ya está en su fila (carta tuya o del rival)', () => {
  assert.deepEqual(formsAt(scenario([])), [], 'fila sin otras cartas');
  for (const [formId, type] of Object.entries(FORM_TYPES)) {
    for (const owner of ['P1', 'AI'] as const) {
      assert.deepEqual(formsAt(scenario([[1, 3, held(owner, ofType('x', type))]])), [formId], `${type} de ${owner}`);
    }
  }
  assert.deepEqual(formsAt(scenario([[1, 2, held('AI', ofType('a', 'water'))], [1, 4, held('P1', ofType('b', 'fire'))]])).sort(), ['134', '136']);
});

test('EEVEE: no cuentan otras filas, ni el propio Eevee ni los tipos que no son de sus formas', () => {
  assert.deepEqual(formsAt(scenario([[0, 2, held('AI', ofType('arriba', 'water'))], [2, 3, held('P1', ofType('abajo', 'fire'))]])), [], 'solo cartas de otras filas');
  assert.deepEqual(formsAt(scenario([[1, 3, held('AI', ofType('n', 'normal'))], [1, 2, held('P1', ofType('r', 'rock'))], [1, 1, held('P1', ofType('f', 'fighting'))]])), [], 'tipos que Eevee no tiene');
  assert.equal(second.primaryType, 'normal');
});

test('EEVEE: sin tipos a la vista no puede evolucionar, la jugada se rechaza y el segundo Eevee no se pierde', () => {
  const state = scenario([[0, 2, held('AI', ofType('arriba', 'water'))]]);
  assert.equal(getPlacementError(state, second.id, 1, 0), 'EVOLUTION_BLOCKED');
  assert.equal(getPlacementError(state, second.id, 1, 0, undefined, '134'), 'EVOLUTION_BLOCKED');
  const result = playCard(state, second.id, 1, 0);
  assert.ok(!result.ok && result.error === 'EVOLUTION_BLOCKED');
  assert.ok(!previewPlay(state, second.id, 1, 0).ok);
  assert.ok(state.hands.P1.some((card) => card.id === second.id), 'la carta sigue en la mano');
  assert.equal(state.board[1][0].card?.id, '133', 'y el Eevee del tablero sigue igual');
  assert.equal(blockedEvolutionMessage(state, second.id, 1, 0), ERROR_MESSAGES.EVOLUTION_BLOCKED);
  const board = state.board.map((row) => row.slice());
  board[2][0] = { owner: 'P1', pawns: 1, card: null };
  const elsewhere = playCard({ ...state, board }, second.id, 2, 0);
  assert.ok(elsewhere.ok, 'se puede jugar como Eevee normal en una casilla libre suya');
  assert.equal(elsewhere.state.board[2][0].card?.id, '133#2');
});

test('EEVEE: con tipos a la vista solo se aceptan las formas permitidas', () => {
  const state = scenario([[1, 3, held('AI', ofType('rival', 'water'))], [1, 4, held('P1', ofType('mia', 'fire'))]]);
  assert.equal(getPlacementError(state, second.id, 1, 0), null);
  assert.equal(getPlacementError(state, second.id, 1, 0, undefined, '134'), null);
  assert.equal(getPlacementError(state, second.id, 1, 0, undefined, '136'), null);
  assert.equal(getPlacementError(state, second.id, 1, 0, undefined, '135'), 'EVOLUTION_BLOCKED', 'Jolteon: no hay eléctrico');
  assert.equal(getPlacementError(state, second.id, 1, 0, undefined, '9999'), 'INVALID_EVOLUTION', 'una forma que no es suya');
  assert.equal(blockedEvolutionMessage(state, second.id, 1, 0), null);
  const flareon = playCard(state, second.id, 1, 0, undefined, '136');
  assert.ok(flareon.ok);
  assert.equal(flareon.evolution?.to.id, '136');
  const refused = playCard(state, second.id, 1, 0, undefined, '135');
  assert.ok(!refused.ok && refused.error === 'EVOLUTION_BLOCKED');
});

test('EEVEE: si solo una forma está permitida, evoluciona a esa aunque no se indique cuál (no a la primera de la lista)', () => {
  for (const [formId, type] of Object.entries(FORM_TYPES)) {
    const state = scenario([[1, 2, held('AI', ofType('t', type))]]);
    const result = playCard(state, second.id, 1, 0);
    assert.ok(result.ok, `${type}: debería poder evolucionar`);
    assert.equal(result.evolution?.to.id, formId, type);
    assert.equal(result.state.board[1][0].card?.primaryType, type);
  }
  const state = scenario([[1, 2, held('AI', ofType('t', 'electric'))]]);
  assert.deepEqual(evolutionChoices(state, second.id, 1, 0), [], 'con una sola forma no se pregunta nada');
});

test('EEVEE: con varias formas permitidas se pregunta solo entre esas', () => {
  const state = scenario([[1, 2, held('AI', ofType('a', 'ice'))], [1, 3, held('P1', ofType('b', 'grass'))], [1, 4, held('P1', ofType('c', 'psychic'))]]);
  assert.deepEqual(evolutionChoices(state, second.id, 1, 0).map((form) => form.id).sort(), ['196', '470', '471']);
  assert.deepEqual(evolutionChoices(scenario([]), second.id, 1, 0), [], 'bloqueado: no hay nada que elegir');
});

test('EEVEE: la lista de jugadas legales solo trae evoluciones permitidas', () => {
  const none = scenario([[0, 2, held('AI', ofType('arriba', 'water'))]]);
  assert.equal(getLegalMoves(none).filter((move) => move.row === 1 && move.col === 0).length, 0, 'ni evolución ni otra jugada en esa casilla');
  const some = scenario([[1, 3, held('AI', ofType('rival', 'water'))], [1, 4, held('P1', ofType('mia', 'dark'))]]);
  const moves = getLegalMoves(some).filter((move) => move.row === 1 && move.col === 0);
  assert.deepEqual(moves.map((move) => move.into).sort(), ['134', '197']);
  const one = scenario([[1, 4, held('P1', ofType('mia', 'electric'))]]);
  assert.deepEqual(getLegalMoves(one).filter((move) => move.row === 1 && move.col === 0).map((move) => move.into), ['135'], 'una sola, con su forma indicada');
});

test('EEVEE: los demás Pokémon con ramas no cambian (Tyrogue evoluciona sin condiciones)', () => {
  const tyrogue = catalog.find((card) => card.id === '236') as Card;
  assert.ok(evolutionOptions(tyrogue).length > 1);
  const state = createGame({ hands: { P1: [{ ...tyrogue, id: '236#2' }], AI: [] }, firstPlayer: 'P1' });
  const board = state.board.map((row) => row.slice());
  board[1][0] = held('P1', tyrogue);
  const lonely = { ...state, board };
  assert.equal(getPlacementError(lonely, '236#2', 1, 0), null);
  assert.equal(allowedEvolutions(tyrogue, board, 1, 0).length, evolutionOptions(tyrogue).length);
  assert.equal(evolutionChoices(lonely, '236#2', 1, 0).length, evolutionOptions(tyrogue).length);
});

test('EEVEE: partidas completas con una pareja en el mazo (200): ninguna evolución se salta la regla y las jugadas son siempre legales', () => {
  let evolutions = 0;
  let blockedSeen = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const rng = seededRng(seed);
    const pool = catalog.filter((card) => card.id !== '133');
    const deck = buildPokemonDeck(pool, rng);
    const slots = deck.map((card, index) => ({ card, index })).filter((slot) => slot.card.cost === 1);
    deck[slots[0].index] = eevee;
    deck[slots[1].index] = second;
    let state = createMatch({ decks: { P1: deck, AI: buildPokemonDeck(pool, rng) }, rng, firstPlayer: seed % 2 === 0 ? 'P1' : 'AI', handSize: 7 });
    for (let step = 0; step < 200 && state.status === 'playing'; step++) {
      const moves = getLegalMoves(state);
      const best = chooseBestMove(state, seed % 3 === 0 ? -Infinity : AI_PASS_THRESHOLD);
      const pick = best ?? (moves.length === 0 ? null : moves[Math.floor(rng() * moves.length)]);
      if (pick === null) break;
      const handCard = state.hands[state.current].find((card) => card.id === pick.cardId) as Card;
      const target = state.board[pick.row][pick.col].card;
      const isEeveeEvolution = pokedexId(handCard) === 133 && target !== null;
      const rowTypes = state.board[pick.row].filter((_, col) => col !== pick.col).map((cell) => cell.card?.primaryType);
      const result = playCard(state, pick.cardId, pick.row, pick.col, pick.copy, pick.into);
      assert.ok(result.ok, `semilla ${seed}: jugada ilegal ${JSON.stringify(pick)}`);
      if (isEeveeEvolution) {
        evolutions++;
        assert.ok(result.evolution !== undefined && rowTypes.includes(result.evolution.to.primaryType), `semilla ${seed}: evolucionó a ${result.evolution?.to.name} sin su tipo en la fila`);
      }
      if (pokedexId(handCard) === 133 && target !== null && allowedEvolutions(handCard, state.board, pick.row, pick.col).length === 0) blockedSeen++;
      state = result.state;
    }
  }
  assert.ok(evolutions > 0, 'ningún Eevee evolucionó en 200 partidas');
  assert.equal(blockedSeen, 0, 'se jugó una evolución bloqueada');
});
