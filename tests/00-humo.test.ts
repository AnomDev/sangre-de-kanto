import assert from 'node:assert/strict';
import { test } from 'node:test';
import { embeddedPokedex } from '../src/game/embeddedPokedex.ts';

test('la Pokédex embebida tiene 493 cartas', () => {
  assert.equal(embeddedPokedex().length, 493);
});
