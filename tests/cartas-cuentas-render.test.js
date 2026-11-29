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
  directory = await mkdtemp(join(tmpdir(), 'cartas-cuentas-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => { await rm(directory, { recursive: true, force: true }); });

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const noop = () => undefined;
const account = (props = {}) => view.accountView({ user: null, available: true, onSignedIn: noop, onSignedOut: noop, onClose: noop, ...props });
const menu = (props = {}) => view.menuAccount({ hasCollection: true, onlineConfigured: true, deckIsCustom: false, onPlayAi: noop, onPlayOnline: noop, onOpenDeckBuilder: noop, ...props });

test('cuenta sin sesión: formulario de acceso con las dos pestañas, correo y contraseña', () => {
  const html = account();
  const plain = text(html);
  assert.match(html, /data-account="true"/);
  assert.match(html, /data-account-form/);
  assert.match(html, /role="tablist"/);
  assert.match(html, /data-account-tab="login"[^>]*aria-selected="true"/, 'empieza en «Iniciar sesión»');
  assert.match(html, /data-account-tab="register"[^>]*aria-selected="false"/);
  assert.match(html, /type="email"[^>]*autoComplete="email"|autoComplete="email"[^>]*type="email"/);
  assert.match(html, /type="password"/);
  assert.match(html, /autoComplete="current-password"/, 'el gestor de contraseñas sabe que es un inicio de sesión');
  assert.match(plain, /Iniciar sesión/);
  assert.match(plain, /Crear cuenta/);
  assert.match(html, /data-account-forgot/);
  assert.match(plain, /He olvidado mi contraseña/);
  assert.doesNotMatch(html, /data-account-signed/);
  assert.doesNotMatch(html, /data-account-unavailable/);
  assert.match(html, /data-account-submit="true"(?! disabled)/);
  assert.match(plain, /El modo multijugador y las apuestas necesitan cuenta/);
  assert.match(html, /data-account-close/);
});

test('cuenta: si se abre por una razón (por ejemplo, el multijugador) se explica', () => {
  const html = account({ reason: 'Para jugar online necesitas una cuenta.' });
  assert.match(html, /data-account-reason/);
  assert.match(text(html), /Para jugar online necesitas una cuenta/);
  assert.doesNotMatch(account(), /data-account-reason/);
  assert.doesNotMatch(account({ reason: 'x', user: { uid: 'u', email: 'ash@correo.com' } }), /data-account-reason/, 'con la sesión iniciada ya no hace falta');
});

test('cuenta sin Firebase configurado: avisa, bloquea el formulario y deja seguir como invitado', () => {
  const html = account({ available: false });
  assert.match(html, /data-account-unavailable/);
  assert.match(text(html), /Las cuentas no están disponibles: faltan las credenciales de Firebase/);
  assert.match(text(html), /seguir jugando contra la IA como invitado/);
  assert.match(html, /data-account-submit="true" disabled=""/);
  assert.match(html, /data-account-forgot="true" disabled=""/);
  assert.match(html, /disabled=""[^>]*data-account-email-input|data-account-email-input[^>]*disabled=""/);
});

test('cuenta con sesión: enseña el correo, explica que la colección está en la nube y deja cerrar sesión', () => {
  const html = account({ user: { uid: 'Xk3Lq9ZmP2', email: 'ash@correo.com' } });
  const plain = text(html);
  assert.match(html, /data-account-signed/);
  assert.match(html, /data-account-email="true"[^>]*>ash@correo\.com</);
  assert.match(plain, /Sesión iniciada/);
  assert.match(plain, /Tu colección de cartas, tus deudas de apuestas y tu progreso están guardados en tu cuenta/);
  assert.match(plain, /No juegues con la misma cuenta en dos dispositivos a la vez/);
  assert.match(html, /data-account-signout/);
  assert.doesNotMatch(html, /data-account-form/, 'ya no hay formulario');
  assert.match(text(account({ user: { uid: 'u', email: '' } })), /Cuenta sin correo/);
});

test('menú: sin cuentas en esta versión es el de siempre (sin barra de cuenta)', () => {
  const html = menu();
  assert.doesNotMatch(html, /data-account-bar/);
  assert.match(text(html), /Entra en una sala abierta, crea la tuya o pasa el código a tu rival/);
});

test('menú, invitado: se ve que juegas como invitado, el botón para iniciar sesión y que online necesita cuenta', () => {
  const html = menu({ account: { email: null, sync: 'local' }, onOpenAccount: noop });
  const plain = text(html);
  assert.match(html, /data-account-bar/);
  assert.match(plain, /Jugando como invitado/);
  assert.match(plain, /Tu colección solo está en este navegador/);
  assert.match(html, /data-menu-account="true"[^>]*>\s*Iniciar sesión/);
  assert.match(plain, /Necesitas una cuenta para jugar online: inicia sesión o créala \(es gratis\)/);
  assert.doesNotMatch(html, /data-sync-status/);
  assert.doesNotMatch(html.match(/<button[^>]*data-play-online[^>]*>/)[0], /disabled=""/, 'se puede pulsar: lleva a crear la cuenta');
});

test('menú, con sesión: correo, botón «Cuenta» y el estado de la colección en la nube', () => {
  const synced = menu({ account: { email: 'ash@correo.com', sync: 'synced' }, onOpenAccount: noop });
  assert.match(text(synced), /ash@correo\.com/);
  assert.match(synced, /data-menu-account="true"[^>]*>\s*Cuenta/);
  assert.match(synced, /data-sync-status[^>]*class="[^"]*text-emerald-300/);
  assert.match(text(synced), /Colección guardada en tu cuenta/);
  assert.match(text(synced), /Entra en una sala abierta, crea la tuya/, 'con sesión ya no pide cuenta');
  assert.doesNotMatch(text(synced), /Necesitas una cuenta/);
  assert.match(text(menu({ account: { email: 'ash@correo.com', sync: 'saving' }, onOpenAccount: noop })), /Guardando en tu cuenta/);
  const failed = menu({ account: { email: 'ash@correo.com', sync: 'error' }, onOpenAccount: noop });
  assert.match(text(failed), /Sin sincronizar: se guardará en cuanto haya conexión/);
  assert.match(failed, /data-sync-status[^>]*class="[^"]*text-amber-300/);
  assert.doesNotMatch(menu({ account: { email: 'ash@correo.com', sync: 'local' }, onOpenAccount: noop }), /data-sync-status/);
});

test('menú: el aviso de la colección (migración, otro dispositivo, sin conexión) se puede cerrar', () => {
  const html = menu({ notice: 'Se ha subido a tu cuenta la colección que tenías en este navegador.', onDismissNotice: noop });
  assert.match(html, /data-collection-notice/);
  assert.match(text(html), /Se ha subido a tu cuenta la colección/);
  assert.match(html, /data-notice-dismiss/);
  assert.doesNotMatch(menu({ notice: null }), /data-collection-notice/);
  assert.doesNotMatch(menu(), /data-collection-notice/);
  assert.doesNotMatch(menu({ notice: 'x' }), /data-notice-dismiss/, 'sin función para cerrarlo no sale el botón');
});

test('menú: con Firebase sin configurar o sin Pokédex la nota de multijugador manda sobre la de la cuenta', () => {
  assert.match(text(menu({ onlineConfigured: false, account: { email: null }, onOpenAccount: noop })), /Multijugador no configurado/);
  assert.match(text(menu({ hasCollection: false, account: { email: null }, onOpenAccount: noop })), /Necesita la Pokédex descargada/);
});
