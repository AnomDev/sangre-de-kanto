import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const entry = fileURLToPath(new URL('./fixtures/render-entry.tsx', import.meta.url));
const modules = fileURLToPath(new URL('../node_modules', import.meta.url));
const { build } = await import(pathToFileURL(join(modules, 'esbuild', 'lib', 'main.js')).href);

let directory;
let view;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-render-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => { await rm(directory, { recursive: true, force: true }); });

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('menú: dos modalidades, y el multijugador avisa si no está configurado o falta la Pokédex', () => {
  const ready = view.menu(true, true);
  assert.doesNotMatch(text(ready), /151 Pokémon|Juego táctico/, 'el título no lleva la frase descriptiva debajo');
  assert.match(text(ready), /Sangre de Kanto/);
  assert.match(ready, /data-play-ai/);
  assert.match(ready, /data-play-online/);
  assert.match(text(ready), /Jugar contra la IA/);
  assert.match(text(ready), /Jugar en modo multijugador/);
  assert.doesNotMatch(ready, /data-play-online="true" disabled=""/);
  assert.match(text(ready), /Entra en una sala abierta, crea la tuya o pasa el código/);
  assert.match(text(view.menu(true, false)), /Multijugador no configurado/);
  const basic = view.menu(false, true);
  assert.match(basic, /data-play-online="true" disabled=""/);
  assert.match(text(basic), /Necesita la Pokédex/);
  assert.doesNotMatch(basic, /data-menu-deck/);
});

test('lobby: sin credenciales de Firebase muestra el aviso y bloquea crear y unirse', () => {
  const html = view.lobby();
  assert.match(html, /data-not-configured/);
  assert.match(text(html), /Multijugador no configurado/);
  assert.match(html, /data-create-room="true" disabled=""/);
  assert.match(html, /data-join-room="true" disabled=""/);
  assert.match(html, /data-join-code/);
  assert.match(html, /data-trainer-name/);
  assert.match(text(html), /Jugador 1 \(azul\)/);
  assert.match(text(html), /Jugador 2 \(rojo\)/);
});

test('partida contra la IA: conserva los textos de siempre y añade el botón Menú', () => {
  const html = view.aiScreen();
  const plain = text(html);
  assert.match(plain, /Tu turno/);
  assert.match(plain, /IA/);
  assert.match(plain, /Reiniciar/);
  assert.doesNotMatch(plain, /Rival/);
  assert.match(html, /data-menu-open/);
});

test('partida online: el rival se llama Rival, se espera su jugada y se puede abandonar', () => {
  const mine = text(view.onlineScreen('myTurn'));
  assert.match(mine, /Tu turno/);
  assert.match(mine, /Rival/);
  assert.match(mine, /Abandonar/);
  assert.doesNotMatch(mine, /\bIA\b/);
  assert.doesNotMatch(view.onlineScreen('myTurn'), /data-menu-open/);
  const waiting = text(view.onlineScreen('rivalTurn'));
  assert.match(waiting, /Esperando jugada del rival\.\.\./);
  assert.doesNotMatch(waiting, /Elige una carta de tu mano/);
});

test('partida online terminada: ofrece volver al lobby y el resumen usa el mismo botón', () => {
  const finished = view.onlineScreen('finished');
  assert.match(text(finished), /Volver al lobby/);
  assert.match(text(finished), /Fin de partida/);
  const summary = text(view.onlineSummary());
  assert.match(summary, /Volver al lobby/);
  assert.match(summary, /Empate/);
  assert.match(summary, /Rival/);
  assert.doesNotMatch(summary, /\bIA\b/);
});
