import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseBestMove, chooseMoveWithMistakes } from '../src/game/ai.ts';
import { copyId } from '../src/game/deckbuilder.ts';
import { seededRng } from '../src/game/deck.ts';
import { embeddedPokedex } from '../src/game/embeddedPokedex.ts';
import { setEvolutionCatalog } from '../src/game/evolution.ts';
import { createMatch, effectivePower, getLegalMoves, getPlacementError, getWinner, pass, playCard, previewPlay, scoreBoard } from '../src/game/gameEngine.ts';
import { DECK_SIZE, buildPokemonDeck } from '../src/game/pokemonCards.ts';
import { BOARD_COLS, BOARD_ROWS, MAX_PAWNS } from '../src/game/types.ts';
import type { ActionResult, Card, GameState, Move } from '../src/game/types.ts';

const catalog = embeddedPokedex();
setEvolutionCatalog(catalog);

const MAX_ACTIONS = 400;

/** Comprueba lo que siempre tiene que cumplir un tablero. */
function checkInvariants(state: GameState, label: string): void {
  assert.equal(state.board.length, BOARD_ROWS, label);
  state.board.forEach((cells, row) => {
    assert.equal(cells.length, BOARD_COLS, label);
    cells.forEach((cell, col) => {
      const where = `${label} (${row},${col})`;
      assert.ok(Number.isInteger(cell.pawns) && cell.pawns >= 0 && cell.pawns <= MAX_PAWNS, `${where}: peones ${cell.pawns}`);
      if (cell.card !== null) {
        assert.ok(cell.owner !== null, `${where}: carta sin dueño`);
        assert.equal(cell.pawns, 0, `${where}: carta con peones`);
        assert.ok(Number.isFinite(effectivePower(state.board, row, col)) && effectivePower(state.board, row, col) >= 0, `${where}: poder negativo`);
      }
      if (cell.owner === null) assert.ok(cell.pawns === 0 && cell.card === null, `${where}: casilla sin dueño con contenido`);
    });
  });
  for (const player of ['P1', 'AI'] as const) {
    const onBoard = state.board.flat().filter((cell) => cell.card !== null && cell.owner === player).length;
    assert.ok(state.hands[player].length + state.decks[player].length + onBoard <= DECK_SIZE, `${label}: ${player} tiene más cartas de las que empezó`);
  }
}

interface Totals {
  games: number;
  plays: number;
  evolutions: number;
  transforms: number;
  abilities: number;
  destroyed: number;
  finished: number;
}

/** Una partida entera. `choose` decide la jugada; null = pasar. */
function playGame(initial: GameState, choose: (state: GameState) => Move | null, totals: Totals, label: string): GameState {
  let state = initial;
  checkInvariants(state, `${label} inicio`);
  for (let action = 0; action < MAX_ACTIONS && state.status === 'playing'; action++) {
    const move = choose(state);
    const before = state;
    let result: ActionResult;
    if (move === null) {
      result = pass(before);
    } else {
      assert.equal(getPlacementError(before, move.cardId, move.row, move.col, move.copy, move.into), null, `${label}: la jugada elegida no es legal`);
      const preview = previewPlay(before, move.cardId, move.row, move.col, move.copy, move.into);
      result = playCard(before, move.cardId, move.row, move.col, move.copy, move.into);
      assert.ok(preview.ok && result.ok, `${label}: ${move.cardId} en ${move.row},${move.col} (${preview.ok ? 'ok' : preview.error} / ${result.ok ? 'ok' : result.error})`);
      assert.deepEqual(preview.board, result.state.board, `${label}: la previsualización no coincide con la jugada`);
      totals.plays++;
      if (result.evolution !== undefined) {
        totals.evolutions++;
        assert.ok(result.evolution.to.power >= result.evolution.from.power + 1, `${label}: la evolución no sube el poder`);
      }
      if (move.copy !== undefined) {
        totals.transforms++;
        const target = before.board[move.copy.row][move.copy.col].card as Card;
        const ditto = before.hands[before.current].find((card) => card.id === move.cardId) as Card;
        const placed = result.state.board[move.row][move.col].card as Card;
        assert.equal(placed.copyOf, target.copyOf ?? target.name, `${label}: Ditto no copia al objetivo`);
        assert.equal(placed.cost, ditto.cost, `${label}: Ditto cambia de coste`);
        assert.equal(placed.power, Math.max(1, target.power - (ditto.ability?.value ?? 0)), `${label}: poder de Ditto`);
      }
      if (before.hands[before.current].find((card) => card.id === move.cardId)?.ability !== undefined) totals.abilities++;
      totals.destroyed += result.powerChanges.filter((change) => change.kind === 'destroy').length;
    }
    assert.ok(result.ok, `${label}: ${move === null ? 'pasar' : 'jugar'} falló`);
    assert.equal(result.state.turn, before.turn + 1, `${label}: el turno no avanza`);
    assert.notEqual(result.state.current, before.current, `${label}: no cambia el jugador`);
    state = result.state;
    checkInvariants(state, `${label} turno ${state.turn}`);
  }
  assert.equal(state.status, 'finished', `${label}: la partida no termina en ${MAX_ACTIONS} acciones`);
  assert.notEqual(getWinner(state), null, `${label}: partida terminada sin ganador`);
  const { totals: points } = scoreBoard(state.board);
  assert.equal(getWinner(state), points.P1 > points.AI ? 'P1' : points.AI > points.P1 ? 'AI' : 'draw', `${label}: el ganador no coincide con el marcador`);
  totals.finished++;
  return state;
}

const newTotals = (): Totals => ({ games: 0, plays: 0, evolutions: 0, transforms: 0, abilities: 0, destroyed: 0, finished: 0 });

/** Mazo de 15 con parejas de Pokémon que evolucionan (la segunda copia es `id#2`, como en el juego) y a Ditto: así se puede evolucionar de verdad. */
function evolutionDeck(rng: () => number): Card[] {
  const evolvable = catalog.filter((card) => ['1', '4', '7', '10', '25', '43', '54', '60', '63', '66', '74', '92', '133', '147', '152', '155', '158', '252', '255', '258'].includes(card.id));
  const picks = [...evolvable].sort(() => rng() - 0.5).slice(0, 7);
  const ditto = catalog.find((card) => card.id === '132') as Card;
  return [...picks.flatMap((card) => [card, { ...card, id: copyId(card.id, 2) }]), ditto];
}

test('jugadas aleatorias legales: 60 partidas completas sin romper ningún invariante', () => {
  const totals = newTotals();
  for (let seed = 1; seed <= 60; seed++) {
    const rng = seededRng(seed);
    const game = createMatch({ decks: { P1: buildPokemonDeck(catalog, rng), AI: buildPokemonDeck(catalog, rng) }, rng, firstPlayer: seed % 2 === 0 ? 'P1' : 'AI' });
    totals.games++;
    playGame(game, (state) => {
      const moves = getLegalMoves(state);
      return moves.length === 0 ? null : moves[Math.floor(rng() * moves.length)];
    }, totals, `semilla ${seed}`);
  }
  console.log('mazos normales:', JSON.stringify(totals));
  assert.equal(totals.finished, 60);
  assert.ok(totals.plays > 600, `solo ${totals.plays} jugadas`);
});

test('mazos con parejas y Ditto: la evolución y la transformación funcionan en 60 partidas', () => {
  const totals = newTotals();
  for (let seed = 100; seed < 160; seed++) {
    const rng = seededRng(seed);
    const game = createMatch({ decks: { P1: evolutionDeck(rng), AI: evolutionDeck(rng) }, rng, firstPlayer: seed % 2 === 0 ? 'P1' : 'AI', handSize: 7 });
    totals.games++;
    playGame(game, (state) => {
      const moves = getLegalMoves(state);
      return moves.length === 0 ? null : moves[Math.floor(rng() * moves.length)];
    }, totals, `semilla ${seed}`);
  }
  console.log('mazos con evoluciones y Ditto:', JSON.stringify(totals));
  assert.equal(totals.finished, 60);
  assert.ok(totals.evolutions > 0, 'no se evolucionó ninguna carta en 60 partidas');
  assert.ok(totals.transforms > 0, 'Ditto no se transformó ninguna vez en 60 partidas');
});

test('la IA solo elige jugadas legales y termina las partidas (15 partidas IA contra IA)', () => {
  const totals = newTotals();
  for (let seed = 200; seed < 215; seed++) {
    const rng = seededRng(seed);
    const game = createMatch({ decks: { P1: buildPokemonDeck(catalog, rng), AI: buildPokemonDeck(catalog, rng) }, rng });
    totals.games++;
    playGame(game, (state) => (state.current === 'AI' ? chooseMoveWithMistakes(state, 0.15, rng) : chooseBestMove(state)), totals, `IA semilla ${seed}`);
  }
  assert.equal(totals.finished, 15);
});

test('jugar una carta que no está en la mano, fuera del tablero o en casilla ajena se rechaza sin cambiar nada', () => {
  const rng = seededRng(7);
  const state = createMatch({ decks: { P1: buildPokemonDeck(catalog, rng), AI: buildPokemonDeck(catalog, rng) }, rng });
  const frozen = JSON.stringify(state);
  assert.deepEqual(playCard(state, 'no-existe', 0, 0), { ok: false, error: 'CARD_NOT_IN_HAND' });
  const card = state.hands[state.current][0];
  assert.deepEqual(playCard(state, card.id, 9, 9), { ok: false, error: 'OUT_OF_BOUNDS' });
  assert.deepEqual(playCard(state, card.id, 0, 4), { ok: false, error: 'NOT_OWNER' });
  assert.equal(JSON.stringify(state), frozen, 'el estado de entrada se ha modificado');
});

test('pasar dos veces seguidas termina la partida y después no se puede jugar', () => {
  const rng = seededRng(9);
  const state = createMatch({ decks: { P1: buildPokemonDeck(catalog, rng), AI: buildPokemonDeck(catalog, rng) }, rng });
  const first = pass(state);
  assert.ok(first.ok && first.state.status === 'playing');
  const second = pass(first.state);
  assert.ok(second.ok && second.state.status === 'finished');
  assert.deepEqual(pass(second.state), { ok: false, error: 'GAME_OVER' });
  assert.deepEqual(playCard(second.state, state.hands.P1[0].id, 0, 0), { ok: false, error: 'GAME_OVER' });
  assert.deepEqual(getLegalMoves(second.state), []);
});
