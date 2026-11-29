import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const updates = await import(new URL('../src/online/matchUpdates.ts', import.meta.url));
const codec = await import(new URL('../src/online/syncCodec.ts', import.meta.url));
const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));

const { publicStatePath, privateHandPath, presencePath, roomRoot, onlineDeckProblem, dealOpeningHand, hostStartUpdate, guestStartUpdate, turnUpdate } = updates;
const { decodePublicState, decodePrivateHand, makeLastMove } = codec;
const { pokemonToCard, buildPokemonDeck } = pokemon;
const { createMatch, playCard, getLegalMoves, pass } = engine;

const collection = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemonToCard);
const wire = value => JSON.parse(JSON.stringify(value));
const deck = seed => buildPokemonDeck(collection, seededRng(seed));

test('las rutas de la sala cuelgan de rooms/{código} y cada mano privada del id de su jugador', () => {
  assert.equal(roomRoot('KNT42'), 'rooms/KNT42');
  assert.equal(publicStatePath('KNT42'), 'rooms/KNT42/publicState');
  assert.equal(privateHandPath('KNT42', 'pabc'), 'rooms/KNT42/privateHands/pabc');
  assert.equal(presencePath('KNT42', 'pabc'), 'rooms/KNT42/presence/pabc');
});

test('un mazo online válido tiene 15 cartas distintas; si no, se explica el motivo', () => {
  assert.equal(onlineDeckProblem(deck(1)), null);
  assert.match(onlineDeckProblem(deck(1).slice(0, 10)), /15 cartas/);
  assert.match(onlineDeckProblem([...deck(1).slice(0, 14), deck(1)[0]]), /repetidas/);
  assert.match(onlineDeckProblem([...deck(1).slice(0, 14), { id: 'x', name: 'Rota', cost: 9, power: 1, influencePattern: [[0, 1]] }]), /Rota/);
});

test('el reparto inicial baraja y da 5 cartas en mano y 10 en el mazo, sin perder ni duplicar ninguna', () => {
  const cards = deck(2);
  const dealt = dealOpeningHand(cards, seededRng(9));
  assert.equal(dealt.hand.length, 5);
  assert.equal(dealt.deck.length, 10);
  assert.deepEqual([...dealt.hand, ...dealt.deck].map(c => c.id).sort(), cards.map(c => c.id).sort());
  assert.notDeepEqual(dealt.hand.map(c => c.id), cards.slice(0, 5).map(c => c.id).sort(), 'la mano no es simplemente las 5 primeras ordenadas');
  assert.deepEqual(dealOpeningHand(cards, seededRng(9)), dealt, 'mismo generador, mismo reparto');
});

test('el anfitrión solo escribe su propia mano privada al crear la sala', () => {
  const dealt = dealOpeningHand(deck(3), seededRng(1));
  const update = hostStartUpdate('KNT42', 'phost', dealt);
  assert.deepEqual(Object.keys(update), ['rooms/KNT42/privateHands/phost']);
  assert.deepEqual(decodePrivateHand(wire(update['rooms/KNT42/privateHands/phost'])), dealt);
});

test('el invitado, al entrar, pasa la sala a playing y escribe su mano, el estado público inicial y la marca de partida iniciada, y nada de la mano del anfitrión', () => {
  const dealt = dealOpeningHand(deck(4), seededRng(2));
  const update = guestStartUpdate('KNT42', 'pguest', dealt, 123, { guestName: 'Misty' });
  assert.deepEqual(Object.keys(update).sort(), ['lobby/KNT42', 'rooms/KNT42/gameState', 'rooms/KNT42/guestName', 'rooms/KNT42/privateHands/pguest', 'rooms/KNT42/publicState', 'rooms/KNT42/status', 'rooms/KNT42/updatedAt']);
  assert.equal(update['rooms/KNT42/status'], 'playing');
  assert.equal(update['rooms/KNT42/guestName'], 'Misty');
  assert.equal('rooms/KNT42/guestName' in guestStartUpdate('KNT42', 'pguest', dealt, 123, { guestName: '' }), false, 'sin nombre no se escribe (Firebase rechaza undefined)');
  assert.equal('rooms/KNT42/guestName' in guestStartUpdate('KNT42', 'pguest', dealt, 123), false);
  assert.equal(update['lobby/KNT42'], null, 'al entrar, la sala se retira del lobby público (null borra el nodo)');
  assert.deepEqual(update['rooms/KNT42/gameState'], { started: true });
  assert.equal(update['rooms/KNT42/updatedAt'], 123);
  const pub = decodePublicState(wire(update['rooms/KNT42/publicState']));
  assert.equal(pub.current, 'P1');
  assert.equal(pub.status, 'playing');
  assert.deepEqual(pub.handCounts, { P1: 6, AI: 5 });
  assert.deepEqual(pub.deckCounts, { P1: 9, AI: 10 });
  assert.equal(pub.last, null);
  assert.deepEqual(decodePrivateHand(wire(update['rooms/KNT42/privateHands/pguest'])), dealt);
  assert.equal(JSON.stringify(update['rooms/KNT42/publicState']).includes('privateHands'), false);
});

test('tras un turno se publica el estado, la mano propia y la hora; solo si acabó se marca la sala como terminada', () => {
  let game = createMatch({ rng: seededRng(1) });
  const move = getLegalMoves(game)[0];
  const played = playCard(game, move.cardId, move.row, move.col);
  const last = makeLastMove('P1', { cardName: 'x', row: move.row, col: move.col }, played.powerChanges);
  const mine = { hand: played.state.hands.P1, deck: played.state.decks.P1 };
  const update = turnUpdate('KNT42', 'phost', played.state, last, mine, 5);
  assert.deepEqual(Object.keys(update).sort(), ['rooms/KNT42/privateHands/phost', 'rooms/KNT42/publicState', 'rooms/KNT42/updatedAt']);
  game = pass(pass(createMatch()).state).state;
  const finished = turnUpdate('KNT42', 'pguest', game, makeLastMove('AI', null), { hand: [], deck: [] }, 6);
  assert.equal(finished['rooms/KNT42/status'], 'finished');
  assert.deepEqual(finished['rooms/KNT42/privateHands/pguest'], {}, 'una mano vacía es un objeto vacío (Firebase lo borra)');
});
