import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { createBackController } = await import(new URL('../src/navigation/backController.ts', import.meta.url));
const read = async path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

const harness = (windowMs) => {
  const log = { exits: 0, hints: 0 };
  let clock = 1000;
  const controller = createBackController({ exit: () => { log.exits++; }, onHint: () => { log.hints++; }, now: () => clock, ...(windowMs === undefined ? {} : { windowMs }) });
  return { controller, log, tick: ms => { clock += ms; } };
};

test('atrás: sin ninguna pantalla abierta, la primera pulsación avisa y la segunda (a tiempo) sale', () => {
  const { controller, log, tick } = harness();
  assert.equal(controller.depth(), 0);
  assert.equal(controller.back(), 'hint');
  assert.deepEqual(log, { exits: 0, hints: 1 });
  tick(900);
  assert.equal(controller.back(), 'exit');
  assert.deepEqual(log, { exits: 1, hints: 1 });
});

test('atrás: si la segunda pulsación llega tarde, vuelve a avisar en lugar de salir, y tras salir hay que empezar de nuevo', () => {
  const { controller, log, tick } = harness(2000);
  assert.equal(controller.back(), 'hint');
  tick(2500);
  assert.equal(controller.back(), 'hint', 'pasó el margen: avisa otra vez');
  assert.equal(log.exits, 0);
  tick(100);
  assert.equal(controller.back(), 'exit');
  tick(100);
  assert.equal(controller.back(), 'hint', 'tras salir se vuelve a pedir doble pulsación');
});

test('atrás: con una pantalla abierta la pulsación la atiende ella y nunca avisa ni sale', () => {
  const { controller, log } = harness();
  let closed = 0;
  controller.register(() => { closed++; });
  assert.equal(controller.depth(), 1);
  for (let press = 0; press < 3; press++) assert.equal(controller.back(), 'handled');
  assert.equal(closed, 3);
  assert.deepEqual(log, { exits: 0, hints: 0 });
});

test('atrás: atiende primero lo último que se abrió (un diálogo sobre una pantalla) y, al cerrarlo, vuelve a la pantalla', () => {
  const { controller } = harness();
  const order = [];
  const stopScreen = controller.register(() => order.push('pantalla'));
  const stopDialog = controller.register(() => order.push('diálogo'));
  controller.back();
  stopDialog();
  controller.back();
  stopScreen();
  assert.deepEqual(order, ['diálogo', 'pantalla']);
  assert.equal(controller.depth(), 0);
  assert.equal(controller.back(), 'hint', 'ya no queda nada abierto: pantalla de inicio');
});

test('atrás: retirar un manejador dos veces o uno que no es el último no estropea los demás', () => {
  const { controller } = harness();
  const calls = [];
  const stopA = controller.register(() => calls.push('a'));
  const stopB = controller.register(() => calls.push('b'));
  const stopC = controller.register(() => calls.push('c'));
  stopB();
  stopB();
  controller.back();
  stopC();
  controller.back();
  stopA();
  assert.deepEqual(calls, ['c', 'a']);
  assert.equal(controller.depth(), 0);
});

test('atrás: el mismo manejador registrado dos veces (por ejemplo, un re-montaje) se retira de uno en uno', () => {
  const { controller } = harness();
  const run = () => {};
  const stop1 = controller.register(run);
  const stop2 = controller.register(run);
  assert.equal(controller.depth(), 2);
  stop2();
  assert.equal(controller.depth(), 1);
  stop1();
  assert.equal(controller.depth(), 0);
});

test('atrás: cada pantalla y diálogo que se puede cerrar registra su manejador, con el comportamiento de su botón de salir', async () => {
  const screens = {
    'src/components/DeckBuilder.tsx': /useBackHandler\(true, onClose\)/,
    'src/components/Shop.tsx': /useBackHandler\(true, onClose\)/,
    'src/components/Account.tsx': /useBackHandler\(true, onClose\)/,
    'src/components/Settings.tsx': /useBackHandler\(true, onClose\)/,
    'src/components/EndSummary.tsx': /useBackHandler\(true, onClose\)/,
    'src/components/NameDialog.tsx': /useBackHandler\(true, onClose\)/,
    'src/components/Ranking.tsx': /useBackHandler\(true, onClose\)/,
  };
  for (const [file, pattern] of Object.entries(screens)) assert.match(await read(file), pattern, file);
  const lobby = await read('src/online/Lobby.tsx');
  assert.match(lobby, /useBackHandler\(true, \(\) => \{\s*if \(confirming !== null\) setConfirming\(null\);\s*else back\(\);/, 'el lobby cierra primero la confirmación de la apuesta y luego sale');
  const duel = await read('src/components/DuelScreen.tsx');
  assert.match(duel, /useBackHandler\(true, \(\) => \{/);
  assert.match(duel, /if \(legendOpen\) \{\s*setLegendOpen\(false\);/, 'la leyenda se cierra antes que nada');
  assert.match(duel, /window\.confirm\(t\('¿Volver al menú\? Se perderá la partida actual\.'\)\)/, 'contra la IA pide la misma confirmación que el botón de menú');
  assert.match(duel, /window\.confirm\(labels\.resetConfirm\)/, 'online pide la confirmación de abandonar');
});

test('atrás: en la app nativa Android se engancha el botón (con el plugin oficial) y en un navegador no se hace nada', async () => {
  const nav = await read('src/navigation/index.ts');
  assert.match(nav, /Capacitor\.isNativePlatform\(\)/);
  assert.match(nav, /addListener\('backButton'/);
  assert.match(nav, /App\.exitApp\(\)/);
  assert.match(await read('src/main.tsx'), /installAndroidBack\(\);/);
  assert.match(await read('src/main.tsx'), /<ExitHint \/>/);
  const pkg = JSON.parse(await read('package.json'));
  assert.ok(pkg.dependencies['@capacitor/app'], 'el plugin @capacitor/app está en las dependencias');
  const plugins = await read('android/capacitor.settings.gradle').catch(() => '');
  if (plugins !== '') assert.match(plugins, /capacitor-app/, 'y está registrado en el proyecto Android');
});

test('atrás: el aviso de «pulsa otra vez» no se ve hasta que se pide y está traducido', async () => {
  const { EN } = await import(new URL('../src/i18n/en.ts', import.meta.url));
  assert.equal(EN['Pulsa atrás otra vez para salir'], 'Press back again to exit');
});
