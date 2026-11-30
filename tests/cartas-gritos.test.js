import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const game = fileURLToPath(new URL('../', import.meta.url)).replaceAll('\\', '/');
const modules = `${game}node_modules`;
const { build } = await import(pathToFileURL(join(modules, 'esbuild', 'lib', 'main.js')).href);

let directory;
let audio;
let created;

/** Un `Audio` de mentira: guarda lo que se le pide y cuenta las reproducciones, sin necesitar navegador. */
class FakeAudio {
  constructor() {
    this.volume = 1;
    this.src = '';
    this.preload = '';
    this.currentTime = 0;
    this.plays = 0;
    this.listeners = new Map();
    created.push(this);
  }
  addEventListener(name, handler) { this.listeners.set(name, handler); }
  load() {}
  play() { this.plays += 1; return Promise.resolve(); }
}

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-gritos-'));
  await writeFile(join(directory, 'entry.ts'), `
export { CRY_VOLUME, playCry, preloadCries } from '${game}src/audio/cries.ts';
export { setMuted } from '${game}src/audio/engine.ts';
`);
  const outfile = join(directory, 'audio.cjs');
  await build({ entryPoints: [join(directory, 'entry.ts')], outfile, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  globalThis.Audio = FakeAudio;
  audio = createRequire(import.meta.url)(outfile);
});
after(async () => {
  delete globalThis.Audio;
  await rm(directory, { recursive: true, force: true });
});
beforeEach(() => {
  created = [];
  audio.setMuted(false);
});

test('gritos: el volumen es bajo (a la altura de los efectos) y siempre menor que el de antes, que tapaba el resto del sonido', () => {
  assert.equal(typeof audio.CRY_VOLUME, 'number');
  assert.ok(audio.CRY_VOLUME > 0, 'sigue sonando');
  assert.ok(audio.CRY_VOLUME <= 0.3, `volumen de los gritos: ${audio.CRY_VOLUME}`);
  assert.ok(audio.CRY_VOLUME < 0.6, 'mucho menos que el 0,6 con el que se quejaron de que sonaban demasiado alto');
});

test('gritos: el elemento de audio suena exactamente a ese volumen, también al reproducirlo otra vez, y se reutiliza', () => {
  audio.playCry(25);
  assert.equal(created.length, 1);
  const [clip] = created;
  assert.match(clip.src, /cries\/pokemon\/legacy\/25\.ogg$/);
  assert.equal(clip.volume, audio.CRY_VOLUME);
  assert.equal(clip.plays, 1);
  clip.volume = 1;
  audio.playCry(25);
  assert.equal(created.length, 1, 'el mismo grito no crea otro elemento');
  assert.equal(clip.volume, audio.CRY_VOLUME, 'y se vuelve a poner a su volumen aunque alguien lo hubiera subido');
  assert.equal(clip.plays, 2);
});

test('gritos: los que se descargan de antemano también nacen con el volumen bajo', () => {
  audio.preloadCries([4, 7, 150, 386]);
  assert.equal(created.length, 4);
  for (const clip of created) {
    assert.equal(clip.volume, audio.CRY_VOLUME);
    assert.equal(clip.preload, 'auto');
    assert.equal(clip.plays, 0, 'descargar no reproduce');
  }
});

test('gritos: silenciado no suena nada, y números que no son un Pokémon tampoco', () => {
  audio.setMuted(true);
  audio.playCry(26);
  assert.equal(created.length, 0, 'con el sonido apagado ni siquiera se crea el audio');
  audio.setMuted(false);
  for (const bad of [0, -1, 1026, 2.5, Number.NaN]) audio.playCry(bad);
  assert.equal(created.length, 0);
  audio.playCry(385);
  assert.equal(created.length, 1, 'y un Pokémon de Hoenn de verdad sí suena');
});

test('gritos: si no existe el de los juegos clásicos, prueba el de las entregas actuales, con el mismo volumen', () => {
  audio.playCry(251);
  const [clip] = created;
  assert.match(clip.src, /legacy\/251\.ogg$/);
  clip.listeners.get('error')();
  assert.match(clip.src, /latest\/251\.ogg$/);
  assert.equal(clip.volume, audio.CRY_VOLUME);
  clip.listeners.get('error')();
  assert.match(clip.src, /latest\/251\.ogg$/, 'solo se reintenta una vez');
});
