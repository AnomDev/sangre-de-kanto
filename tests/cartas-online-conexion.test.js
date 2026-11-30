import { test } from 'node:test';
import assert from 'node:assert/strict';

const connection = await import(new URL('../src/online/connection.ts', import.meta.url));
const { withTimeout, OnlineTimeoutError, isFirebaseBlockedUri, ONLINE_TIMEOUT_MS, FIREBASE_BLOCKED_MESSAGE, FIREBASE_TIMEOUT_MESSAGE } = connection;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('si Firebase responde a tiempo se devuelve el valor y no queda ningún temporizador pendiente', async () => {
  assert.equal(await withTimeout(sleep(5).then(() => 'ok'), 500), 'ok');
  await assert.rejects(withTimeout(Promise.reject(new Error('permission_denied')), 500), /permission_denied/);
});

test('si Firebase no responde se rechaza con OnlineTimeoutError en lugar de quedarse colgado', async () => {
  const started = Date.now();
  await assert.rejects(withTimeout(new Promise(() => undefined), 40), error => error instanceof OnlineTimeoutError && error.ms === 40);
  assert.ok(Date.now() - started < 400);
});

test('un resultado que llega tarde no se pierde: se entrega a onLate (para borrar la sala creada fuera de plazo)', async () => {
  const late = [];
  await assert.rejects(withTimeout(sleep(60).then(() => ({ code: 'KNT42' })), 20, value => late.push(value)), OnlineTimeoutError);
  assert.deepEqual(late, []);
  await sleep(100);
  assert.deepEqual(late, [{ code: 'KNT42' }]);
});

test('un resultado a tiempo no llama a onLate y un error tardío no lanza nada sin manejar', async () => {
  let calls = 0;
  assert.equal(await withTimeout(Promise.resolve(1), 100, () => { calls++; }), 1);
  await assert.rejects(withTimeout(sleep(50).then(() => { throw new Error('tarde'); }), 10), OnlineTimeoutError);
  await sleep(100);
  assert.equal(calls, 0);
});

test('el plazo por defecto es de 15 s y los mensajes explican la causa y qué hacer', () => {
  assert.equal(ONLINE_TIMEOUT_MS, 15000);
  assert.match(FIREBASE_BLOCKED_MESSAGE, /Sancho/);
  assert.match(FIREBASE_BLOCKED_MESSAGE, /Apagar/);
  assert.match(FIREBASE_TIMEOUT_MESSAGE, /VITE_FIREBASE_DATABASE_URL/);
  assert.match(FIREBASE_TIMEOUT_MESSAGE, /vuelve a compilar/);
});

test('se reconocen los bloqueos de la base de datos de Firebase (ws, long polling y regional) y no otros hosts', () => {
  for (const uri of ['wss://sangre-kanto-default-rtdb.firebaseio.com/.ws?v=5', 'https://sangre-kanto-default-rtdb.firebaseio.com/.lp?start=t', 'wss://x-default-rtdb.europe-west1.firebasedatabase.app/.ws?v=5', 'https://x.firebasedatabase.app:443/', 'https://x.firebasedatabase.app']) assert.ok(isFirebaseBlockedUri(uri), uri);
  for (const uri of ['', 'https://pokeapi.co/api/v2/pokemon/1', 'https://raw.githubusercontent.com/x.png', 'https://evil.example/?firebaseio.com', 'https://firebaseio.com.evil.example/', 'inline', 'eval']) assert.equal(isFirebaseBlockedUri(uri), false, uri);
});

const { probeWebSocket, webSocketUrlFor, WEBSOCKET_PROBE_MS } = connection;

/** WebSocket simulado: `script` decide qué ocurre tras construirlo. */
function fakeSocket(script) {
  const created = [];
  class FakeSocket {
    constructor(url) { this.url = url; this.closed = false; this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null; created.push(this); queueMicrotask(() => script(this)); }
    close() { this.closed = true; }
  }
  return { Ctor: FakeSocket, created };
}

test('el WebSocket de Firebase solo se da por bueno si el servidor envía su saludo inicial', async () => {
  const ok = fakeSocket(socket => { socket.onopen?.(); setTimeout(() => socket.onmessage?.(), 5); });
  assert.equal(await probeWebSocket('wss://x', 500, ok.Ctor), true);
  assert.equal(ok.created[0].closed, true, 'cierra la conexión de prueba');
});

test('un WebSocket que abre pero se queda callado (proxy o cortafuegos) cuenta como bloqueado', async () => {
  const mute = fakeSocket(socket => socket.onopen?.());
  const started = Date.now();
  assert.equal(await probeWebSocket('wss://x', 60, mute.Ctor), false);
  assert.ok(Date.now() - started >= 55 && Date.now() - started < 400);
  assert.equal(mute.created[0].closed, true);
});

test('un WebSocket que falla, se cierra, lanza al crearse o no existe cuenta como bloqueado', async () => {
  assert.equal(await probeWebSocket('wss://x', 500, fakeSocket(socket => socket.onerror?.()).Ctor), false);
  assert.equal(await probeWebSocket('wss://x', 500, fakeSocket(socket => socket.onclose?.()).Ctor), false);
  assert.equal(await probeWebSocket('wss://x', 500, class { constructor() { throw new Error('SecurityError'); } }), false);
  assert.equal(await probeWebSocket('wss://x', 500, undefined), false);
});

test('la comprobación no resuelve dos veces aunque lleguen varios eventos', async () => {
  const noisy = fakeSocket(socket => { socket.onmessage?.(); socket.onerror?.(); socket.onclose?.(); });
  assert.equal(await probeWebSocket('wss://x', 500, noisy.Ctor), true);
});

test('la dirección del WebSocket sale de la URL de la base de datos y se rechaza lo que no es https', () => {
  assert.equal(WEBSOCKET_PROBE_MS, 4000);
  assert.equal(webSocketUrlFor('https://sangre-kanto-default-rtdb.europe-west1.firebasedatabase.app'), 'wss://sangre-kanto-default-rtdb.europe-west1.firebasedatabase.app/.ws?v=5&ns=sangre-kanto-default-rtdb');
  assert.equal(webSocketUrlFor('https://x-default-rtdb.firebaseio.com/'), 'wss://x-default-rtdb.firebaseio.com/.ws?v=5&ns=x-default-rtdb');
  for (const bad of ['', 'x', 'http://x.firebaseio.com', 'ftp://x', 'PEGA_AQUI']) assert.equal(webSocketUrlFor(bad), null, bad);
});

test('el mensaje de tiempo agotado menciona también las redes que bloquean la conexión', () => {
  assert.match(FIREBASE_TIMEOUT_MESSAGE, /empresa|cortafuegos/);
});
