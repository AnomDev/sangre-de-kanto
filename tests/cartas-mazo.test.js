import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const { CARD_LIBRARY } = await import(new URL('../src/game/cards.ts', import.meta.url));
const { shuffle, seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));
const { chooseBestMove, chooseFirstValidMove } = await import(new URL('../src/game/ai.ts', import.meta.url));
const { buildPokemonDeck, pokemonToCard } = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const { createMatch, createGame, playCard, pass, getLegalMoves, getWinner, scoreBoard } = engine;

const N = CARD_LIBRARY.length;
const pokedex = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemonToCard);

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}
const ids = cards => cards.map(item => item.id);
const sorted = cards => ids(cards).sort();

test('shuffle devuelve una permutación sin tocar el original y es reproducible con semilla', () => {
  const original = Object.freeze([...CARD_LIBRARY]);
  const first = shuffle(original, seededRng(7));
  assert.deepEqual(sorted(first), sorted(original));
  assert.deepEqual(ids(shuffle(original, seededRng(7))), ids(first));
  assert.notDeepEqual(ids(shuffle(original, seededRng(8))), ids(first));
  assert.notDeepEqual(ids(first), ids(original), 'con la semilla 7 el orden cambia');
  assert.deepEqual(shuffle([], seededRng(1)), []);
  assert.deepEqual(shuffle(['a'], seededRng(1)), ['a']);
  for (const extreme of [() => 0, () => 0.9999999999]) assert.deepEqual(sorted(shuffle(original, extreme)), sorted(original));
  const distribution = new Map();
  const rng = seededRng(123);
  for (let index = 0; index < 6000; index++) { const key = shuffle([1, 2, 3], rng).join(''); distribution.set(key, (distribution.get(key) || 0) + 1); }
  assert.equal(distribution.size, 6);
  for (const count of distribution.values()) assert.ok(count > 850 && count < 1150, 'permutaciones equiprobables: ' + count);
});

test('createMatch reparte a cada jugador su propia copia barajada: 5 en mano, robo del primer turno y el resto en el mazo', () => {
  const state = createMatch({ rng: seededRng(42) });
  assert.equal(state.hands.P1.length, 6, '5 iniciales + robo del primer turno');
  assert.equal(state.decks.P1.length, N - 6);
  assert.equal(state.hands.AI.length, 5);
  assert.equal(state.decks.AI.length, N - 5);
  assert.deepEqual(sorted([...state.hands.P1, ...state.decks.P1]), sorted(CARD_LIBRARY));
  assert.deepEqual(sorted([...state.hands.AI, ...state.decks.AI]), sorted(CARD_LIBRARY));
  assert.notDeepEqual(ids([...state.hands.P1, ...state.decks.P1]), ids([...state.hands.AI, ...state.decks.AI]), 'mazos barajados de forma independiente');
  assert.equal(state.current, 'P1');
  assert.equal(state.status, 'playing');
  assert.deepEqual(state.board.map(row => row.map(cell => cell.pawns)), [[1, 0, 0, 0, 1], [1, 0, 0, 0, 1], [1, 0, 0, 0, 1]]);
  assert.deepEqual(ids(createMatch({ rng: seededRng(42) }).hands.P1), ids(state.hands.P1), 'reproducible');

  const aiFirst = createMatch({ rng: seededRng(5), firstPlayer: 'AI' });
  assert.deepEqual([aiFirst.hands.P1.length, aiFirst.hands.AI.length], [5, 6]);
  assert.deepEqual([aiFirst.decks.P1.length, aiFirst.decks.AI.length], [N - 5, N - 6]);
  assert.equal(createMatch({ handSize: 3, rng: seededRng(1) }).hands.P1.length, 4);
  assert.throws(() => createMatch({ handSize: -1 }), /mano inválido/);
  assert.throws(() => createMatch({ deck: [CARD_LIBRARY[0], CARD_LIBRARY[0]] }), /repetida/);
  assert.throws(() => createMatch({ deck: [{ ...CARD_LIBRARY[0], cost: 7 }] }), /inválida/);
  assert.equal(createMatch().hands.P1.length, 6, 'sin opciones usa Math.random y el mazo básico');
});

test('cada jugador puede tener un mazo propio distinto (mazos de 15 Pokémon) y el `decks` manda sobre `deck`', () => {
  const rng = seededRng(77);
  const mine = buildPokemonDeck(pokedex, rng);
  const theirs = buildPokemonDeck(pokedex, rng);
  const state = createMatch({ rng, decks: { P1: mine, AI: theirs } });
  assert.deepEqual(sorted([...state.hands.P1, ...state.decks.P1]), sorted(mine));
  assert.deepEqual(sorted([...state.hands.AI, ...state.decks.AI]), sorted(theirs));
  assert.deepEqual([state.hands.P1.length, state.decks.P1.length, state.hands.AI.length, state.decks.AI.length], [6, 9, 5, 10]);
  assert.notDeepEqual(sorted([...state.hands.P1, ...state.decks.P1]), sorted([...state.hands.AI, ...state.decks.AI]), 'mazos distintos');

  const mixed = createMatch({ rng: seededRng(1), deck: CARD_LIBRARY, decks: { AI: theirs } });
  assert.deepEqual(sorted([...mixed.hands.P1, ...mixed.decks.P1]), sorted(CARD_LIBRARY), 'sin decks.P1 usa `deck`');
  assert.deepEqual(sorted([...mixed.hands.AI, ...mixed.decks.AI]), sorted(theirs));
  assert.throws(() => createMatch({ decks: { P1: [mine[0], mine[0]] } }), /repetida/);
  assert.throws(() => createMatch({ decks: { AI: [{ ...mine[0], cost: 0 }] } }), /inválida/);
});

test('cada turno que empieza roba una carta; jugar la carta la saca de la mano y pasar también roba', () => {
  let state = deepFreeze(createMatch({ rng: seededRng(3) }));
  const move = getLegalMoves(state)[0];
  const first = playCard(state, move.cardId, move.row, move.col);
  assert.equal(first.ok, true);
  assert.deepEqual([first.state.hands.P1.length, first.state.hands.AI.length], [5, 6], 'P1 jugó una; la IA roba al empezar su turno');
  assert.equal(first.drawn.id, state.decks.AI[0].id, 'roba la carta de arriba de su mazo');
  assert.equal(first.state.decks.AI.length, N - 6);
  assert.equal(first.state.hands.AI.at(-1).id, first.drawn.id);
  assert.equal(state.hands.AI.length, 5, 'el estado anterior no se modifica');

  const second = pass(first.state);
  assert.equal(second.state.hands.P1.length, 6, 'pasar también da paso al rival, que roba');
  assert.equal(second.drawn.id, first.state.decks.P1[0].id);
  assert.equal(second.state.consecutivePasses, 1);

  const ended = pass(second.state);
  assert.equal(ended.state.status, 'finished');
  assert.equal(ended.drawn, null, 'al terminar la partida no se roba');
  assert.equal(ended.state.hands.AI.length, second.state.hands.AI.length);
});

test('con el mazo vacío no se roba y las partidas sin mazos (createGame) no cambian', () => {
  let state = createMatch({ rng: seededRng(9), handSize: N });
  assert.equal(state.decks.P1.length, 0);
  assert.equal(state.hands.P1.length, N);
  const result = pass(state);
  assert.equal(result.drawn, null);
  assert.equal(result.state.hands.AI.length, N);
  const bare = createGame();
  const bareResult = pass(bare);
  assert.equal(bareResult.drawn, null);
  assert.deepEqual(bareResult.state.decks, { P1: [], AI: [] });
  assert.deepEqual(playCard(bare, 'no-existe', 0, 0), { ok: false, error: 'CARD_NOT_IN_HAND' });
});

test('chooseFirstValidMove (IA de referencia de la fase 2) devuelve la primera jugada legal o null', () => {
  const state = createMatch({ rng: seededRng(11), firstPlayer: 'AI' });
  const move = chooseFirstValidMove(state);
  assert.deepEqual(move, getLegalMoves(state)[0]);
  assert.equal(playCard(state, move.cardId, move.row, move.col).ok, true);
  assert.equal(move.col, 4, 'la IA solo puede jugar en su columna al principio');
  assert.equal(chooseFirstValidMove({ ...state, hands: { P1: [], AI: [] } }), null);
  assert.equal(chooseFirstValidMove(pass(pass(state).state).state), null, 'partida terminada');
});

function simulate(game, { ai, human, pokemon }) {
  const random = seededRng(game + 1000);
  const decks = pokemon ? { P1: buildPokemonDeck(pokedex, random), AI: buildPokemonDeck(pokedex, random) } : undefined;
  const deckSize = pokemon ? 15 : N;
  let state = deepFreeze(createMatch({ rng: random, firstPlayer: game % 2 ? 'AI' : 'P1', ...(decks ? { decks } : {}) }));
  const destroyed = { P1: 0, AI: 0 };
  let cardPlays = 0, guard = 0;
  while (state.status === 'playing') {
    assert.ok(++guard < 100, 'la partida no termina');
    const policy = state.current === 'AI' ? ai : human;
    const move = policy(state, random);
    const result = move === null ? pass(state) : playCard(state, move.cardId, move.row, move.col);
    assert.equal(result.ok, true, 'toda jugada elegida debe ser legal');
    if (move !== null) cardPlays++;
    for (const change of result.powerChanges) if (change.kind === 'destroy') destroyed[change.owner]++;
    state = deepFreeze(result.state);
    for (const player of ['P1', 'AI']) {
      const all = [...state.hands[player], ...state.decks[player]];
      assert.equal(new Set(ids(all)).size, all.length, 'sin cartas duplicadas entre mano y mazo');
      const onBoard = state.board.flat().filter(cell => cell.card && cell.owner === player).length;
      assert.equal(all.length + onBoard + destroyed[player], deckSize, 'mano + mazo + tablero + destruidas = mazo de ' + player);
    }
    for (const cell of state.board.flat()) {
      assert.ok(cell.pawns >= 0 && cell.pawns <= 3);
      if (cell.card) assert.ok(cell.card.power + (cell.bonus ?? 0) > 0, 'una carta con poder <= 0 debería haberse destruido');
      else assert.equal(cell.bonus, undefined, 'solo las casillas con carta llevan modificador');
    }
  }
  return { winner: getWinner(state), totals: scoreBoard(state.board).totals, cardPlays };
}

const randomHuman = (state, random) => { const moves = getLegalMoves(state); return moves.length === 0 || random() < 0.1 ? null : moves[Math.floor(random() * moves.length)]; };
const smartAi = state => chooseBestMove(state);

function winRate(games, config) {
  const wins = { P1: 0, AI: 0, draw: 0 };
  let cardPlays = 0;
  for (let game = 0; game < games; game++) { const result = simulate(game, config); wins[result.winner]++; cardPlays += result.cardPlays; }
  return { aiRate: wins.AI / games, humanRate: wins.P1 / games, wins, cardPlays };
}

test('300 partidas con mazos Pokémon: la IA heurística le gana con claridad a un jugador aleatorio y se respetan todos los invariantes', () => {
  const result = winRate(300, { ai: smartAi, human: randomHuman, pokemon: true });
  assert.ok(result.aiRate >= 0.75, 'la IA debería ganar al menos el 75 % (medido: ~91 %): ' + JSON.stringify(result.wins));
  assert.ok(result.humanRate > 0.02, 'el rival aleatorio también gana alguna: ' + JSON.stringify(result.wins));
  assert.ok(result.cardPlays > 300 * 8, 'se juegan cartas de verdad: ' + result.cardPlays);
});

test('300 partidas con el mazo básico (habilidades más frecuentes) respetan los invariantes y la IA domina', () => {
  const result = winRate(300, { ai: smartAi, human: randomHuman, pokemon: false });
  assert.ok(result.aiRate >= 0.7, 'medido: ~86 %: ' + JSON.stringify(result.wins));
});

test('la IA heurística supera claramente a la IA de la fase 2 y enfrentada a sí misma queda equilibrada (sin ventaja por empezar)', () => {
  const versusOld = winRate(300, { ai: smartAi, human: state => chooseFirstValidMove(state), pokemon: true });
  assert.ok(versusOld.aiRate >= 0.65, 'medido: ~84 %: ' + JSON.stringify(versusOld.wins));
  assert.ok(versusOld.aiRate > versusOld.humanRate * 2);
  const mirror = winRate(300, { ai: smartAi, human: smartAi, pokemon: true });
  assert.ok(mirror.aiRate > 0.4 && mirror.aiRate < 0.6, 'el espejo debe estar equilibrado: ' + JSON.stringify(mirror.wins));
});
