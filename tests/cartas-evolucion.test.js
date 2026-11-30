import { test } from 'node:test';
import assert from 'node:assert/strict';

const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const evo = await import(new URL('../src/game/evolution.ts', import.meta.url));
const codec = await import(new URL('../src/online/syncCodec.ts', import.meta.url));
const { ai } = { ai: await import(new URL('../src/game/ai.ts', import.meta.url)) };
const { createGame, playCard, previewPlay, getPlacementError, getLegalMoves, scoreBoard } = engine;
const { setEvolutionCatalog, evolvedForm, canEvolveOnto, evolveCard, evolutionOptions, isEvolutionOf, hasEvolution, EVOLUTIONS } = evo;
const { embeddedPokedex } = await import(new URL('../src/game/embeddedPokedex.ts', import.meta.url));
const { evolutionChoices } = await import(new URL('../src/hooks/useCopyPicker.ts', import.meta.url));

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

test('la tabla de evoluciones cubre Kanto, Johto y Hoenn: líneas, ramas y bebés, sin ciclos y sin salirse de los 386', () => {
  assert.deepEqual(EVOLUTIONS[7], [8]);
  assert.deepEqual(EVOLUTIONS[8], [9]);
  assert.equal(EVOLUTIONS[9], undefined);
  assert.equal(hasEvolution(7), true);
  assert.equal(hasEvolution(9), false);
  assert.deepEqual(EVOLUTIONS[133], [134, 135, 136, 196, 197], 'Eevee: cinco formas');
  assert.deepEqual(EVOLUTIONS[236], [106, 107, 237], 'Tyrogue: tres formas');
  for (const branching of [44, 61, 79, 265, 290, 366]) assert.equal(EVOLUTIONS[branching].length, 2, `el ${branching} tiene dos formas`);
  assert.deepEqual(EVOLUTIONS[172], [25], 'Pichu evoluciona a Pikachu, que luego sigue a Raichu');
  assert.deepEqual(EVOLUTIONS[25], [26]);
  const babies = { 172: 25, 173: 35, 174: 39, 238: 124, 239: 125, 240: 126, 298: 183, 360: 202 };
  for (const [baby, adult] of Object.entries(babies)) assert.ok(EVOLUTIONS[baby].includes(adult), `${baby} -> ${adult}`);
  const multi = Object.values(EVOLUTIONS).filter(list => list.length > 1).length;
  assert.equal(multi, 8, 'ocho Pokémon con varias formas');
  const incoming = {};
  for (const [from, list] of Object.entries(EVOLUTIONS)) {
    assert.deepEqual(list, [...list].sort((a, b) => a - b), 'siempre por orden de Pokédex');
    for (const to of list) {
      assert.ok(to >= 1 && to <= 386 && Number(from) >= 1 && Number(from) <= 386, `${from} -> ${to}`);
      assert.notEqual(Number(from), to);
      incoming[to] = (incoming[to] ?? 0) + 1;
    }
  }
  assert.ok(Object.values(incoming).every(count => count === 1), 'ninguna forma viene de dos Pokémon distintos');
  const depth = id => { let steps = 0; let current = id; const seen = new Set(); const parentOf = new Map(Object.entries(EVOLUTIONS).flatMap(([from, list]) => list.map(to => [to, Number(from)]))); while (parentOf.has(current)) { assert.ok(!seen.has(current), 'ciclo en ' + id); seen.add(current); current = parentOf.get(current); steps++; } return steps; };
  for (let id = 1; id <= 386; id++) assert.ok(depth(id) <= 2, `cadena demasiado larga en ${id}`);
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

/* ---------- Evoluciones con varias formas (Eevee, Tyrogue...) y bebés ---------- */

const cards = embeddedPokedex();
const card = id => cards[id - 1];
const copyOf = (id, n = 2) => ({ ...card(id), id: `${id}#${n}` });

function eeveeScenario() {
  setEvolutionCatalog(cards);
  const base = createGame({ hands: { P1: [copyOf(133), card(16)], AI: [card(7)] } });
  return withCell(base, 1, 0, { owner: 'P1', pawns: 0, card: card(133) });
}

test('sin elegir forma, una evolución con ramas va a la primera (la de menor número de Pokédex); con elección, a la elegida', () => {
  const state = eeveeScenario();
  assert.equal(getPlacementError(state, '133#2', 1, 0), null);
  assert.equal(playCard(state, '133#2', 1, 0).evolution.to.name, 'Vaporeon');
  for (const [into, name] of [['134', 'Vaporeon'], ['135', 'Jolteon'], ['136', 'Flareon'], ['196', 'Espeon'], ['197', 'Umbreon']]) {
    const result = playCard(state, '133#2', 1, 0, undefined, into);
    assert.equal(result.ok, true, name);
    assert.equal(result.evolution.to.name, name);
    assert.equal(result.state.board[1][0].card.id, into, 'en el tablero queda la forma elegida');
    assert.ok(result.state.board[1][0].card.power > card(133).power, 'evolucionar siempre sube el poder');
    assert.equal(previewPlay(state, '133#2', 1, 0, undefined, into).evolution.to.name, name, 'la vista previa enseña la elegida');
  }
});

test('elegir una forma que no es de ese Pokémon, o elegir forma al jugar en una casilla vacía, se rechaza', () => {
  const state = eeveeScenario();
  for (const into of ['25', '133', '1', '999', 'abc', '']) assert.equal(getPlacementError(state, '133#2', 1, 0, undefined, into), 'INVALID_EVOLUTION', JSON.stringify(into));
  assert.equal(playCard(state, '133#2', 1, 0, undefined, '25').ok, false);
  assert.equal(getPlacementError(state, '16', 0, 0, undefined, '134'), 'INVALID_EVOLUTION', 'en una casilla vacía no hay nada que evolucionar');
  const squirtleState = scenario();
  assert.equal(getPlacementError(squirtleState, '7#2', 1, 0, undefined, '8'), null, 'con una sola forma se puede indicar o no');
  assert.equal(getPlacementError(squirtleState, '7#2', 1, 0, undefined, '9'), 'INVALID_EVOLUTION');
  setEvolutionCatalog(cards);
  assert.equal(isEvolutionOf(card(133), '135'), true);
  assert.equal(isEvolutionOf(card(133), '25'), false);
  assert.deepEqual(evolutionOptions(card(133)).map(form => form.name), ['Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon']);
  assert.deepEqual(evolutionOptions(card(9)), []);
  assert.equal(evolvedForm(card(133), '9'), null, 'una forma que no le corresponde no sale');
});

test('las jugadas legales incluyen una por cada forma posible; con una sola forma, una sola jugada', () => {
  const state = eeveeScenario();
  const moves = getLegalMoves(state).filter(move => move.cardId === '133#2' && move.row === 1 && move.col === 0);
  assert.deepEqual(moves.map(move => move.into), ['134', '135', '136', '196', '197']);
  const single = getLegalMoves(scenario()).filter(move => move.cardId === '7#2' && move.row === 1 && move.col === 0);
  assert.equal(single.length, 1);
  assert.equal(single[0].into, undefined);
  assert.equal(getLegalMoves(state).filter(move => move.cardId === '16' && move.into !== undefined).length, 0, 'las demás cartas no llevan forma');
});

test('la IA elige entre las formas la que mejor le sale y la jugada se puede ejecutar tal cual', () => {
  const state = eeveeScenario();
  const evaluated = ai.evaluateMoves(state).filter(entry => entry.move.cardId === '133#2' && entry.move.row === 1 && entry.move.col === 0);
  assert.equal(evaluated.length, 5, 'las cinco formas se evalúan');
  const chosen = ai.chooseBestMove({ ...state, current: 'P1' }, 0);
  assert.ok(chosen !== null);
  const result = playCard(state, chosen.cardId, chosen.row, chosen.col, chosen.copy, chosen.into);
  assert.equal(result.ok, true);
  if (chosen.cardId === '133#2') assert.ok(['134', '135', '136', '196', '197'].includes(chosen.into));
});

test('evolutionChoices: pregunta solo cuando hay varias formas y la jugada es legal', () => {
  const state = eeveeScenario();
  assert.deepEqual(evolutionChoices(state, '133#2', 1, 0).map(form => form.id), ['134', '135', '136', '196', '197']);
  assert.deepEqual(evolutionChoices(state, '133#2', 0, 0), [], 'en una casilla vacía no hay que elegir forma');
  assert.deepEqual(evolutionChoices(state, '16', 1, 0), [], 'otra carta distinta no evoluciona esa casilla');
  assert.deepEqual(evolutionChoices(scenario(), '7#2', 1, 0), [], 'con una sola forma no hay nada que elegir');
  assert.deepEqual(evolutionChoices({ ...state, status: 'finished' }, '133#2', 1, 0), []);
});

test('bebés: Pichu evoluciona a Pikachu y este a Raichu, siempre más fuerte que la forma anterior', () => {
  setEvolutionCatalog(cards);
  const pichu = card(172);
  const pikachu = card(25);
  const raichu = card(26);
  assert.ok(pikachu.power > pichu.power && raichu.power > pikachu.power, `poder ${pichu.power} -> ${pikachu.power} -> ${raichu.power}`);
  assert.ok(pikachu.cost >= pichu.cost && raichu.cost >= pikachu.cost);
  assert.ok(pikachu.influencePattern.length >= pichu.influencePattern.length && raichu.influencePattern.length >= pikachu.influencePattern.length);
  assert.equal(evolvedForm(pichu).name, 'Pikachu');
  assert.equal(evolvedForm(pikachu).name, 'Raichu');
  assert.equal(canEvolveOnto(pichu, { ...pichu, id: '172#2' }), true);
  assert.equal(canEvolveOnto(pichu, pikachu), false, 'un Pikachu no evoluciona a un Pichu: no hay evoluciones hacia atrás');
  const base = createGame({ hands: { P1: [copyOf(172), copyOf(25)], AI: [card(7)] } });
  let state = withCell(base, 1, 0, { owner: 'P1', pawns: 0, card: pichu });
  const first = playCard(state, '172#2', 1, 0);
  assert.equal(first.state.board[1][0].card.name, 'Pikachu');
  state = withCell({ ...first.state, current: 'P1' }, 0, 0, { owner: 'P1', pawns: 1, card: null });
  const second = playCard(state, '25#2', 1, 0);
  assert.equal(second.ok, true);
  assert.equal(second.state.board[1][0].card.name, 'Raichu');
});

test('Pokémon de Johto y Hoenn: ninguna evolución es peor que la anterior, y los tipos nuevos (Acero y Siniestro) existen', () => {
  for (const [from, list] of Object.entries(EVOLUTIONS)) for (const to of list) {
    const before = card(Number(from));
    const after = card(to);
    assert.ok(after.power > before.power && after.cost >= before.cost && after.influencePattern.length >= before.influencePattern.length, `${before.name} -> ${after.name}`);
  }
  const types = new Set(cards.map(item => item.primaryType));
  for (const type of ['steel', 'dark']) assert.ok(types.has(type), type);
  assert.equal(card(208).primaryType, 'steel');
  assert.equal(card(215).primaryType, 'dark');
});
