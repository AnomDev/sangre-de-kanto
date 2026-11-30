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

let directory;
let view;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-splash-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => { await rm(directory, { recursive: true, force: true }); });

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const read = async path => readFile(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('splash: enseña el emblema, el título, «Toca para entrar» y el lema al pie', () => {
  const html = view.splashView();
  assert.match(html, /data-splash/);
  assert.match(html, /data-splash-title/);
  assert.match(text(html), /Sangre de Kanto/);
  assert.doesNotMatch(text(html), /151 Pokémon|Juego táctico/, 'sin la frase descriptiva bajo el título');
  assert.match(html, /menu-emblem/);
  assert.match(html, /data-splash-skip/);
  assert.match(text(html), /Toca para entrar/);
  assert.match(html, /data-splash-slogan/);
  assert.match(text(html), /AnomDev · From Segovia with ❤️ to the world/);
  assert.doesNotMatch(html, /data-main-menu/, 'es una pantalla aparte, no el menú');
});

test('splash: el lema es exactamente el pedido y va pegado al borde inferior, por debajo de «Toca para entrar»', () => {
  assert.equal(view.SPLASH_SLOGAN, 'AnomDev · From Segovia with ❤️ to the world');
  const html = view.splashView();
  assert.ok(html.indexOf('data-splash-slogan') > html.indexOf('data-splash-skip'), 'el lema viene después en la pantalla');
  assert.match(html.slice(html.indexOf('data-splash-slogan') - 20), /absolute inset-x-0 bottom-0/, 'anclado abajo');
  assert.match(html, /safe-area-inset-bottom/, 'sin quedar tapado por la barra de inicio de un móvil');
});

test('splash: ya no tiene barra de carga ni cuenta atrás; espera a que el jugador toque', async () => {
  const html = view.splashView();
  assert.doesNotMatch(html, /progressbar/, 'sin barra de carga');
  assert.doesNotMatch(html, /data-leaving/, 'al abrirse no está ya saliendo');
  const component = await read('components/Splash.tsx');
  assert.doesNotMatch(component, /SPLASH_MS|SPLASH_REDUCED_MS|splashDuration|durationMs/, 'no queda lógica de duración');
  assert.doesNotMatch(component, /setTimeout\(\s*(finish|enter)/, 'ningún temporizador la cierra sola');
  const timers = component.match(/setTimeout/g) ?? [];
  assert.equal(timers.length, 1, 'el único temporizador es el del fundido de salida, que solo se arma al tocar');
  assert.ok(component.indexOf('setTimeout') > component.indexOf('const enter'), 'y está dentro de la función de entrar');
});

test('splash: entra con un clic, un toque o una tecla (no con las teclas que solo modifican), una sola vez y tras el fundido', async () => {
  const component = await read('components/Splash.tsx');
  assert.match(component, /addEventListener\('click', enter\)/, 'clic y toque');
  assert.match(component, /addEventListener\('keydown', onKey\)/, 'teclado');
  assert.match(component, /removeEventListener\('click', enter\)/, 'no deja escuchas colgando');
  assert.match(component, /removeEventListener\('keydown', onKey\)/);
  assert.match(component, /clearTimeout/, 'ni el temporizador del fundido');
  assert.doesNotMatch(component, /addEventListener\('pointerdown'/, 'no con pointerdown: el clic fantasma de un toque caería sobre el menú');
  assert.match(component, /if \(started\.current\) return/, 'una sola vez');
  assert.equal(view.SPLASH_LEAVE_MS, 350);
  for (const key of ['Shift', 'Control', 'Alt', 'Meta', 'F5']) assert.match(component, new RegExp(`'${key}'`), `${key} no cuenta como entrar`);
  assert.match(component, /event\.ctrlKey \|\| event\.metaKey \|\| event\.altKey/, 'ni los atajos con Ctrl, Cmd o Alt');
});

test('splash: la aplicación la muestra antes que nada y la deja salir una sola vez', async () => {
  const app = await read('App.tsx');
  assert.match(app, /import \{ Splash \} from '\.\/components\/Splash\.tsx'/);
  assert.match(app, /const \[splash, setSplash\] = useState\(true\)/, 'arranca visible');
  assert.match(app, /if \(splash\) return <Splash onDone=\{endSplash\} \/>/);
  const splashAt = app.indexOf('if (splash) return');
  assert.ok(splashAt > app.indexOf('const auth = useAuth()'), 'la sesión se resuelve por detrás mientras se ve la bienvenida');
  assert.ok(splashAt < app.indexOf("auth.status === 'loading'"), 'y va antes de cualquier otra pantalla de carga');
});

test('splash: sus estilos solo animan opacidad y escala, y «Toca para entrar» respira hasta que se toca', async () => {
  const css = await read('theme.css');
  assert.match(css, /\.splash\s*\{[^}]*transition: opacity/);
  assert.match(css, /\.splash\[data-leaving='true'\]\s*\{\s*opacity: 0;/);
  assert.match(css, /\.splash-halo\s*\{/);
  assert.match(css, /\.splash-prompt\s*\{[^}]*splash-breathe[^}]*infinite/, 'el aviso parpadea suave sin parar');
  const keyframes = css.slice(css.indexOf('@keyframes splash-breathe'), css.indexOf('@keyframes splash-breathe') + 120);
  assert.match(keyframes, /opacity/);
  assert.doesNotMatch(keyframes, /transform|filter|width|height|top|left/, 'solo opacidad: barato también en un móvil modesto');
});
