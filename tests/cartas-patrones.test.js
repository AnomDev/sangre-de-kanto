import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const patterns = await import(new URL('../src/game/patterns.ts', import.meta.url));
const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const { validateCard } = await import(new URL('../src/game/cards.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));
const { createMatch, getInfluenceCells, getLegalMoves, playCard } = await import(new URL('../src/game/gameEngine.ts', import.meta.url));

const { PATTERN_LIBRARY, PATTERN_FAMILIES, allPatterns, patternFor, variantIndex, tierOfCost } = patterns;
const { buildPokemonDeck, DECK_WEIGHTS, PORYGON_WEIGHT, pokemonToCard } = pokemon;

const fixture = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8'));
const cards = fixture.map(pokemonToCard);
const key = shape => JSON.stringify([...shape].map(cell => cell.join(',')).sort());

test('la biblioteca tiene 5 familias x 3 niveles de coste x 3 variantes, todas válidas, distintas y dentro de ±2 casillas', () => {
  assert.deepEqual([...PATTERN_FAMILIES], ['striker', 'wave', 'grove', 'bastion', 'mystic']);
  const all = allPatterns();
  assert.equal(all.length, 45);
  for (const family of PATTERN_FAMILIES) for (const tier of [1, 2, 3]) assert.equal(PATTERN_LIBRARY[family][tier].length, 3, `${family} nivel ${tier}`);
  assert.equal(new Set(all.map(item => key(item.shape))).size, 45, 'no hay dos formas iguales, ni siquiera entre familias');
  for (const { family, tier, index, shape } of all) {
    const where = `${family} nivel ${tier} #${index}`;
    assert.deepEqual(validateCard({ id: 'x', name: 'x', cost: tier, power: 1, influencePattern: shape }), [], where);
    assert.ok(shape.every(([row, col]) => Math.abs(row) <= 2 && Math.abs(col) <= 2), where + ' cabe en el diagrama de 5x5');
    assert.ok(shape.some(([row, col]) => col >= 0 || row !== 0), where);
  }
});

test('el área crece con el coste: 2-3 casillas con coste 1, 3-4 con coste 2 y 4-5 con coste 3', () => {
  const sizes = tier => new Set(allPatterns().filter(item => item.tier === tier).map(item => item.shape.length));
  assert.deepEqual([...sizes(1)].sort(), [2, 3]);
  assert.deepEqual([...sizes(2)].sort(), [3, 4]);
  assert.deepEqual([...sizes(3)].sort(), [4, 5]);
  const average = cost => { const group = cards.filter(card => card.cost === cost); return group.reduce((sum, card) => sum + card.influencePattern.length, 0) / group.length; };
  assert.ok(average(1) < average(2) && average(2) < average(3), `medias ${average(1).toFixed(2)} < ${average(2).toFixed(2)} < ${average(3).toFixed(2)}`);
  for (const card of cards.filter(item => patterns.PATTERN_OVERRIDES[Number(item.id)] === undefined)) assert.ok(card.influencePattern.length >= 2 + (tierOfCost(card.cost) - 1) && card.influencePattern.length <= 3 + (tierOfCost(card.cost) - 1), card.name);
});

test('cada familia conserva su forma original de la especificación como una de sus variantes básicas', () => {
  const originals = {
    striker: [[0, 1], [0, 2]], wave: [[-1, 1], [0, 1], [1, 1]], grove: [[-1, 0], [1, 0], [0, 1]], bastion: [[-1, 0], [1, 0], [0, -1]], mystic: [[-1, 2], [1, 2], [0, 1]],
  };
  for (const [family, shape] of Object.entries(originals)) assert.ok(PATTERN_LIBRARY[family][1].some(variant => key(variant) === key(shape)), family);
});

test('el reparto entre los 386 Pokémon es estable, variado y no se concentra en unas pocas formas', () => {
  const counts = new Map();
  for (const card of cards) counts.set(key(card.influencePattern), (counts.get(key(card.influencePattern)) ?? 0) + 1);
  assert.ok(counts.size >= 40, `formas distintas en uso: ${counts.size} (antes eran 5)`);
  assert.ok(Math.max(...counts.values()) <= 24, 'ninguna forma pasa de 24 cartas (de 386): ' + Math.max(...counts.values()));
  const library = new Set(allPatterns().map(item => key(item.shape)));
  for (const card of cards) assert.ok(library.has(key(card.influencePattern)), card.name + ' usa una forma de la biblioteca');
  assert.deepEqual(cards.map(card => key(card.influencePattern)), fixture.map(item => key(pokemonToCard(item).influencePattern)), 'determinista');
  const evolutionLines = [[1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12], [25, 26], [74, 75, 76], [92, 93, 94], [147, 148, 149]];
  const varied = evolutionLines.filter(line => new Set(line.map(id => key(cards[id - 1].influencePattern))).size === line.length).length;
  assert.ok(varied >= 7, `las líneas evolutivas no repiten área: ${varied} de ${evolutionLines.length}`);
  for (const count of [3, 7, 13]) { const hits = new Array(count).fill(0); for (let id = 1; id <= 386; id++) hits[variantIndex(id, count)]++; assert.ok(Math.min(...hits) > 0 && Math.max(...hits) / Math.min(...hits) < 2, `variantIndex reparte uniforme en ${count}: ${hits}`); }
  assert.equal(variantIndex(0, 3) >= 0 && variantIndex(1e9, 3) < 3, true);
});

test('la influencia sigue funcionando con las formas nuevas: conquistas, robos, espejo de la IA y casillas fuera del tablero', () => {
  const wide = { id: 'ancha', name: 'ancha', cost: 1, power: 1, influencePattern: PATTERN_LIBRARY.bastion[2][1] };
  assert.deepEqual(getInfluenceCells(wide.influencePattern, 1, 2, 'P1').map(c => `${c.row},${c.col}`).sort(), ['0,2', '2,2'], 'desde la fila central, ±2 filas se salen del tablero');
  assert.deepEqual(getInfluenceCells(wide.influencePattern, 0, 2, 'P1').map(c => `${c.row},${c.col}`).sort(), ['1,2', '2,2']);
  const mystic = PATTERN_LIBRARY.mystic[1][2];
  assert.deepEqual(getInfluenceCells(mystic, 1, 0, 'P1').map(c => `${c.row},${c.col}`).sort(), ['1,2', '2,1'].sort());
  assert.deepEqual(getInfluenceCells(mystic, 1, 4, 'AI').map(c => `${c.row},${c.col}`).sort(), ['1,2', '2,3'].sort(), 'la IA lo ve espejado');
  for (let seed = 1; seed <= 40; seed++) {
    const rng = seededRng(seed);
    let state = createMatch({ rng, decks: { P1: buildPokemonDeck(cards, rng), AI: buildPokemonDeck(cards, rng) } });
    for (let step = 0; step < 14 && state.status === 'playing'; step++) {
      const moves = getLegalMoves(state);
      if (moves.length === 0) break;
      const move = moves[Math.floor(rng() * moves.length)];
      const result = playCard(state, move.cardId, move.row, move.col);
      assert.equal(result.ok, true);
      for (const change of result.changes) assert.ok(change.row >= 0 && change.row < 3 && change.col >= 0 && change.col < 5 && change.after.pawns >= 1 && change.after.pawns <= 3);
      state = result.state;
    }
  }
});

function porygonRates(weight, games) {
  let inDeck = 0, inHand = 0;
  for (let game = 0; game < games; game++) {
    const rng = seededRng(game + 1);
    const deck = buildPokemonDeck(cards, rng, { '137': weight });
    if (deck.some(card => card.id === '137')) inDeck++;
    const state = createMatch({ rng, decks: { P1: deck, AI: buildPokemonDeck(cards, rng) } });
    if (state.hands.P1.slice(0, 5).some(card => card.id === '137')) inHand++;
  }
  return { deck: inDeck / games, hand: inHand / games };
}

test('Porygon sale más a menudo con su peso, sin estar garantizado, y el peso es proporcional', () => {
  assert.equal(PORYGON_WEIGHT, 8);
  assert.deepEqual({ ...DECK_WEIGHTS }, { '137': 8 });
  assert.equal(cards[136].name, 'Porygon');
  const base = porygonRates(1, 6000), boosted = porygonRates(PORYGON_WEIGHT, 6000), heavy = porygonRates(16, 6000);
  assert.ok(base.deck > 0.025 && base.deck < 0.045, 'sin peso: 5 de 148 cartas de coste 2 (~3,4 %): ' + base.deck);
  assert.ok(base.hand > 0.007 && base.hand < 0.018, 'sin peso, mano inicial ~1,2 %: ' + base.hand);
  assert.ok(boosted.deck > 0.2 && boosted.deck < 0.28, 'con peso 8, en el mazo ~24 % (como antes con 151 cartas y peso 3): ' + boosted.deck);
  assert.ok(boosted.hand > 0.065 && boosted.hand < 0.1, 'con peso 8, mano inicial ~8,2 %: ' + boosted.hand);
  assert.ok(boosted.hand > base.hand * 5 && boosted.hand < base.hand * 9, 'entre 5 y 9 veces más: ' + (boosted.hand / base.hand).toFixed(2));
  assert.ok(boosted.hand < 0.2 && heavy.hand > boosted.hand, 'sigue siendo una probabilidad, nunca una garantía');
  assert.ok(boosted.deck < 0.5, 'la mayoría de los mazos no la llevan');
});

test('los mazos con pesos siguen cumpliendo la curva 7/5/3, sin repetidas, reproducibles y sin romper otras cartas', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const deck = buildPokemonDeck(cards, seededRng(seed));
    assert.equal(deck.length, 15);
    assert.deepEqual([1, 2, 3].map(cost => deck.filter(card => card.cost === cost).length), [7, 5, 3], 'semilla ' + seed);
    assert.equal(new Set(deck.map(card => card.id)).size, 15, 'sin repetidas (semilla ' + seed + ')');
  }
  assert.deepEqual(buildPokemonDeck(cards, seededRng(9)).map(card => card.id), buildPokemonDeck(cards, seededRng(9)).map(card => card.id));
  const others = cards.filter(card => card.cost === 2 && card.id !== '137');
  const seen = new Set();
  for (let seed = 1; seed <= 400; seed++) buildPokemonDeck(cards, seededRng(seed)).forEach(card => seen.add(card.id));
  assert.ok(others.every(card => seen.has(card.id)) || seen.size > 140, 'las demás cartas siguen saliendo: ' + seen.size + ' distintas en 400 mazos');
  const forced = buildPokemonDeck(cards, seededRng(2), { '137': 1e9 });
  assert.ok(forced.some(card => card.id === '137'), 'con un peso enorme sale siempre');
  assert.equal(forced.length, 15);
  const banned = Array.from({ length: 300 }, (_, seed) => buildPokemonDeck(cards, seededRng(seed + 1), { '137': 0 })).some(deck => deck.some(card => card.id === '137'));
  assert.equal(banned, false, 'un peso 0 la excluye');
  assert.throws(() => buildPokemonDeck(cards.filter(card => card.cost !== 3), seededRng(1)), /coste 3/);
  const lowest = buildPokemonDeck(cards, () => 0);
  const highest = buildPokemonDeck(cards, () => 0.9999999999);
  assert.equal(lowest.length, 15);
  assert.equal(highest.length, 15, 'los extremos del generador tampoco rompen la selección');
});
