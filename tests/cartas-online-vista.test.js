import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const view = await import(new URL('../src/online/matchView.ts', import.meta.url));
const codec = await import(new URL('../src/online/syncCodec.ts', import.meta.url));
const seats = await import(new URL('../src/online/seats.ts', import.meta.url));
const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const { seededRng, shuffle } = await import(new URL('../src/game/deck.ts', import.meta.url));

const { mirrorBoard, mirrorState, viewOf, mirrorCol, canonicalCol, initialCanonicalState, reconcilePrivate, buildCanonicalState, placeholderCards } = view;
const { encodePublicState, decodePublicState, makeLastMove } = codec;
const { toEngine } = seats;
const { createMatch, getLegalMoves, playCard, pass, scoreBoard, otherPlayer } = engine;
const { pokemonToCard, buildPokemonDeck } = pokemon;

const collection = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemonToCard);
const wire = value => JSON.parse(JSON.stringify(value));
const strip = board => board.map(row => row.map(cell => { const { bonus, ...rest } = cell; return bonus ? cell : rest; }));

function randomMatch(seed) {
  const rng = seededRng(seed);
  return { rng, game: createMatch({ decks: { P1: buildPokemonDeck(collection, rng), AI: buildPokemonDeck(collection, rng) }, rng }) };
}

test('espejar es una involución: dos veces devuelve el estado original', () => {
  const { rng, game } = randomMatch(1);
  let state = game;
  for (let turn = 0; turn < 10; turn++) {
    const moves = getLegalMoves(state);
    if (moves.length === 0) break;
    const move = moves[Math.floor(rng() * moves.length)];
    state = playCard(state, move.cardId, move.row, move.col).state;
  }
  assert.deepEqual(mirrorState(mirrorState(state)), state);
  assert.deepEqual(viewOf('P1', state), state);
  assert.deepEqual(viewOf('P2', viewOf('P2', state)), state);
  assert.equal(mirrorCol(0), 4);
  assert.equal(canonicalCol('P1', 1), 1);
  assert.equal(canonicalCol('P2', 1), 3);
});

test('la vista del invitado empieza como la del anfitrión: sus peones en la columna 0 y los del rival en la 4', () => {
  const board = viewOf('P2', createMatch()).board;
  for (const row of board) {
    assert.equal(row[0].owner, 'P1');
    assert.equal(row[4].owner, 'AI');
  }
});

test('el espejo es una simetría del motor: jugar en la vista da lo mismo que jugar en el estado canónico', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const { rng, game } = randomMatch(seed);
    let state = game;
    for (let turn = 0; turn < 24 && state.status === 'playing'; turn++) {
      const moves = getLegalMoves(state);
      if (moves.length === 0) { state = pass(state).state; continue; }
      const move = moves[Math.floor(rng() * moves.length)];
      const direct = playCard(state, move.cardId, move.row, move.col);
      const mirrored = viewOf('P2', state);
      const equivalent = playCard(mirrored, move.cardId, move.row, mirrorCol(move.col));
      if (state.current === 'AI') {
        assert.equal(equivalent.ok, true, `semilla ${seed}`);
        assert.deepEqual(strip(viewOf('P2', equivalent.state).board), strip(direct.state.board), `semilla ${seed}, turno ${turn}`);
        assert.deepEqual(viewOf('P2', equivalent.state).hands, direct.state.hands);
        assert.deepEqual(viewOf('P2', equivalent.state).decks, direct.state.decks);
      }
      state = direct.state;
    }
    const mirroredScore = scoreBoard(mirrorBoard(state.board));
    const score = scoreBoard(state.board);
    assert.deepEqual(mirroredScore.totals, { P1: score.totals.AI, AI: score.totals.P1 }, 'los puntos se intercambian');
  }
});

test('el estado inicial: el anfitrión (P1) empieza con 6 cartas (5 + robo) y el invitado con 5', () => {
  const state = initialCanonicalState(15, 15);
  assert.equal(state.current, 'P1');
  assert.equal(state.turn, 0);
  assert.equal(state.hands.P1.length, 6);
  assert.equal(state.hands.AI.length, 5);
  assert.equal(state.decks.P1.length, 9);
  assert.equal(state.decks.AI.length, 10);
  assert.equal(initialCanonicalState(16, 15).decks.P1.length, 10, 'el mazo básico de 16 cartas también cuenta');
});

test('reconciliar la mano: roba de mi mazo las cartas que el público dice que me faltan y rechaza lo que no cuadra', () => {
  const cards = placeholderCards(10, 'x');
  const mine = { hand: cards.slice(0, 5), deck: cards.slice(5) };
  assert.deepEqual(reconcilePrivate(mine, 5, 5), mine);
  const drawn = reconcilePrivate(mine, 6, 4);
  assert.deepEqual(drawn.hand.map(card => card.id), cards.slice(0, 6).map(card => card.id));
  assert.deepEqual(drawn.deck.map(card => card.id), cards.slice(6).map(card => card.id));
  assert.equal(reconcilePrivate(mine, 4, 5), null, 'más cartas de las anunciadas');
  assert.equal(reconcilePrivate(mine, 6, 5), null, 'el mazo no coincide');
  assert.equal(reconcilePrivate({ hand: cards.slice(0, 5), deck: [] }, 6, 0), null, 'mazo vacío y falta una carta');
  assert.equal(reconcilePrivate({ hand: cards.slice(0, 5), deck: [] }, 5, 0).hand.length, 5, 'con el mazo vacío no se roba');
});

/** Un cliente: solo ve el estado público (por Firebase) y su propio nodo privado. Devuelve el nuevo público y su mano, o null si no es su turno. */
function clientTurn(seat, publicRaw, mine, rng) {
  const decoded = decodePublicState(publicRaw);
  assert.ok(decoded !== null, 'el público se entiende');
  const built = buildCanonicalState(decoded, seat, mine);
  assert.ok(built !== null, `la mano de ${seat} cuadra con el público`);
  if (built.state.status === 'finished' || built.state.current !== toEngine(seat)) return { publicRaw, mine: built.mine, played: false };
  const myView = viewOf(seat, built.state);
  const moves = getLegalMoves(myView);
  const player = built.state.current;
  let result;
  let last;
  if (moves.length === 0 || rng() < 0.08) {
    result = pass(myView);
    last = makeLastMove(player, null);
  } else {
    const move = moves[Math.floor(rng() * moves.length)];
    const card = myView.hands.P1.find(item => item.id === move.cardId);
    result = playCard(myView, move.cardId, move.row, move.col);
    last = makeLastMove(player, { cardName: card.name, row: move.row, col: canonicalCol(seat, move.col) }, result.powerChanges);
  }
  assert.equal(result.ok, true);
  const canonical = viewOf(seat, result.state);
  return { publicRaw: wire(encodePublicState(canonical, last)), mine: { hand: result.state.hands.P1, deck: result.state.decks.P1 }, played: true };
}

test('partida completa entre dos clientes que solo comparten el estado público: las manos siempre cuadran y termina', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const rng = seededRng(seed * 31);
    const deckOf = () => shuffle(buildPokemonDeck(collection, rng), rng);
    const hostDeck = deckOf();
    const guestDeck = deckOf();
    let host = { hand: hostDeck.slice(0, 5), deck: hostDeck.slice(5) };
    let guest = { hand: guestDeck.slice(0, 5), deck: guestDeck.slice(5) };
    let publicRaw = wire(encodePublicState(initialCanonicalState(hostDeck.length, guestDeck.length), null));
    let plays = 0;
    for (let step = 0; step < 400; step++) {
      const decoded = decodePublicState(publicRaw);
      if (decoded.status === 'finished') break;
      const seat = decoded.current === 'P1' ? 'P1' : 'P2';
      const turn = clientTurn(seat, publicRaw, seat === 'P1' ? host : guest, rng);
      assert.equal(turn.played, true, `le toca a ${seat}`);
      if (seat === 'P1') host = turn.mine; else guest = turn.mine;
      publicRaw = turn.publicRaw;
      plays++;
    }
    const end = decodePublicState(publicRaw);
    assert.equal(end.status, 'finished', `semilla ${seed} terminó en ${plays} turnos`);
    const hostEnd = clientTurn('P1', publicRaw, host, rng);
    const guestEnd = clientTurn('P2', publicRaw, guest, rng);
    assert.equal(hostEnd.played || guestEnd.played, false);
    assert.deepEqual(strip(buildCanonicalState(end, 'P1', host).state.board), strip(buildCanonicalState(end, 'P2', guest).state.board), 'los dos ven el mismo tablero final');
    const totals = scoreBoard(end.board).totals;
    assert.ok(totals.P1 >= 0 && totals.AI >= 0);
  }
});

test('manipular el público para anunciar una mano distinta a la real se detecta (el cliente no inventa cartas)', () => {
  const rng = seededRng(77);
  const deck = shuffle(buildPokemonDeck(collection, rng), rng);
  const mine = { hand: deck.slice(0, 5), deck: deck.slice(5) };
  const raw = wire(encodePublicState(initialCanonicalState(15, 15), null));
  assert.ok(buildCanonicalState(decodePublicState(raw), 'P1', mine) !== null);
  const cheated = wire(raw);
  cheated.hands.P1 = 9;
  assert.equal(buildCanonicalState(decodePublicState(cheated), 'P1', mine), null);
  assert.equal(otherPlayer('P1'), 'AI');
});
