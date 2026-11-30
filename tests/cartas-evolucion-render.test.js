import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const entry = fileURLToPath(new URL('./fixtures/render-entry.tsx', import.meta.url));
const modules = fileURLToPath(new URL('../node_modules', import.meta.url));
const { build } = await import(pathToFileURL(join(modules, 'esbuild', 'lib', 'main.js')).href);
const { embeddedPokedex } = await import(new URL('../src/game/embeddedPokedex.ts', import.meta.url));
const { evolutionOptions, setEvolutionCatalog } = await import(new URL('../src/game/evolution.ts', import.meta.url));

const cards = embeddedPokedex();
setEvolutionCatalog(cards);
let directory;
let view;
before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-evolucion-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => { await rm(directory, { recursive: true, force: true }); });
afterEach(() => view.setLanguage('es'));
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('pantalla: con una evolución a medias se ofrecen las formas como botones, con su tipo y poder, y se puede cancelar', () => {
  const forms = evolutionOptions(cards[132]);
  assert.equal(forms.length, 5);
  const html = view.evolutionChoiceView(forms, 'Eevee');
  assert.match(html, /data-evolution-pending/);
  assert.match(html, /role="dialog"/);
  for (const form of forms) assert.match(html, new RegExp(`data-evolve-form="${form.id}"`), form.name);
  assert.equal((html.match(/data-evolve-form=/g) ?? []).length, 5);
  assert.match(html, /data-evolution-cancel/);
  const plain = text(html);
  assert.match(plain, /Eevee puede evolucionar de varias formas\. Elige una:/);
  for (const name of ['Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon']) assert.match(plain, new RegExp(name));
  assert.match(plain, /Agua · poder \d/, 'cada forma enseña su tipo y su poder');
  assert.match(plain, /Siniestro · poder \d/, 'Umbreon es del tipo nuevo');
  assert.match(plain, /Psíquico · poder \d/);
});

test('pantalla: sin evolución a medias no sale el selector, y en inglés sale traducido', () => {
  assert.doesNotMatch(view.aiScreen(), /data-evolution-pending/);
  view.setLanguage('en');
  const plain = text(view.evolutionChoiceView(evolutionOptions(cards[132]), 'Eevee'));
  assert.match(plain, /Eevee can evolve in several ways\. Choose one:/);
  assert.match(plain, /Dark · power \d/);
  assert.doesNotMatch(plain, /Elige|poder|Siniestro/);
  assert.match(plain, /Cancel/);
});
