import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seededRng } from '../src/game/deck.ts';
import { AVATAR_MAX_LENGTH, AVATAR_SIZE, isAvatar } from '../src/online/avatar.ts';
import { INVITE_MAX_AGE_MS, parseInvites, parseUidSet } from '../src/online/friendsModel.ts';
import { generateRoomCode } from '../src/online/roomCode.ts';

const NOW = 1_700_000_000_000;
const uid = (n: number): string => `uid${String(n).padStart(20, 'x')}`;

test('AMIGOS: parseUidSet solo acepta cuentas con marca de tiempo y ordena las más nuevas primero', () => {
  assert.deepEqual(parseUidSet({ [uid(1)]: 100, [uid(2)]: 300, [uid(3)]: 200 }), [uid(2), uid(3), uid(1)]);
  assert.deepEqual(parseUidSet(null), []);
  assert.deepEqual(parseUidSet([]), []);
  assert.deepEqual(parseUidSet('x'), []);
  assert.deepEqual(parseUidSet({ [uid(1)]: 'no', corto: 5, '../x': 5, [uid(2)]: null, [uid(3)]: true, [`${uid(4)}`]: 5 }), [uid(4)]);
});

test('AMIGOS: uids con caracteres peligrosos o de longitud rara no pasan (no se construyen rutas con ellos)', () => {
  const hostile = ['a/b', 'a.b', 'a$b', 'a#b', 'a[b]', 'a b', '', 'x'.repeat(129), 'abc', '../../users', '\u0000abcdefg'];
  for (const bad of hostile) assert.deepEqual(parseUidSet({ [bad]: 1 }), [], JSON.stringify(bad));
  for (const good of ['abcdef', 'A1b2C3d4E5f6', 'a-b_c-d_e', 'x'.repeat(128)]) assert.deepEqual(parseUidSet({ [good]: 1 }), [good]);
});

test('AMIGOS: parseUidSet aguanta 5000 cuentas sin problema y mantiene el orden', () => {
  const big: Record<string, number> = {};
  for (let index = 0; index < 5000; index++) big[uid(index)] = index;
  const list = parseUidSet(big);
  assert.equal(list.length, 5000);
  assert.equal(list[0], uid(4999));
  assert.equal(list[4999], uid(0));
});

const invite = (code: string, bet: number, at: number): Record<string, unknown> => ({ code, bet, at });

test('INVITACIONES: solo valen las de amigos, vigentes y bien formadas', () => {
  const friends = new Set([uid(1), uid(2), uid(3)]);
  const rng = seededRng(91);
  const codeA = generateRoomCode(rng);
  const codeB = generateRoomCode(rng);
  const raw = {
    [uid(1)]: invite(codeA, 0, NOW - 1000),
    [uid(2)]: invite(codeB, 5, NOW - 2000),
    [uid(9)]: invite(codeA, 0, NOW - 1000),
    [uid(3)]: invite('mal', 0, NOW - 1000),
  };
  const list = parseInvites(raw, NOW, friends);
  assert.deepEqual(list.map((item) => item.fromUid), [uid(1), uid(2)], 'la de un desconocido y la de código malo se descartan');
  assert.deepEqual(list[1], { fromUid: uid(2), code: codeB, bet: 5, at: NOW - 2000 });
});

test('INVITACIONES: caducan a los 5 minutos, y también se rechazan las del futuro lejano', () => {
  const friends = new Set([uid(1), uid(2), uid(3)]);
  const code = 'ABCDE';
  const raw = {
    [uid(1)]: invite(code, 0, NOW - INVITE_MAX_AGE_MS),
    [uid(2)]: invite(code, 0, NOW - INVITE_MAX_AGE_MS - 1),
    [uid(3)]: invite(code, 0, NOW + INVITE_MAX_AGE_MS + 1),
  };
  assert.deepEqual(parseInvites(raw, NOW, friends).map((item) => item.fromUid), [uid(1)]);
  assert.equal(INVITE_MAX_AGE_MS, 5 * 60 * 1000);
});

test('INVITACIONES: apuestas inválidas, campos con el tipo equivocado y entradas absurdas se descartan', () => {
  const friends = new Set([uid(1)]);
  const bad = [invite('ABCDE', 2, NOW), invite('ABCDE', -1, NOW), invite('ABCDE', 5.5, NOW), invite('ABCDE', 0, 'ahora'), invite('ABCDE', 0, Number.NaN), invite(5 as unknown as string, 0, NOW), { code: 'ABCDE' }, 'x', null, [], 7];
  for (const entry of bad) assert.deepEqual(parseInvites({ [uid(1)]: entry }, NOW, friends), [], JSON.stringify(entry));
  for (const raw of [null, undefined, 'x', 7, []]) assert.deepEqual(parseInvites(raw, NOW, friends), []);
  assert.deepEqual(parseInvites({}, NOW, friends), []);
  assert.deepEqual(parseInvites({ [uid(1)]: invite('ABCDE', 0, NOW) }, NOW, new Set()), [], 'sin amigos no hay invitaciones');
});

test('INVITACIONES: las más nuevas salen primero y 300 invitaciones no rompen nada', () => {
  const friends = new Set<string>();
  const raw: Record<string, unknown> = {};
  const rng = seededRng(92);
  for (let index = 0; index < 300; index++) {
    friends.add(uid(index));
    raw[uid(index)] = invite(generateRoomCode(rng), [0, 1, 5][index % 3], NOW - Math.floor(rng() * 200_000));
  }
  const list = parseInvites(raw, NOW, friends);
  assert.equal(list.length, 300);
  for (let index = 1; index < list.length; index++) assert.ok(list[index - 1].at >= list[index].at);
});

const JPEG = 'data:image/jpeg;base64,';

test('FOTO: solo se aceptan JPEG en base64 y dentro del límite', () => {
  assert.equal(AVATAR_SIZE, 96);
  assert.equal(isAvatar(`${JPEG}/9j/4AAQSkZJRgABAQ==`), true);
  assert.equal(isAvatar(`${JPEG}${'A'.repeat(AVATAR_MAX_LENGTH - JPEG.length)}`), true, 'justo en el límite');
  assert.equal(isAvatar(`${JPEG}${'A'.repeat(AVATAR_MAX_LENGTH - JPEG.length + 1)}`), false, 'un carácter de más');
});

test('FOTO: lo que puede colarse desde Firebase se rechaza (no se pinta nunca algo sin validar)', () => {
  const hostile = [
    'data:image/png;base64,AAAA',
    'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+',
    'data:text/html;base64,PHNjcmlwdD4=',
    'javascript:alert(1)',
    'https://evil.example/foto.jpg',
    `${JPEG}`,
    `${JPEG}AAAA" onerror="alert(1)`,
    `${JPEG}AAAA<script>`,
    `${JPEG}AA AA`,
    `${JPEG}AAAA\n`,
    ` ${JPEG}AAAA`,
    `${JPEG}AAAA#frag`,
    '',
    null,
    undefined,
    42,
    {},
    [],
    true,
  ];
  for (const value of hostile) assert.equal(isAvatar(value), false, JSON.stringify(value)?.slice(0, 70));
});

test('FOTO: aunque llegue una cadena enorme se rechaza sin colgarse', () => {
  const started = Date.now();
  assert.equal(isAvatar(`${JPEG}${'A'.repeat(5_000_000)}`), false);
  assert.ok(Date.now() - started < 1000, 'tardó demasiado en rechazarla');
});
