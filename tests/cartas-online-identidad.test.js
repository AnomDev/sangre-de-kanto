import { test } from 'node:test';
import assert from 'node:assert/strict';

const identity = await import(new URL('../src/online/identity.ts', import.meta.url));
const { getPlayerId, createPlayerId, sanitizeName, getTrainerName, setTrainerName, displayName, PLAYER_ID_KEY, TRAINER_NAME_KEY, MAX_NAME_LENGTH } = identity;

const fakeStorage = (initial = {}) => {
  const data = { ...initial };
  return { data, getItem: key => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = value; } };
};
const brokenStorage = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); } };

test('el id de jugador es válido como clave de Firebase y distinto cada vez', () => {
  const ids = new Set(Array.from({ length: 50 }, () => createPlayerId()));
  assert.equal(ids.size, 50);
  for (const id of ids) assert.match(id, /^p[0-9a-f]{24}$/);
  assert.match(createPlayerId(() => 0.5), /^p[0-9a-f]{24}$/);
});

test('el id se guarda en la sesión y se conserva al volver a pedirlo; otra sesión recibe uno distinto', () => {
  const tabA = fakeStorage();
  const first = getPlayerId(tabA);
  assert.equal(tabA.data[PLAYER_ID_KEY], first);
  assert.equal(getPlayerId(tabA), first);
  const tabB = fakeStorage();
  assert.notEqual(getPlayerId(tabB), first);
});

test('un id guardado con forma inválida se sustituye por uno nuevo', () => {
  for (const bad of ['', 'x', 'a/b', '../../rooms', 'p<script>', 'p' + 'a'.repeat(80)]) {
    const storage = fakeStorage({ [PLAYER_ID_KEY]: bad });
    const id = getPlayerId(storage);
    assert.match(id, /^p[0-9a-f]{24}$/, bad);
    assert.equal(storage.data[PLAYER_ID_KEY], id);
  }
});

test('sin almacenamiento (o con uno que falla) el id se mantiene en memoria y no lanza', () => {
  const noStorage = getPlayerId(null);
  assert.equal(getPlayerId(null), noStorage);
  assert.match(getPlayerId(brokenStorage), /^p[0-9a-f]{24}$/);
});

test('el nombre se sanea: sin control ni < >, espacios normalizados y máximo 20 caracteres', () => {
  assert.equal(sanitizeName('  Ash   Ketchum  '), 'Ash Ketchum');
  assert.equal(sanitizeName('<b>Ash</b>\n\t'), 'bAsh/b');
  assert.equal(sanitizeName('x'.repeat(100)).length, MAX_NAME_LENGTH);
  assert.equal(sanitizeName('😀'.repeat(30)), '😀'.repeat(MAX_NAME_LENGTH));
  assert.equal(sanitizeName(''), '');
});

test('el nombre del entrenador es opcional, se guarda saneado y se lee igual', () => {
  const storage = fakeStorage();
  assert.equal(getTrainerName(storage), '');
  assert.equal(setTrainerName('  Misty ', storage), 'Misty');
  assert.equal(storage.data[TRAINER_NAME_KEY], 'Misty');
  assert.equal(getTrainerName(storage), 'Misty');
  assert.equal(setTrainerName('', storage), '');
  assert.equal(getTrainerName(storage), '');
  assert.equal(getTrainerName(fakeStorage({ [TRAINER_NAME_KEY]: '<x>'.repeat(30) })).length <= MAX_NAME_LENGTH, true);
  assert.equal(getTrainerName(null), '');
  assert.equal(getTrainerName(brokenStorage), '');
  assert.equal(setTrainerName('Brock', brokenStorage), 'Brock');
});

test('displayName usa el nombre o, si no hay, el texto alternativo', () => {
  assert.equal(displayName('Ash', 'Rival'), 'Ash');
  assert.equal(displayName('   ', 'Rival'), 'Rival');
  assert.equal(displayName(null, 'Rival'), 'Rival');
  assert.equal(displayName(undefined, 'Rival'), 'Rival');
});
