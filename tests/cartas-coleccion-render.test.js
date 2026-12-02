import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const entry = fileURLToPath(new URL('./fixtures/render-entry.tsx', import.meta.url));
const modules = fileURLToPath(new URL('../node_modules', import.meta.url));
const { build } = await import(pathToFileURL(join(modules, 'esbuild', 'lib', 'main.js')).href);
const { pokemonToCard } = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const { STARTER_COLLECTION } = await import(new URL('../src/game/drops.ts', import.meta.url));

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8')).map(pokemonToCard);
const byId = id => catalog.find(card => card.id === id);

let directory;
let view;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-coleccion-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => { await rm(directory, { recursive: true, force: true }); });

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const card = (id, isNew, copies, guaranteed = null, chance = 0.0123) => ({ kind: 'card', drop: { card: byId(id), isNew, copies, guaranteed, chance } });

test('resumen final: enseña en pequeño la probabilidad que tenía la carta, con más decimales cuanto más rara', () => {
  const html = view.summaryWith(card('25', true, 1, null, 0.0123));
  assert.match(html, /data-reward-chance/);
  assert.match(text(html), /Probabilidad de que saliera: 1,2 %/);
  assert.match(text(view.summaryWith(card('25', true, 1, null, 0.1234))), /Probabilidad de que saliera: 12 %/);
  assert.match(text(view.summaryWith(card('150', true, 1, null, 0.00083))), /Probabilidad de que saliera: 0,08 %/);
  assert.match(text(view.summaryWith(card('9', true, 1, 'rare', 0.5))), /Probabilidad de que saliera: 50 %/);
  assert.doesNotMatch(view.summaryWith({ kind: 'limit', limit: 3 }), /data-reward-chance/);
});

test('resumen final: una carta nueva se anuncia con su nombre, coste y poder', () => {
  const html = view.summaryWith(card('25', true, 1));
  const plain = text(html);
  assert.match(html, /data-reward="card"/);
  assert.match(html, /data-reward-new="true"/);
  assert.match(plain, /¡Carta nueva!/);
  assert.match(plain, /Pikachu/);
  assert.match(plain, /coste 1 · poder 3/);
  assert.doesNotMatch(html, /data-reward-guaranteed/);
});

test('resumen final: una copia repetida dice qué copia es y una garantizada lo explica', () => {
  const copy = view.summaryWith(card('7', false, 3));
  assert.match(copy, /data-reward-new="false"/);
  assert.match(text(copy), /Copia nº 3/);
  assert.doesNotMatch(text(copy), /¡Carta nueva!/);
  const guaranteed = view.summaryWith(card('9', true, 1, 'rare'));
  assert.match(guaranteed, /data-reward-guaranteed/);
  assert.match(text(guaranteed), /garantizada por racha/);
});

test('resumen final: las partidas online no dan carta, perder y el caso sin premio', () => {
  const online = view.summaryWith({ kind: 'online', outcome: 'win' });
  assert.match(online, /data-reward="online"/);
  assert.match(text(online), /Las partidas online no dan cartas de premio/);
  assert.match(text(online), /Cuentan para tu ranking/);
  const lost = view.summaryWith({ kind: 'none', outcome: 'loss' });
  assert.match(lost, /data-reward="none"/);
  assert.match(text(lost), /no da carta, pero te acerca a una carta poco común garantizada/);
  assert.doesNotMatch(view.summaryWith({ kind: 'none', outcome: 'win' }), /data-reward=/);
  assert.doesNotMatch(view.summaryWith(null), /data-reward=/);
  assert.doesNotMatch(view.summaryWith(undefined), /data-reward=/);
});

test('menú: muestra cuántas cartas llevas de las 151', () => {
  const html = view.menuWithProgress(18, 151);
  assert.match(html, /data-collection-progress/);
  assert.match(text(html), /Colección: 18 de 151 cartas/);
  assert.doesNotMatch(view.menu(true, true), /data-collection-progress/);
});

test('constructor de mazos: por defecto solo enseña tus cartas, con cuántas copias tienes de cada una', () => {
  const html = view.deckBuilderView(catalog, STARTER_COLLECTION, false);
  const tiles = html.match(/data-collection-card="/g) ?? [];
  assert.equal(tiles.length, Object.keys(STARTER_COLLECTION).length);
  assert.doesNotMatch(html, /data-locked="true"/);
  const starterCount = Object.keys(STARTER_COLLECTION).length;
  assert.match(text(html), new RegExp(`${starterCount} de 386`));
  assert.match(text(html), new RegExp(`Solo las mías \\(${starterCount}\\)`));
  assert.match(html, /data-have/);
  assert.match(text(html), /Tienes ×2/);
});

test('constructor de mazos: con «Todas» las que no tienes salen bloqueadas y no se pueden añadir', () => {
  const html = view.deckBuilderView(catalog, STARTER_COLLECTION, true);
  assert.equal((html.match(/data-collection-card="/g) ?? []).length, 386);
  assert.equal((html.match(/data-locked="true"/g) ?? []).length, 386 - Object.keys(STARTER_COLLECTION).length);
  assert.equal((html.match(/data-lock="/g) ?? []).length, 386 - Object.keys(STARTER_COLLECTION).length);
  assert.match(text(html), /Todas \(386\)/);
  const mewtwo = html.split('data-collection-card="150"')[1].split('data-collection-card=')[0];
  assert.match(mewtwo, /data-locked="true"/);
  assert.match(mewtwo, /disabled=""/);
  assert.match(mewtwo, /Aún no tienes «Mewtwo»/);
  const squirtle = html.split('data-collection-card="7"')[1].split('data-collection-card=')[0];
  assert.match(squirtle, /data-locked="false"/);
  assert.match(squirtle, /Tienes 2 copias/);
});
