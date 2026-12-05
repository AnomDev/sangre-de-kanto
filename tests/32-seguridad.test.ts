import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { request } from 'node:http';
import { test } from 'node:test';
import { MAX_CLAIM_KEY, claimReward, initialCollection } from '../src/game/collection.ts';
import { POKEDEX_SIZE } from '../src/game/pokemonCards.ts';
import { describeAuthError, validateCredentials } from '../src/online/authErrors.ts';
import { parseProfile } from '../src/online/profile.ts';
import { catalog } from './_util.ts';
import { seededRng } from '../src/game/deck.ts';

const options = { today: '2026-01-01', now: 1_700_000_000_000 };

// ------------------------------------------------------------------------------------------------------------------ servidor local

const PORT = 45173;
/** `serve-local.mjs` es el servidor de pruebas de la máquina de desarrollo: el repositorio público no lo incluye y entonces estas pruebas se omiten. */
const SERVER = existsSync(new URL('../serve-local.mjs', import.meta.url)) ? false : 'serve-local.mjs no está en este repositorio';

function get(path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    // `path` va tal cual (con sus % mal formados): `new URL` en el cliente lo rechazaría antes de enviarlo
    const req = request({ host: '127.0.0.1', port: PORT, path, method: 'GET' }, (response) => {
      let body = '';
      response.on('data', (chunk: Buffer) => (body += chunk.toString()));
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function withServer(run: () => Promise<void>): Promise<void> {
  const child: ChildProcess = spawn(process.execPath, ['serve-local.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('el servidor no arrancó')), 8000);
      child.stdout?.on('data', (chunk: Buffer) => {
        if (chunk.toString().includes('Sirviendo')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.on('exit', (code) => reject(new Error(`el servidor terminó con código ${code}`)));
    });
    await run();
    assert.equal(child.exitCode, null, 'el servidor sigue vivo');
  } finally {
    child.kill();
  }
}

test('SERVIDOR LOCAL: un % mal formado da 400 y no tumba el proceso', { skip: SERVER }, async () => {
  await withServer(async () => {
    for (const path of ['/cartas/%E0%A4%A', '/%', '/cartas/%zz']) {
      const result = await get(path);
      assert.equal(result.status, 400, path);
    }
    assert.equal((await get('/cartas/no-existe-esto.js')).status, 404, 'sigue atendiendo peticiones normales');
  });
});

test('SERVIDOR LOCAL: no sirve nada fuera de su carpeta, ni con ../ ni con %2e%2e', { skip: SERVER }, async () => {
  await withServer(async () => {
    for (const path of ['/cartas/../package.json', '/cartas/%2e%2e/package.json', '/cartas/..%2fpackage.json', '/cartas/%2e%2e%2f%2e%2e%2f.env']) {
      const result = await get(path);
      assert.ok(result.status === 404 || result.status === 400, `${path} -> ${result.status}`);
      assert.ok(!result.body.includes('"name": "juego-cartas"') && !result.body.includes('VITE_FIREBASE'), `${path} filtró contenido`);
    }
  });
});

// ------------------------------------------------------------------------------------------------------------------ perfil del ranking

const raw = (dex: number) => ({ name: 'Ash', wins: 1, draws: 0, losses: 0, dex, spent: 0 });

test('RANKING: un perfil con más cartas distintas de las que existen es inventado y se descarta', () => {
  assert.ok(parseProfile(raw(POKEDEX_SIZE)) !== null, 'la Pokédex completa es válida');
  assert.ok(parseProfile(raw(0)) !== null);
  assert.equal(parseProfile(raw(POKEDEX_SIZE + 1)), null);
  assert.equal(parseProfile(raw(99_999_999)), null);
  assert.equal(POKEDEX_SIZE, catalog.length, 'el tope coincide con el catálogo real');
});

// ------------------------------------------------------------------------------------------------------------------ claves de premio

test('PREMIOS: una clave que no se podría recordar tras recargar no da premio (si no, la misma partida se premiaría otra vez)', () => {
  const state = initialCollection();
  const claim = (key: string) => claimReward(state, catalog, { key, mode: 'ai', outcome: 'win' }, { ...options, rng: seededRng(1) });
  for (const bad of ['', 'x'.repeat(MAX_CLAIM_KEY + 1), 'x'.repeat(5000)]) {
    const result = claim(bad);
    assert.equal(result.reward, null, `clave de ${bad.length} caracteres`);
    assert.equal(result.state, state, 'y no se toca el estado');
  }
  assert.ok(claim('x'.repeat(MAX_CLAIM_KEY)).reward !== null, 'justo en el límite sí');
  assert.ok(claim('ai:lx3k9a2b7q1').reward !== null, 'una clave real de partida contra la IA');
  assert.ok(claim('online:ABCDE').reward !== null, 'una clave real de sala online');
  assert.equal(MAX_CLAIM_KEY, 40);
});

// ------------------------------------------------------------------------------------------------------------------ cuentas

test('CUENTAS: al registrarse no se aceptan contraseñas muy comunes, de un solo carácter ni iguales al correo', () => {
  const register = (email: string, password: string) => validateCredentials(email, password, 'register');
  for (const weak of ['12345678', 'password', 'Password', 'PASSWORD1', 'aaaaaaaa', '99999999', 'pikachu123', 'qwertyuiop']) assert.notEqual(register('ash@correo.com', weak), null, weak);
  assert.notEqual(register('ashketchum@correo.com', 'ashketchum'), null, 'igual a la parte local del correo');
  assert.notEqual(register('ashketchum@correo.com', 'AshKetchum@correo.com'), null, 'igual al correo entero');
  for (const good of ['Tr0ub4dor&3', 'correct horse battery', 'pikachu-y-raichu-2026']) assert.equal(register('ash@correo.com', good), null, good);
  assert.notEqual(register('ash@correo.com', 'corta'), null, 'sigue exigiendo 8 caracteres');
});

test('CUENTAS: iniciar sesión nunca rechaza una contraseña por débil (quien ya la tiene debe poder entrar)', () => {
  for (const weak of ['12345678', 'password', 'aaaaaaaa', 'x']) assert.equal(validateCredentials('ash@correo.com', weak, 'login'), null, weak);
  assert.notEqual(validateCredentials('ash@correo.com', '', 'login'), null, 'pero la contraseña vacía sí');
});

test('CUENTAS: el error de correo ya registrado no confirma que ese correo tenga cuenta', () => {
  const message = describeAuthError({ code: 'auth/email-already-in-use' });
  assert.ok(!/ya existe/i.test(message) && !/already exists/i.test(message), message);
  assert.ok(/inicia sesión/i.test(message), 'pero orienta a quien ya se registró');
  assert.equal(message, describeAuthError({ code: 'auth/email-already-in-use' }));
  assert.notEqual(message, describeAuthError({ code: 'auth/invalid-email' }));
});
