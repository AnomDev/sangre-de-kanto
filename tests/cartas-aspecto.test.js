import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const entry = fileURLToPath(new URL('./fixtures/render-entry.tsx', import.meta.url));
const modules = fileURLToPath(new URL('../node_modules', import.meta.url));
const src = new URL('../src/', import.meta.url);
const { build } = await import(pathToFileURL(join(modules, 'esbuild', 'lib', 'main.js')).href);
const { pokemonToCard } = await import(new URL('game/pokemonCards.ts', src));
const cardArt = await import(new URL('components/cardArt.tsx', src)).catch(() => null);

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemonToCard);
const byId = id => catalog.find(card => card.id === String(id));
const themeCss = await readFile(new URL('theme.css', src), 'utf8');
const indexCss = await readFile(new URL('index.css', src), 'utf8');
const tailwind = await readFile(new URL('../tailwind.config.js', src), 'utf8');

let directory;
let view;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-aspecto-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => { await rm(directory, { recursive: true, force: true }); });

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const tagOf = (html, marker) => { const at = html.indexOf(marker); return at < 0 ? '' : html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1); };

test('rareza: el coste decide el marco (1 = bronce, 2 = plata, 3 = oro) y solo las cinco cartas míticas son legendarias', async () => {
  const art = await import(new URL('components/cardArt.tsx', src)).catch(() => null);
  if (art === null) return;
  assert.deepEqual([1, 2, 3, 0, 9].map(cost => art.tierOf({ cost })), [1, 2, 3, 1, 3]);
  const legendary = catalog.filter(card => art.isLegendary(card)).map(card => card.name);
  assert.deepEqual(legendary, ['Articuno', 'Zapdos', 'Moltres', 'Mewtwo', 'Mew']);
  assert.equal(art.isLegendary({ id: '150#2' }), true, 'la segunda copia de un mazo también lo es');
  assert.equal(art.isLegendary({ id: '1' }), false);
  assert.equal(art.isLegendary({ id: 'c01' }), false, 'las cartas del mazo básico no');
});

test('mano: cada carta lleva su rareza, su color de tipo y su orden de entrada, y las legendarias su marco holográfico', () => {
  const cards = [byId(25), byId(2), byId(6), byId(150)];
  const html = view.handView(cards, true, cards.map(card => card.id));
  const tiers = [...html.matchAll(/data-card="(\d+)"[^>]*data-tier="(\d)"/g)].map(match => [match[1], match[2]]);
  assert.deepEqual(tiers, [['25', '1'], ['2', '2'], ['6', '3'], ['150', '3']]);
  assert.equal((html.match(/data-legendary="true"/g) ?? []).length, 1, 'solo Mewtwo es legendario');
  assert.match(tagOf(html, 'data-card="150"'), /data-legendary="true"/);
  assert.doesNotMatch(tagOf(html, 'data-card="6"'), /data-legendary/);
  const pikachu = tagOf(html, 'data-card="25"');
  assert.match(pikachu, /--type-color:#f5c518/);
  assert.match(pikachu, /--i:0/);
  assert.match(tagOf(html, 'data-card="150"'), /--i:3/);
  assert.match(html, /card-stage/, 'la ilustración va sobre su escenario');
  assert.match(html, /class="hand-title/, 'el rótulo de la mano tiene su propio fondo');
});

test('mano: las cartas sin jugadas, o fuera de tu turno, se apagan con un filtro y nunca con opacidad (el tablero se transparentaba)', () => {
  const cards = [byId(25), byId(2), byId(6)];
  const mine = view.handView(cards, true, ['25']);
  assert.match(tagOf(mine, 'data-card="25"'), /data-dim="false"/);
  assert.match(tagOf(mine, 'data-card="2"'), /data-dim="true"/);
  assert.match(tagOf(mine, 'data-card="6"'), /data-dim="true"/);
  assert.doesNotMatch(mine, /opacity-(60|70)/, 'ninguna carta usa opacidad para apagarse');
  const rival = view.handView(cards, false, ['25']);
  assert.doesNotMatch(rival, /data-card=/, 'en el turno del rival la mano está cerrada: solo queda el botón para abrirla');
  assert.match(rival, /data-hand-toggle/);
  assert.match(themeCss, /\.hand-card\[data-dim='true'\]\s*\{[^}]*filter:\s*grayscale/, 'y el filtro está definido');
});

test('tablero: cada carta lleva su rareza y escenario, las casillas atenuadas usan filtro y solo las recién tocadas llevan la ola de color', () => {
  const html = view.boardView([byId(25), byId(150), byId(6)], ['0,0', '1,0'], true);
  assert.match(tagOf(html, 'data-cell="0,0"'), /data-tier="1"/);
  assert.match(tagOf(html, 'data-cell="1,0"'), /data-tier="3"/);
  assert.match(tagOf(html, 'data-cell="1,0"'), /data-legendary="true"/);
  assert.match(tagOf(html, 'data-cell="2,0"'), /data-tier="3"/);
  assert.doesNotMatch(tagOf(html, 'data-cell="2,0"'), /data-legendary/, 'Charizard no es legendario');
  assert.doesNotMatch(tagOf(html, 'data-cell="0,0"'), /data-legendary/);
  assert.match(html, /tile-art card-stage/);
  const ripples = html.match(/data-fx-ripple/g) ?? [];
  assert.equal(ripples.length, 2, 'una ola por cada casilla reciente con dueño');
  assert.doesNotMatch(html, /opacity-40/, 'las casillas atenuadas no usan opacidad');
  assert.match(html, /is-dim/);
  assert.doesNotMatch(view.boardView([byId(25)], [], false), /is-dim|data-fx-ripple/);
});

test('ilustraciones: el sprite de 96 px va ampliado dentro de un marco que lo recorta; el arte oficial, sin envoltorio', () => {
  const sprite = view.artView(byId(4), 'thumb');
  assert.match(sprite, /data-sprite-frame/);
  assert.match(sprite, /overflow-hidden/);
  assert.match(sprite, /sprite-zoom/);
  assert.match(sprite, /data-card-image="sprite"/);
  assert.match(sprite, /image-rendering:pixelated/);
  assert.match(sprite, /alt="Charmander"/, 'el nombre sigue como texto alternativo (los recorridos de navegador lo usan)');
  const art = view.artView(byId(4), 'art');
  assert.doesNotMatch(art, /data-sprite-frame/);
  assert.match(art, /data-card-image="art"/);
  assert.match(themeCss, /\.sprite-zoom\s*\{[^}]*transform:\s*scale\(1\.\d+\)/);
});

test('resumen final: el confeti cae solo si ganas y es determinista; el diálogo lleva el color de quien gana', () => {
  const win = view.summaryFor('P1');
  assert.match(win, /data-confetti/);
  assert.equal((win.match(/<i style=/g) ?? []).length, 36);
  assert.equal(view.summaryFor('P1'), win, 'se pinta igual cada vez (nada de azar al renderizar)');
  assert.doesNotMatch(view.summaryFor('AI'), /data-confetti/);
  assert.doesNotMatch(view.summaryFor('draw'), /data-confetti/);
  assert.match(tagOf(win, 'data-end-summary'), /data-winner="P1"/);
  assert.match(tagOf(view.summaryFor('AI'), 'data-end-summary'), /data-winner="AI"/);
  const rows = win.match(/data-end-row="\d"[^>]*animation-delay:[\d.]+s/g) ?? [];
  assert.equal(rows.length, 3, 'las tres filas entran escalonadas');
  const reward = view.summaryWith({ kind: 'card', drop: { card: byId(150), isNew: true, copies: 1, guaranteed: null, chance: 0.01 } });
  assert.match(tagOf(reward, 'data-reward="card"'), /data-tier="3"/);
  assert.match(tagOf(reward, 'data-reward="card"'), /data-legendary="true"/);
  assert.match(reward, /reward-glow/, 'una carta nueva brilla');
  const copy = view.summaryWith({ kind: 'card', drop: { card: byId(150), isNew: false, copies: 2, guaranteed: null, chance: 0.01 } });
  assert.doesNotMatch(copy, /reward-glow/, 'una copia no');
});

test('menú: emblema, título dorado, botones con icono y la barra de colección proporcional a lo que tienes', () => {
  const html = view.menuWithProgress(18, 151);
  assert.match(html, /class="menu-emblem"/);
  assert.match(html, /class="menu-title/);
  assert.match(html, /menu-bg/);
  assert.match(html, /<span style="width:12%">/, '18 de 151 es el 12 %');
  assert.match(view.menuWithProgress(151, 151), /<span style="width:100%">/);
  assert.match(view.menuWithProgress(0, 151), /<span style="width:0%">/);
  const buttons = [...view.menuWithShop().matchAll(/<button[^>]*data-(play-ai|play-online|menu-deck|menu-shop)[^>]*>/g)];
  assert.deepEqual(buttons.map(match => match[1]), ['play-ai', 'play-online', 'menu-deck', 'menu-shop']);
  assert.deepEqual(buttons.map(match => /--i:(\d)/.exec(match[0])?.[1]), ['0', '1', '2', '3'], 'entran uno tras otro');
  assert.equal((view.menuWithShop().match(/class="menu-icon"/g) ?? []).length, 4);
  assert.match(text(view.menuWithShop()), /Jugar contra la IA/);
});

test('constructor y tienda: cada tarjeta lleva rareza, escenario y la marca que la libra del mínimo táctil de 44 px', () => {
  const owned = Object.fromEntries(catalog.map(card => [card.id, 2]));
  const deck = view.deckBuilderView(catalog, owned, true);
  assert.match(tagOf(deck, 'data-collection-card="150"'), /data-tier="3"/);
  assert.match(tagOf(deck, 'data-collection-card="150"'), /data-legendary="true"/);
  assert.match(tagOf(deck, 'data-collection-card="25"'), /data-tier="1"/);
  assert.equal((deck.match(/tile-frame/g) ?? []).length, 151);
  assert.ok((deck.match(/<button[^>]*\sdata-tile[\s=>]/g) ?? []).length >= 151, 'el botón principal de cada tarjeta lleva data-tile');
  const shop = view.shopView(catalog, owned, null, null, {});
  assert.equal((shop.match(/data-shop-card="/g) ?? []).length, 151);
  assert.equal((shop.match(/<button[^>]*data-shop-card="\d+"[^>]*\sdata-tile/g) ?? []).length, 151);
  assert.match(tagOf(shop, 'data-shop-card="6"'), /data-tier="3"/);
  assert.match(shop, /tile-frame/);
});

test('cabecera y barra de estado: emblema de marca, subtítulo identificable y brillo de turno solo en el tuyo', () => {
  const mine = view.aiScreen();
  assert.match(mine, /class="brand-mark"/);
  assert.match(mine, /<p data-subtitle/);
  assert.match(mine, /turn-glow/, 'en tu turno la barra de estado late');
  assert.doesNotMatch(view.onlineScreen('rivalTurn'), /turn-glow/, 'en el del rival no');
  assert.doesNotMatch(view.onlineScreen('finished'), /turn-glow/);
});

test('hoja de estilos: solo se animan propiedades baratas, sin backdrop-filter, y todo se detiene con «reducir movimiento»', async () => {
  const keyframes = [...themeCss.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)].map(match => ({ name: match[1], body: match[2] }));
  assert.ok(keyframes.length >= 8, `animaciones propias: ${keyframes.length}`);
  const allowed = new Set(['transform', 'opacity', 'background-position']);
  for (const { name, body } of keyframes) {
    const properties = [...body.matchAll(/([a-z-]+)\s*:/g)].map(match => match[1]);
    for (const property of properties) assert.ok(allowed.has(property), `@keyframes ${name} anima «${property}», que no es barata`);
  }
  const files = [];
  const walk = async (dir) => { for (const entry of await readdir(dir, { withFileTypes: true })) { const path = join(fileURLToPath(dir), entry.name); if (entry.isDirectory()) await walk(pathToFileURL(path + '/')); else files.push(path); } };
  await walk(new URL('.', src));
  const withoutComments = code => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const file of files.filter(name => /\.(css|tsx|ts)$/.test(name))) assert.doesNotMatch(withoutComments(await readFile(file, 'utf8')), /backdrop-filter|backdrop-blur/, `${file} usa backdrop-filter`);
  assert.match(indexCss, /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*animation:\s*none !important/);
  const used = new Set([...themeCss.matchAll(/animation:\s*([\w-]+)/g)].map(match => match[1]));
  const defined = new Set([...keyframes.map(item => item.name), ...[...tailwind.matchAll(/^\s{8}([\w-]+):\s*\{$/gm)].map(match => match[1]), ...[...indexCss.matchAll(/@keyframes\s+([\w-]+)/g)].map(match => match[1])]);
  for (const name of used) assert.ok(defined.has(name), `la animación «${name}» no está definida`);
});

test('hoja de estilos: la regla que arregla las tarjetas-botón en táctil conserva la altura automática (con min-height 44px o 0 la tienda se aplastaba)', () => {
  const rule = /@media \(pointer: coarse\)\s*\{\s*:where\([^)]*\)\s*button\[data-tile\][^{]*\{([^}]*)\}/.exec(themeCss);
  assert.ok(rule, 'existe la regla para button[data-tile] en táctil');
  assert.match(rule[1], /min-height:\s*auto/);
  assert.doesNotMatch(rule[1], /min-height:\s*(0|2\.75rem|44px)/);
  assert.match(indexCss, /min-height:\s*2\.75rem/, 'el resto de botones táctiles siguen con 44 px');
});

test('hoja de estilos: pantallas bajas ocultan el subtítulo y no los marcadores (el marcador global es un <p>)', () => {
  const blocks = [...themeCss.matchAll(/@media \(max-height: 520px\)\s*\{([\s\S]*?)\n\}\n/g)].map(match => match[1]).join('\n');
  assert.ok(blocks.length > 0, 'hay reglas para pantallas bajas');
  assert.match(blocks, /header \[data-subtitle\]/);
  assert.doesNotMatch(blocks, /header p\s*\{/, 'no se oculta cualquier <p> de la cabecera');
  assert.match(blocks, /\.plaque::before/, 'las tachuelas de los marcadores se quitan en pantallas bajas');
});
