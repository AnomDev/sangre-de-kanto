import { test } from 'node:test';
import assert from 'node:assert/strict';

const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const evo = await import(new URL('../src/game/evolution.ts', import.meta.url));
const codec = await import(new URL('../src/online/syncCodec.ts', import.meta.url));
const { ai } = { ai: await import(new URL('../src/game/ai.ts', import.meta.url)) };
const { createGame, playCard, previewPlay, getPlacementError, getLegalMoves, scoreBoard } = engine;
const { setEvolutionCatalog, evolvedForm, canEvolveOnto, evolveCard, EVOLUTIONS } = evo;

const squirtle = { id: '7', name: 'Squirtle', primaryType: 'water', cost: 1, power: 3, influencePattern: [[0, 1]] };
const wartortle = { id: '8', name: 'Wartortle', primaryType: 'water', cost: 2, power: 4, influencePattern: [[0, 1], [-1, 0], [1, 0]] };
const blastoise = { id: '9', name: 'Blastoise', primaryType: 'water', cost: 3, power: 5, influencePattern: [[0, 1]], ability: { type: 'ROW_COMMANDER', value: 1 } };
const copy = { ...squirtle, id: '7#2' };
const pidgey = { id: '16', name: 'Pidgey', primaryType: 'flying', cost: 1, power: 2, influencePattern: [[0, 1]] };

const withCell = (state, row, col, cell) => ({ ...state, board: state.board.map((cells, r) => (r === row ? cells.map((old, c) => (c === col ? cell : old)) : cells)) });

function scenario() {
  setEvolutionCatalog([squirtle, wartortle, blastoise, pidgey]);
  const base = createGame({ hands: { P1: [copy, pidgey], AI: [squirtle] } });
  return withCell(base, 1, 0, { owner: 'P1', pawns: 0, card: squirtle });
}

test('la tabla de evoluciones cubre las líneas de la primera generación sin ciclos', () => {
  assert.equal(EVOLUTIONS[7], 8);
  assert.equal(EVOLUTIONS[8], 9);
  assert.equal(EVOLUTIONS[9], undefined);
  assert.equal(EVOLUTIONS[133], undefined);
  for (const [from, to] of Object.entries(EVOLUTIONS)) {
    assert.ok(Number(to) > Number(from) && Number(to) <= 151, `${from} -> ${to}`);
  }
});

test('sin catálogo no hay evoluciones; con catálogo, la copia #2 evoluciona igual que la original', () => {
  setEvolutionCatalog(null);
  assert.equal(evolvedForm(squirtle), null);
  assert.equal(canEvolveOnto(squirtle, copy), false);
  setEvolutionCatalog([squirtle, wartortle, blastoise]);
  assert.equal(evolvedForm(copy).id, '8');
  assert.equal(canEvolveOnto(squirtle, copy), true);
  assert.equal(canEvolveOnto(squirtle, wartortle), false);
  assert.equal(canEvolveOnto(blastoise, blastoise), false);
  assert.equal(canEvolveOnto(squirtle, pidgey), false);
});

test('evolucionar nunca baja ni iguala el poder base de la carta del tablero', () => {
  setEvolutionCatalog([squirtle, { ...wartortle, power: 2 }, blastoise]);
  assert.equal(evolveCard({ id: '7', power: 3 }).power, 4);
  setEvolutionCatalog([squirtle, wartortle, blastoise]);
  assert.equal(evolveCard({ id: '7', power: 3 }).power, 4);
  assert.equal(evolveCard({ id: '7', power: 6 }).power, 7);
});

test('jugar una copia sobre tu carta la evoluciona sin pagar peones y gasta la carta de la mano', () => {
  const state = scenario();
  assert.equal(getPlacementError(state, '7#2', 1, 0), null);
  const result = playCard(state, '7#2', 1, 0);
  assert.equal(result.ok, true);
  assert.equal(result.evolution.from.id, '7');
  assert.equal(result.evolution.to.id, '8');
  const cell = result.state.board[1][0];
  assert.equal(cell.card.id, '8');
  assert.equal(cell.owner, 'P1');
  assert.equal(cell.pawns, 0);
  assert.deepEqual(result.state.hands.P1.map((item) => item.id), ['16']);
  assert.equal(result.state.current, 'AI');
});

test('la forma evolucionada expande su propia influencia y conserva el modificador de poder', () => {
  const state = withCell(scenario(), 1, 0, { owner: 'P1', pawns: 0, card: squirtle, bonus: 2 });
  const result = playCard(state, '7#2', 1, 0);
  assert.equal(result.state.board[1][0].bonus, 2);
  assert.equal(result.state.board[1][0].card.power, 4);
  assert.equal(result.state.board[1][1].owner, 'P1', 'el patrón de Wartortle llega a la casilla de la derecha');
  assert.ok(result.changes.some((change) => change.row === 1 && change.col === 1));
  assert.ok(result.changes.some((change) => change.row === 0 && change.col === 0 && change.after.pawns === 2));
});

test('la habilidad de la forma evolucionada se ejecuta al evolucionar', () => {
  setEvolutionCatalog([squirtle, wartortle, blastoise, pidgey]);
  let state = createGame({ hands: { P1: [{ ...wartortle, id: '8#2' }], AI: [squirtle] } });
  state = withCell(state, 1, 0, { owner: 'P1', pawns: 0, card: wartortle });
  state = withCell(state, 1, 2, { owner: 'P1', pawns: 0, card: pidgey });
  const result = playCard(state, '8#2', 1, 0);
  assert.equal(result.state.board[1][0].card.id, '9');
  assert.equal(result.state.board[1][2].bonus, 1, 'ROW_COMMANDER de Blastoise mejora a la aliada de la fila');
  assert.equal(result.powerChanges.length, 1);
});

test('no se puede evolucionar: carta rival, otro Pokémon, forma final o carta no evolucionable', () => {
  const state = scenario();
  const rivalOwned = withCell(state, 1, 0, { owner: 'AI', pawns: 0, card: squirtle });
  assert.equal(getPlacementError(rivalOwned, '7#2', 1, 0), 'CELL_OCCUPIED');
  assert.equal(getPlacementError(state, '16', 1, 0), 'CELL_OCCUPIED');
  const final = withCell(state, 1, 0, { owner: 'P1', pawns: 0, card: blastoise });
  const finalHand = { ...final, hands: { ...final.hands, P1: [{ ...blastoise, id: '9#2' }] } };
  assert.equal(getPlacementError(finalHand, '9#2', 1, 0), 'CELL_OCCUPIED');
  assert.equal(playCard(rivalOwned, '7#2', 1, 0).ok, false);
});

test('previewPlay anuncia la misma evolución que playCard sin tocar el estado', () => {
  const state = scenario();
  const before = JSON.stringify(state);
  const preview = previewPlay(state, '7#2', 1, 0);
  const played = playCard(state, '7#2', 1, 0);
  assert.equal(JSON.stringify(state), before);
  assert.equal(preview.ok, true);
  assert.equal(preview.evolution.to.id, played.evolution.to.id);
  assert.deepEqual(preview.board[1][0].card, played.state.board[1][0].card);
});

test('getLegalMoves incluye la evolución y la puntuación sube con la carta nueva', () => {
  const state = scenario();
  assert.ok(getLegalMoves(state).some((move) => move.cardId === '7#2' && move.row === 1 && move.col === 0));
  const result = playCard(state, '7#2', 1, 0);
  assert.ok(scoreBoard(result.state.board).rows[1].P1 > scoreBoard(state.board).rows[1].P1);
});

test('la IA también puede evolucionar sus cartas', () => {
  setEvolutionCatalog([squirtle, wartortle, blastoise]);
  let state = createGame({ hands: { P1: [pidgey], AI: [copy] }, firstPlayer: 'AI' });
  state = withCell(state, 1, 4, { owner: 'AI', pawns: 0, card: squirtle });
  state = withCell(state, 0, 4, { owner: null, pawns: 0, card: null });
  state = withCell(state, 2, 4, { owner: null, pawns: 0, card: null });
  assert.deepEqual(getLegalMoves(state), [{ cardId: '7#2', row: 1, col: 4 }]);
  const move = ai.chooseBestMove(state);
  assert.deepEqual(move, { cardId: '7#2', row: 1, col: 4 });
  assert.equal(playCard(state, '7#2', 1, 4).state.board[1][4].card.id, '8');
});

test('online: la última jugada publica la evolución y se lee igual; sin ella el formato no cambia', () => {
  const last = codec.makeLastMove('P1', { cardName: 'Squirtle', row: 1, col: 0 }, [], 'Wartortle');
  assert.equal(last.evolvedInto, 'Wartortle');
  const state = scenario();
  const published = codec.encodePublicState(state, last);
  assert.equal(published.last.e, 'Wartortle');
  assert.equal(codec.decodePublicState(JSON.parse(JSON.stringify(published))).last.evolvedInto, 'Wartortle');
  const plain = codec.encodePublicState(state, codec.makeLastMove('P1', { cardName: 'Squirtle', row: 1, col: 0 }));
  assert.equal('e' in plain.last, false);
  const evolved = playCard(state, '7#2', 1, 0).state;
  const roundTrip = codec.decodePublicState(JSON.parse(JSON.stringify(codec.encodePublicState(evolved, last))));
  assert.equal(roundTrip.board[1][0].card.id, '8');
  assert.equal(roundTrip.board[1][0].card.power, 4);
});
