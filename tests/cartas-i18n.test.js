import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const srcDir = fileURLToPath(new URL('../src/', import.meta.url));
const entry = fileURLToPath(new URL('./fixtures/render-entry.tsx', import.meta.url));
const modules = fileURLToPath(new URL('../node_modules', import.meta.url));
const { build } = await import(pathToFileURL(join(modules, 'esbuild', 'lib', 'main.js')).href);
const i18n = await import(new URL('../src/i18n/index.ts', import.meta.url));
const { EN } = await import(new URL('../src/i18n/en.ts', import.meta.url));
const trade = await import(new URL('../src/game/trade.ts', import.meta.url));
const deckbuilder = await import(new URL('../src/game/deckbuilder.ts', import.meta.url));
const { pokemonToCard } = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const { STARTER_COLLECTION } = await import(new URL('../src/game/drops.ts', import.meta.url));

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemonToCard);
const { t, setLanguage, getLanguage, resetLanguage, joinList, localeTag, LANGUAGE_STORAGE_KEY } = i18n;

async function sources(dir, out = []) {
  for (const entryInfo of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entryInfo.name);
    if (entryInfo.isDirectory()) {
      if (entryInfo.name !== 'i18n') await sources(full, out);
    } else if (/\.(ts|tsx)$/.test(entryInfo.name)) out.push(full);
  }
  return out;
}

const KEY = /\b[tT]\(\s*'((?:[^'\\]|\\.)*)'/g;
const unescape = (text) => text.replace(/\\(['\\n])/g, (_, ch) => (ch === 'n' ? '\n' : ch));
const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');

const usedKeys = new Map();
for (const file of await sources(srcDir)) {
  const text = await readFile(file, 'utf8');
  for (const match of text.matchAll(KEY)) {
    const key = unescape(match[1]);
    if (!usedKeys.has(key)) usedKeys.set(key, file.slice(srcDir.length));
  }
}

// el propio módulo de idioma usa este texto (joinList) y la prueba no escanea esa carpeta
usedKeys.set('{head} y {last}', 'i18n/index.ts');

let directory;
let view;
before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-i18n-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => {
  setLanguage('es');
  await rm(directory, { recursive: true, force: true });
});
afterEach(() => {
  setLanguage('es');
  view.setLanguage('es');
  delete globalThis.window;
  delete globalThis.document;
  resetLanguage();
});

test('todos los textos del juego tienen traducción al inglés, y no sobra ninguna', () => {
  assert.ok(usedKeys.size > 600, `textos encontrados: ${usedKeys.size}`);
  const missing = [...usedKeys].filter(([key]) => EN[key] === undefined).map(([key, where]) => `${where}: ${key.slice(0, 80)}`);
  assert.deepEqual(missing, [], `faltan traducciones:\n${missing.join('\n')}`);
  const stale = Object.keys(EN).filter((key) => !usedKeys.has(key));
  assert.deepEqual(stale, [], `traducciones que ya no se usan:\n${stale.join('\n')}`);
});

test('cada traducción conserva los mismos huecos {nombre} que el texto original y no deja español', () => {
  for (const [key, value] of Object.entries(EN)) {
    assert.equal(typeof value, 'string');
    assert.ok(value.trim() !== '', `vacía: ${key}`);
    assert.equal(holes(value), holes(key), `huecos distintos en «${key}» → «${value}»`);
    assert.doesNotMatch(value.replace(/Pok[eé]\w*/g, ''), /[áéíóúñ¿¡]/, `queda español en «${value}»`);
  }
});

test('por defecto el juego está en español y el texto no cambia', () => {
  resetLanguage();
  assert.equal(getLanguage(), 'es');
  assert.equal(t('Te faltan {n} €', { n: 5 }), 'Te faltan 5 €');
  assert.equal(t('Sin traducción {x}', { y: 1 }), 'Sin traducción {x}', 'un hueco sin valor se queda como está');
  assert.equal(t('Volver'), 'Volver');
});

test('en inglés se traduce, se rellenan los huecos y lo desconocido cae al español', () => {
  setLanguage('en');
  assert.equal(getLanguage(), 'en');
  assert.equal(t('Volver'), 'Back');
  assert.equal(t('Tu turno'), 'Your turn');
  assert.equal(t('Pokémon {id} sin nombre', { id: 25 }), 'Pokémon 25 without a name');
  assert.equal(t('Este texto no existe en el diccionario'), 'Este texto no existe en el diccionario');
  assert.equal(t('Este {x} tampoco', { x: 'texto' }), 'Este texto tampoco');
  setLanguage('es');
  assert.equal(t('Volver'), 'Volver');
});

test('el idioma se recuerda, se detecta del navegador la primera vez y un valor raro se ignora', () => {
  const data = {};
  globalThis.window = { localStorage: { getItem: (key) => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = value; } }, navigator: { language: 'en-GB' } };
  globalThis.document = { documentElement: {} };
  resetLanguage();
  assert.equal(getLanguage(), 'en', 'un navegador en inglés arranca en inglés');
  window.navigator.language = 'es-ES';
  resetLanguage();
  assert.equal(getLanguage(), 'es');
  window.navigator.language = 'fr-FR';
  resetLanguage();
  assert.equal(getLanguage(), 'es', 'cualquier otro idioma cae al español');
  setLanguage('en');
  assert.equal(data[LANGUAGE_STORAGE_KEY], 'en');
  assert.equal(document.documentElement.lang, 'en');
  window.navigator.language = 'es-ES';
  resetLanguage();
  assert.equal(getLanguage(), 'en', 'lo elegido manda sobre el idioma del navegador');
  data[LANGUAGE_STORAGE_KEY] = 'klingon';
  resetLanguage();
  assert.equal(getLanguage(), 'es', 'un valor guardado que no es un idioma se ignora');
});

test('quien escucha el idioma se entera del cambio y deja de oír al darse de baja', () => {
  let calls = 0;
  const stop = i18n.subscribeLanguage(() => { calls++; });
  setLanguage('en');
  setLanguage('es');
  assert.equal(calls, 2);
  stop();
  setLanguage('en');
  assert.equal(calls, 2);
});

test('listas y fechas se adaptan al idioma', () => {
  assert.equal(joinList([]), '');
  assert.equal(joinList(['a']), 'a');
  assert.equal(joinList(['a', 'b', 'c']), 'a, b y c');
  assert.equal(localeTag(), 'es-ES');
  setLanguage('en');
  assert.equal(joinList(['a', 'b', 'c']), 'a, b and c');
  assert.equal(joinList(['a', 'b']), 'a and b');
  assert.equal(localeTag(), 'en-GB');
});

test('los mensajes del juego (tienda, mazo) salen en el idioma elegido', () => {
  const owned = { ...STARTER_COLLECTION };
  const ask = (request) => trade.validateTrade(owned, catalog, request);
  assert.match(ask({ buyId: '999', pay: {} }).message, /Esa carta no existe/);
  assert.match(ask({ buyId: '125', pay: {} }).message, /Ofrece cartas a cambio: Electabuzz cuesta \d+ €/);
  setLanguage('en');
  assert.equal(ask({ buyId: '999', pay: {} }).message, 'That card does not exist.');
  assert.match(ask({ buyId: '125', pay: {} }).message, /Offer cards in exchange: Electabuzz costs \d+ €/);
  assert.match(ask({ buy: {}, pay: {} }).message, /Choose at least one card to buy/);
  const problems = deckbuilder.validateDeck(['1', '1', '4'], catalog, owned);
  assert.ok(problems.some((problem) => /Missing \d+ cards of cost \d/.test(problem)), problems.join(' | '));
});

test('pantallas en inglés: sin ningún texto en español y con el selector de idioma', () => {
  const owned = { ...STARTER_COLLECTION };
  const screens = {
    menu: () => view.menu(true, true),
    menuWithShop: () => view.menuWithShop(),
    shop: () => view.shopView(catalog, owned, null, '125', {}, { 125: 1, 66: 2 }),
    deckBuilder: () => view.deckBuilderView(catalog, owned, false),
    stats: () => view.statsView(undefined, owned, catalog),
    duel: () => view.aiScreen(),
    lobby: () => view.lobby(),
    summary: () => view.summaryFor('P1'),
    settings: () => view.settingsView(),
    accountGuest: () => view.accountView({ user: null, available: true, onSignedIn() {}, onSignedOut() {}, onClose() {} }),
    accountOff: () => view.accountView({ user: null, available: false, onSignedIn() {}, onSignedOut() {}, onClose() {} }),
    accountUser: () => view.accountView({ user: { uid: 'u1', email: 'ash@example.com' }, available: true, onSignedIn() {}, onSignedOut() {}, onClose() {} }),
    onlineMine: () => view.onlineScreen('myTurn'),
    onlineRival: () => view.onlineScreen('rivalTurn'),
    onlineEnd: () => view.onlineScreen('finished'),
    onlineSummary: () => view.onlineSummary(),
    summaryLoss: () => view.summaryFor('AI'),
    summaryDraw: () => view.summaryFor('draw'),
    emotes: () => view.emoteBarView(null, null),
    lobbyRich: () => view.lobbyWith(catalog, owned, true),
    rooms: () => view.openRoomsView([{ code: 'KNT42', name: 'Friendly', hostId: 'p1', hostName: 'Ash', bet: 5, at: 3 }, { code: 'ABCDE', name: 'Open', hostId: 'p2', hostName: '', bet: 1, at: 2 }], true, null, 5),
  };
  const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
  const SPANISH = /\b(mazo|partida|partidas|tienda|colecci[oó]n|elige|jugar|volver|ganas|cuesta|tus|cartas|carta|peones|peón|derrotas|victorias|ajustes|idioma)\b/i;
  view.setLanguage('es');
  const spanish = Object.fromEntries(Object.entries(screens).map(([name, render]) => [name, text(render())]));
  view.setLanguage('en');
  for (const [name, render] of Object.entries(screens)) {
    const plain = text(render());
    assert.doesNotMatch(plain, SPANISH, `${name}: queda español: ${plain.match(SPANISH)?.[0]}`);
    assert.notEqual(plain, spanish[name], `${name}: no cambió al pasar a inglés`);
  }
  const html = screens.settings();
  assert.match(html, /data-language="es"[^>]*aria-pressed="false"/);
  assert.match(html, /data-language="en"[^>]*aria-pressed="true"/);
  assert.match(text(html), /Settings/);
  assert.match(text(html), /Language/);
  assert.match(text(screens.menu()), /Play against the AI/);
  assert.match(screens.menu(), /data-menu-settings/);
  assert.match(text(screens.shop()), /Purchase total \(3 cards\)/);
  view.setLanguage('es');
  assert.match(text(screens.settings()), /Ajustes/);
  assert.match(screens.settings(), /data-language="es"[^>]*aria-pressed="true"/);
  assert.match(text(screens.menu()), /Jugar contra la IA/);
});

test('el menú tiene el botón de ajustes que abre el selector de idioma', async () => {
  const menu = await readFile(new URL('../src/components/MainMenu.tsx', import.meta.url), 'utf8');
  assert.match(menu, /data-menu-settings/);
  assert.match(menu, /<Settings onClose=/);
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /useLanguage\(\)/, 'la aplicación se repinta al cambiar de idioma');
});
