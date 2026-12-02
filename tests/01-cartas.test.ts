import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateCard } from '../src/game/cards.ts';
import { DROP_CONFIG } from '../src/game/drops.ts';
import { embeddedPokedex } from '../src/game/embeddedPokedex.ts';
import { EVOLUTION_LINKS } from '../src/game/pokedexData.ts';
import { DECK_COMPOSITION, DECK_SIZE, POKEDEX_SIZE, POWER_OVERRIDES, pokedexId } from '../src/game/pokemonCards.ts';
import { MAX_COST, MIN_COST } from '../src/game/types.ts';

const cards = embeddedPokedex();
const byNumber = new Map(cards.map((card) => [pokedexId(card), card]));

test('hay una carta por cada Pokémon, con ids 1..493 sin huecos ni repetidos', () => {
  assert.equal(cards.length, POKEDEX_SIZE);
  cards.forEach((card, index) => assert.equal(card.id, String(index + 1)));
  assert.equal(new Set(cards.map((card) => card.id)).size, POKEDEX_SIZE);
});

test('todas las cartas son válidas para el motor', () => {
  for (const card of cards) assert.deepEqual(validateCard(card), [], `carta ${card.id} ${card.name}`);
});

test('coste 1-3, poder entero 1-8 (salvo las cartas con poder fijado a mano) y nombre no vacío', () => {
  for (const card of cards) {
    const cap = Math.max(8, POWER_OVERRIDES[Number(card.id)] ?? 0);
    assert.ok(Number.isInteger(card.cost) && card.cost >= MIN_COST && card.cost <= MAX_COST, `coste de ${card.name}`);
    assert.ok(Number.isInteger(card.power) && card.power >= 1 && card.power <= cap, `poder de ${card.name}: ${card.power}`);
    assert.ok(card.name.trim().length > 0, `nombre de ${card.id}`);
    assert.ok(card.primaryType !== undefined && card.primaryType !== '', `tipo de ${card.name}`);
  }
});

test('el área de influencia cabe en 5x5, no incluye la propia casilla y no repite casillas', () => {
  for (const card of cards) {
    const keys = card.influencePattern.map(([dRow, dCol]) => `${dRow},${dCol}`);
    assert.equal(new Set(keys).size, keys.length, `casillas repetidas en ${card.name}`);
    assert.ok(card.influencePattern.length >= 2 && card.influencePattern.length <= 7, `${card.name}: ${card.influencePattern.length} casillas`);
    for (const [dRow, dCol] of card.influencePattern) {
      assert.ok(Math.abs(dRow) <= 2 && Math.abs(dCol) <= 2, `${card.name} se sale de 5x5`);
      assert.ok(dRow !== 0 || dCol !== 0, `${card.name} se incluye a sí misma`);
    }
  }
});

test('una evolución nunca es peor que su forma anterior (poder, coste y casillas)', () => {
  for (const [from, to] of EVOLUTION_LINKS) {
    const before = byNumber.get(from);
    const after = byNumber.get(to);
    assert.ok(before !== undefined && after !== undefined, `existe ${from} -> ${to}`);
    assert.ok(after.power >= before.power + 1, `${before.name} (${before.power}) -> ${after.name} (${after.power})`);
    assert.ok(after.cost >= before.cost, `coste ${before.name} -> ${after.name}`);
    assert.ok(after.influencePattern.length >= before.influencePattern.length, `área ${before.name} -> ${after.name}`);
  }
});

test('las líneas evolutivas no tienen ciclos', () => {
  const next = new Map<number, number[]>();
  for (const [from, to] of EVOLUTION_LINKS) next.set(from, [...(next.get(from) ?? []), to]);
  const visit = (id: number, path: Set<number>): void => {
    assert.ok(!path.has(id), `ciclo en ${id}`);
    for (const child of next.get(id) ?? []) visit(child, new Set([...path, id]));
  };
  for (const id of next.keys()) visit(id, new Set());
});

test('hay cartas de sobra de cada coste para armar un mazo', () => {
  for (const [cost, amount] of Object.entries(DECK_COMPOSITION)) {
    const available = cards.filter((card) => card.cost === Number(cost)).length;
    assert.ok(available >= amount * 3, `coste ${cost}: hay ${available}, el mazo pide ${amount}`);
  }
  assert.equal(Object.values(DECK_COMPOSITION).reduce((sum, value) => sum + value, 0), DECK_SIZE);
});

test('los multiplicadores de drop apuntan a cartas que existen y son positivos', () => {
  for (const [id, multiplier] of Object.entries(DROP_CONFIG.cardMultipliers)) {
    assert.ok(byNumber.has(Number(id)), `multiplicador de la carta inexistente ${id}`);
    assert.ok(multiplier > 0 && multiplier <= 10, `multiplicador ${id}: ${multiplier}`);
  }
});
