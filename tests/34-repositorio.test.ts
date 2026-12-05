import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const ignore = readFileSync(new URL('.gitignore', root), 'utf8')
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line !== '' && !line.startsWith('#'));

/** Pasa un patrón sencillo de .gitignore (`*` y rutas con `/`) a una expresión regular sobre la ruta relativa. */
const toRegExp = (pattern: string): RegExp => {
  const anchored = pattern.includes('/') && !pattern.startsWith('*');
  const body = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\/$/, '(/.*)?');
  return new RegExp(anchored ? `^${body.replace(/^\\?\//, '')}$` : `(^|/)${body}$`);
};
/** Como Git: se recorren las líneas en orden y gana la última que coincide; una que empieza por `!` deja de ignorar lo que las anteriores ignoraban (`.env.*` y luego `!.env.example`). */
const ignored = (path: string): boolean => {
  let result = false;
  for (const line of ignore) {
    const negated = line.startsWith('!');
    if (toRegExp(negated ? line.slice(1) : line).test(path)) result = !negated;
  }
  return result;
};

test('REPOSITORIO: las claves de firma de Android y sus contraseñas nunca entran en git', () => {
  for (const secret of ['android/keystore.properties', 'android/sangre-de-dragon.keystore', 'android/otra.jks', 'copia/clave.keystore', 'release.jks', '.env']) {
    assert.ok(ignored(secret), `${secret} no está en .gitignore`);
  }
});

test('REPOSITORIO: todo lo que sea clave de firma que exista de verdad en android/ está cubierto por .gitignore', () => {
  const found = readdirSync(new URL('android/', root)).filter((name) => /\.(keystore|jks)$/.test(name) || name === 'keystore.properties');
  for (const name of found) assert.ok(ignored(`android/${name}`), `android/${name} se subiría al repositorio`);
});

test('REPOSITORIO: los sprites empaquetados y el código SÍ se versionan, y las compilaciones no', () => {
  for (const tracked of ['public/sprites/25.png', 'src/assets/logo.png', 'android/app/build.gradle', 'database.rules.json', '.env.example']) assert.ok(!ignored(tracked), `${tracked} no debería ignorarse`);
  for (const built of ['dist/index.html', 'dist-web/index.html', 'SangreDeKanto-0.11.apk', 'dist-web.zip', 'node_modules/react/index.js']) assert.ok(ignored(built), `${built} debería ignorarse`);
});

test('VERSI\u00d3N: package.json, package-lock.json y Android llevan el mismo n\u00famero, y el versionCode de Android sube', () => {
  const read = (path: string): string => readFileSync(new URL(path, root), 'utf8');
  const pkg = JSON.parse(read('package.json')) as { version: string };
  const lock = JSON.parse(read('package-lock.json')) as { version: string; packages: Record<string, { version?: string }> };
  const gradle = read('android/app/build.gradle');
  const name = /versionName\s+"([^"]+)"/.exec(gradle)?.[1];
  const code = Number(/versionCode\s+(\d+)/.exec(gradle)?.[1]);
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'package.json lleva un n\u00famero major.minor.patch');
  assert.equal(lock.version, pkg.version, 'package-lock.json (cabecera)');
  assert.equal(lock.packages[''].version, pkg.version, 'package-lock.json (paquete ra\u00edz)');
  assert.equal(name, pkg.version, 'versionName de Android');
  assert.ok(Number.isInteger(code) && code >= 14, `versionCode ${code}: Android exige uno mayor que el de cada versi\u00f3n publicada (la 0.11 llevaba 13)`);
});
