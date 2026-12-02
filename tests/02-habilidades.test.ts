import assert from 'node:assert/strict';
import { test } from 'node:test';
import { embeddedPokedex } from '../src/game/embeddedPokedex.ts';
import { SIGNATURE_ABILITIES, describeAbility, pokedexId } from '../src/game/pokemonCards.ts';
import { ABILITY_TYPES } from '../src/game/types.ts';
import type { Ability } from '../src/game/types.ts';

const cards = embeddedPokedex();

test('las habilidades a medida apuntan a Pokémon que existen y son coherentes', () => {
  for (const [id, ability] of Object.entries(SIGNATURE_ABILITIES)) {
    assert.ok(Number.isInteger(Number(id)) && Number(id) >= 1 && Number(id) <= 493, `id ${id}`);
    assert.ok((ABILITY_TYPES as readonly string[]).includes(ability.type), `tipo de ${id}: ${ability.type}`);
    assert.ok(Number.isInteger(ability.value) && ability.value >= 1 && ability.value <= 4, `valor de ${id}: ${ability.value}`);
  }
});

test('la carta lleva exactamente la habilidad a medida que se le asignó', () => {
  for (const [id, ability] of Object.entries(SIGNATURE_ABILITIES)) {
    const card = cards.find((item) => item.id === id);
    assert.ok(card !== undefined, `carta ${id}`);
    assert.deepEqual(card.ability, ability, `habilidad de ${card.name}`);
  }
});

test('TRANSFORM es solo de Ditto', () => {
  const transformers = cards.filter((card) => card.ability?.type === 'TRANSFORM');
  assert.deepEqual(transformers.map((card) => pokedexId(card)), [132]);
});

test('todas las habilidades tienen texto descriptivo no vacío y sin huecos sin rellenar', () => {
  for (const type of ABILITY_TYPES) {
    for (const value of [1, 2, 3, 4]) {
      const text = describeAbility({ type, value } as Ability);
      assert.ok(text.trim().length > 5, `${type}`);
      assert.ok(!/\{\w+\}/.test(text), `hueco sin rellenar en ${type}: ${text}`);
    }
  }
});

test('las habilidades se reparten: hay de todos los tipos y ninguna carta de coste 1 con valor mayor que 2', () => {
  const used = new Set(cards.flatMap((card) => (card.ability === undefined ? [] : [card.ability.type])));
  for (const type of ABILITY_TYPES) assert.ok(used.has(type), `ningún Pokémon usa ${type}`);
  for (const card of cards) {
    if (card.cost === 1 && card.ability !== undefined && card.ability.type !== 'TRANSFORM') assert.ok(card.ability.value <= 2, `${card.name} coste 1 con valor ${card.ability.value}`);
  }
});

test('cuántas cartas tienen habilidad en cada generación (informativo y con mínimos)', () => {
  const generation = (id: number): 1 | 2 | 3 => (id <= 151 ? 1 : id <= 251 ? 2 : 3);
  const counts = { 1: 0, 2: 0, 3: 0 };
  const totals = { 1: 0, 2: 0, 3: 0 };
  for (const card of cards) {
    const id = pokedexId(card) as number;
    totals[generation(id)]++;
    if (card.ability !== undefined) counts[generation(id)]++;
  }
  console.log('con habilidad por generación:', JSON.stringify(counts), 'de', JSON.stringify(totals));
  for (const gen of [1, 2, 3] as const) assert.ok(counts[gen] / totals[gen] >= 0.2, `generación ${gen}: ${counts[gen]}/${totals[gen]}`);
});
