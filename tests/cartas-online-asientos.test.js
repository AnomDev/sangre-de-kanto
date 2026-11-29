import { test } from 'node:test';
import assert from 'node:assert/strict';

const seats = await import(new URL('../src/online/seats.ts', import.meta.url));
const { otherPlayer } = await import(new URL('../src/game/gameEngine.ts', import.meta.url));

const { SEATS, toEngine, toSeat, otherSeat, seatOf, playerAt } = seats;

test('los asientos online se traducen al motor: P1 -> P1 y P2 -> AI, y de vuelta', () => {
  assert.deepEqual([...SEATS], ['P1', 'P2']);
  assert.equal(toEngine('P1'), 'P1');
  assert.equal(toEngine('P2'), 'AI');
  assert.equal(toSeat('P1'), 'P1');
  assert.equal(toSeat('AI'), 'P2');
  for (const seat of SEATS) assert.equal(toSeat(toEngine(seat)), seat);
});

test('el rival de un asiento coincide con el rival del motor', () => {
  for (const seat of SEATS) {
    assert.equal(otherSeat(otherSeat(seat)), seat);
    assert.equal(toEngine(otherSeat(seat)), otherPlayer(toEngine(seat)));
  }
});

test('el anfitrión es P1 y el invitado P2; un tercero no tiene asiento', () => {
  const room = { hostId: 'host-1', guestId: 'guest-1' };
  assert.equal(seatOf('host-1', room), 'P1');
  assert.equal(seatOf('guest-1', room), 'P2');
  assert.equal(seatOf('otro', room), null);
  assert.equal(playerAt('P1', room), 'host-1');
  assert.equal(playerAt('P2', room), 'guest-1');
});

test('sala sin invitado: P2 está vacío y nadie lo ocupa', () => {
  const room = { hostId: 'host-1', guestId: null };
  assert.equal(playerAt('P2', room), null);
  assert.equal(seatOf('guest-1', room), null);
});
