import { test } from 'node:test';
import assert from 'node:assert/strict';

const { embeddedPokedex } = await import(new URL('../src/game/embeddedPokedex.ts', import.meta.url));
const evolution = await import(new URL('../src/game/evolution.ts', import.meta.url));
const { pokemonToCard } = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const { validateCard } = await import(new URL('../src/game/cards.ts', import.meta.url));
const { rowToSummary } = await import(new URL('../src/game/embeddedPokedex.ts', import.meta.url));
const { POKEDEX_ROWS } = await import(new URL('../src/game/pokedexData.ts', import.meta.url));

const { EVOLUTIONS, harmonizeEvolutions, EVOLUTION_POWER_GAIN } = evolution;
const catalog = embeddedPokedex();
const raw = POKEDEX_ROWS.map(row => pokemonToCard(rowToSummary(row)));
const byId = (cards, id) => cards[id - 1];
/** Todas las evoluciones como pares [forma anterior, forma siguiente] (los que tienen varias salidas aparecen varias veces). */
const pairs = Object.entries(EVOLUTIONS).flatMap(([from, list]) => list.map(to => [from, to]));

/** Fuerza de una habilidad para comparar una evolución con su forma anterior (más alto = más potente). */
const abilityRank = ability => (ability === undefined ? 0 : { BUFF_ALLIES: 1, DEBUFF_ENEMIES: 1, ROW_COMMANDER: 2, ROW_BLAST: 2, SELF_SURGE: 2, GLOBAL_BUFF: 3, GLOBAL_DEBUFF: 3, SMITE: 3, DRAIN: 3 }[ability.type] ?? 1);

test('sin el ajuste, las estadísticas de la Pokédex dejaban evoluciones más débiles que su forma anterior (el motivo de harmonizeEvolutions)', () => {
  const weaker = pairs.filter(([from, to]) => byId(raw, to).power <= byId(raw, Number(from)).power || byId(raw, to).influencePattern.length < byId(raw, Number(from)).influencePattern.length);
  assert.ok(weaker.length >= 6, `evoluciones sin ajustar con problemas: ${weaker.length}`);
  assert.equal(byId(raw, 14).name, 'Kakuna');
  assert.ok(byId(raw, 14).power < byId(raw, 13).power, 'Kakuna tenía menos poder que Weedle');
  assert.ok(byId(raw, 14).influencePattern.length < byId(raw, 13).influencePattern.length, 'y un área más pequeña');
});

test('en el catálogo del juego, ninguna evolución es peor que su forma anterior: más poder, mismo o más coste, y un área al menos igual de grande', () => {
  for (const [from, to] of pairs) {
    const before = byId(catalog, Number(from));
    const after = byId(catalog, to);
    const label = `${before.name} -> ${after.name}`;
    assert.ok(after.power >= before.power + EVOLUTION_POWER_GAIN, `${label}: poder ${before.power} -> ${after.power}`);
    assert.ok(after.cost >= before.cost, `${label}: coste ${before.cost} -> ${after.cost}`);
    assert.ok(after.influencePattern.length >= before.influencePattern.length, `${label}: área ${before.influencePattern.length} -> ${after.influencePattern.length}`);
    assert.ok(abilityRank(after.ability) >= abilityRank(before.ability), `${label}: habilidad ${before.ability?.type ?? 'ninguna'} -> ${after.ability?.type ?? 'ninguna'}`);
  }
});

test('el caso reportado: Weedle (2 de poder, 3 casillas) ya no evoluciona a un Kakuna de 1 de poder y 2 casillas', () => {
  const weedle = byId(catalog, 13);
  const kakuna = byId(catalog, 14);
  assert.equal(weedle.name, 'Weedle');
  assert.equal(kakuna.name, 'Kakuna');
  assert.equal(kakuna.power, weedle.power + 1);
  assert.ok(kakuna.influencePattern.length >= weedle.influencePattern.length);
  assert.ok(byId(catalog, 15).power > kakuna.power, 'y Beedrill sigue por encima');
  const metapod = byId(catalog, 11);
  assert.ok(metapod.power > byId(catalog, 10).power && metapod.influencePattern.length >= byId(catalog, 10).influencePattern.length);
});

test('el ajuste solo toca a las evoluciones que lo necesitan y no cambia nada más de ellas', () => {
  const changed = catalog.filter((card, index) => card !== raw[index] && JSON.stringify(card) !== JSON.stringify(raw[index]));
  const evolved = new Set(pairs.map(([, to]) => to));
  for (const card of changed) assert.ok(evolved.has(Number(card.id)), `${card.name} no es una evolución y cambió`);
  assert.ok(changed.length >= 6 && changed.length <= 80, `cartas ajustadas: ${changed.length}`);
  for (const card of changed) {
    const original = raw[Number(card.id) - 1];
    assert.equal(card.name, original.name);
    assert.equal(card.primaryType, original.primaryType);
    assert.deepEqual(card.ability, original.ability);
    assert.equal(card.imageUrl, original.imageUrl);
    assert.equal(card.cost, original.cost, 'el coste ya era coherente: no se toca');
  }
  for (const card of catalog) assert.deepEqual(validateCard(card), [], card.name);
  assert.ok(catalog.every(card => card.power >= 1 && card.power <= 9 && card.influencePattern.length <= 6), 'poder y área siguen en rangos razonables');
});

test('el área de una evolución que habría quedado más pequeña conserva la anterior y suma una casilla (dentro del alcance del diagrama)', () => {
  const before = byId(raw, 13);
  const after = byId(catalog, 14);
  for (const cell of before.influencePattern) assert.ok(after.influencePattern.some(([row, col]) => row === cell[0] && col === cell[1]), 'conserva las casillas de la forma anterior');
  assert.equal(after.influencePattern.length, before.influencePattern.length + 1);
  assert.ok(after.influencePattern.every(([row, col]) => Math.abs(row) <= 2 && Math.abs(col) <= 2));
  assert.equal(new Set(after.influencePattern.map(cell => cell.join())).size, after.influencePattern.length, 'sin casillas repetidas');
});

test('harmonizeEvolutions: es idempotente, no modifica lo recibido y devuelve las mismas cartas si ya son coherentes', () => {
  const once = harmonizeEvolutions(raw);
  const twice = harmonizeEvolutions(once);
  assert.deepEqual(twice, once);
  assert.equal(byId(raw, 14).power, 1, 'la lista original no se modifica');
  for (let index = 0; index < once.length; index++) if (JSON.stringify(once[index]) === JSON.stringify(twice[index])) assert.equal(twice[index], once[index], 'sin cambios: la misma carta');
  const small = [
    { id: '13', name: 'Weedle', cost: 1, power: 2, influencePattern: [[0, 1], [0, 2], [-1, 1]] },
    { id: '14', name: 'Kakuna', cost: 1, power: 1, influencePattern: [[0, 1], [0, 2]] },
  ];
  const fixed = harmonizeEvolutions(small);
  assert.equal(fixed[1].power, 3);
  assert.equal(fixed[1].influencePattern.length, 4);
  assert.equal(fixed[0], small[0], 'la forma anterior no cambia');
  assert.deepEqual(harmonizeEvolutions(small.slice(0, 1)), small.slice(0, 1), 'sin la evolución en la lista no hace nada');
});

test('una cadena de tres formas se ajusta de la primera a la última: cada una parte ya de la anterior ajustada', () => {
  const chain = [
    { id: '1', name: 'A', cost: 1, power: 4, influencePattern: [[0, 1], [0, 2], [-1, 1]] },
    { id: '2', name: 'B', cost: 1, power: 1, influencePattern: [[0, 1]] },
    { id: '3', name: 'C', cost: 1, power: 2, influencePattern: [[0, 1]] },
  ];
  const fixed = harmonizeEvolutions(chain);
  assert.deepEqual(fixed.map(card => card.power), [4, 5, 6]);
  assert.deepEqual(fixed.map(card => card.influencePattern.length), [3, 4, 5]);
});

test('en el tablero, evolucionar sigue dejando una carta más fuerte que la anterior, con el catálogo ajustado', () => {
  evolution.setEvolutionCatalog(catalog);
  try {
    for (const [from, to] of pairs) {
      const before = byId(catalog, Number(from));
      const evolved = evolution.evolveCard(before, String(to));
      assert.equal(evolved.name, byId(catalog, to).name);
      assert.ok(evolved.power > before.power, `${before.name} -> ${evolved.name}`);
      assert.ok(evolved.influencePattern.length >= before.influencePattern.length);
    }
  } finally {
    evolution.setEvolutionCatalog(null);
  }
});
