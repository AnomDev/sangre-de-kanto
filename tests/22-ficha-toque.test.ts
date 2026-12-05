import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { FakeElement, byData, installBrowser, loadModule } from './_ui.ts';
import type { BrowserHandle, Mounted } from './_ui.ts';

type Resolve = (key: string) => unknown;
interface Props {
  readonly resolve: Resolve;
  readonly suspendBoard: boolean;
  readonly tapInspect?: boolean;
}

const probe = (key: string, version = 1): unknown => ({ type: 'span', props: { 'data-probe': key, 'data-version': version } });
const everything: Resolve = (key) => probe(key);

let browser: BrowserHandle;
let layer: Mounted<unknown>;
let TooltipLayer: (props: Props) => unknown;
let LONG_PRESS_MS = 0;

async function open(props: Partial<Props> = {}, options: { touch?: boolean } = {}): Promise<void> {
  browser = installBrowser({ touch: options.touch ?? true, width: 390 });
  const module = await loadModule<{ TooltipLayer: (props: Props) => unknown; LONG_PRESS_MS: number }>('src/components/TooltipLayer.tsx', { hooks: true });
  TooltipLayer = module.TooltipLayer;
  LONG_PRESS_MS = module.LONG_PRESS_MS;
  layer = module.__mount(TooltipLayer, { resolve: everything, suspendBoard: false, tapInspect: true, ...props });
}

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
});

afterEach(() => {
  layer?.unmount();
  browser?.uninstall();
  mock.timers.reset();
});

const cell = (row: number, col: number): FakeElement => new FakeElement({ 'data-tip': `cell:${row},${col}` });
const shown = (): string[] => byData(layer.result, 'data-probe').map((node) => String(node.props['data-probe']));
const events = (element: FakeElement, pointerType: string, x = 50, y = 50) => ({ target: element, pointerType, clientX: x, clientY: y });
const down = (element: FakeElement, pointerType = 'touch', x = 50, y = 50): void => browser.dispatch('pointerdown', events(element, pointerType, x, y));
const up = (element: FakeElement, pointerType = 'touch', x = 50, y = 50): void => browser.dispatch('pointerup', events(element, pointerType, x, y));
const tap = (element: FakeElement): void => {
  down(element);
  up(element);
};

test('FICHA CON UN TOQUE: un toque corto sobre una carta del tablero abre su ficha al instante', async () => {
  await open();
  assert.deepEqual(shown(), []);
  tap(cell(1, 2));
  assert.deepEqual(shown(), ['cell:1,2'], 'sin esperar a ningún temporizador');
});

test('FICHA CON UN TOQUE: tocar la misma carta otra vez la cierra', async () => {
  await open();
  const card = cell(0, 3);
  tap(card);
  assert.deepEqual(shown(), ['cell:0,3']);
  tap(card);
  assert.deepEqual(shown(), [], 'segundo toque en la misma carta: se quita');
  tap(card);
  assert.deepEqual(shown(), ['cell:0,3'], 'y un tercero vuelve a abrirla');
});

test('FICHA CON UN TOQUE: tocar fuera la cierra, y tocar otra carta cambia a esa', async () => {
  await open();
  tap(cell(1, 1));
  tap(new FakeElement());
  assert.deepEqual(shown(), [], 'tocar un sitio sin ficha la cierra');
  tap(cell(1, 1));
  tap(cell(2, 4));
  assert.deepEqual(shown(), ['cell:2,4'], 'tocar otra carta pasa a la ficha de la nueva');
  tap(new FakeElement({ 'data-nada': 'x' }));
  assert.deepEqual(shown(), []);
});

test('FICHA CON UN TOQUE: un toque sobre un hijo de la carta (la imagen, el número) cuenta como tocar la carta', async () => {
  await open();
  const parent = cell(1, 3);
  const child = new FakeElement();
  child.parent = parent;
  tap(child);
  assert.deepEqual(shown(), ['cell:1,3']);
});

test('FICHA CON UN TOQUE: si el dedo se desliza (scroll o arrastre) no cuenta como toque', async () => {
  await open();
  const card = cell(1, 2);
  down(card, 'touch', 50, 50);
  browser.dispatch('pointermove', { target: card, pointerType: 'touch', clientX: 50, clientY: 90 });
  up(card, 'touch', 50, 90);
  assert.deepEqual(shown(), []);
  down(card, 'touch', 50, 50);
  browser.dispatch('pointermove', { target: card, pointerType: 'touch', clientX: 53, clientY: 54 });
  up(card, 'touch', 53, 54);
  assert.deepEqual(shown(), ['cell:1,2'], 'un temblor pequeño sí es un toque');
});

test('FICHA CON UN TOQUE: no se abre cuando el toque ya significa otra cosa (carta elegida, objetivo de Ditto, forma de evolución)', async () => {
  await open({ tapInspect: false });
  tap(cell(1, 2));
  assert.deepEqual(shown(), [], 'tapInspect desactivado: el toque es para jugar');
  layer.unmount();
  browser.uninstall();
  await open({ suspendBoard: true });
  tap(cell(1, 2));
  assert.deepEqual(shown(), [], 'con una carta elegida las fichas del tablero no estorban');
});

test('FICHA CON UN TOQUE: solo vale para cartas del tablero (la mano y las fichas de otras pantallas siguen con pulsación larga)', async () => {
  await open();
  const inHand = new FakeElement({ 'data-tip': 'card:25', 'data-tip-no-hold': '' });
  tap(inHand);
  assert.deepEqual(shown(), [], 'la mano no abre ficha al tocar');
  const tile = new FakeElement({ 'data-tip': 'card:25' });
  tap(tile);
  assert.deepEqual(shown(), [], 'una carta de la colección tampoco: ahí tocar es añadir');
});

test('FICHA CON UN TOQUE: la pulsación larga sigue funcionando como antes y su clic no ejecuta la acción', async () => {
  await open({ tapInspect: false });
  const card = cell(1, 2);
  down(card);
  assert.deepEqual(shown(), []);
  mock.timers.tick(LONG_PRESS_MS - 1);
  assert.deepEqual(shown(), [], 'todavía no han pasado 450 ms');
  mock.timers.tick(1);
  assert.deepEqual(shown(), ['cell:1,2']);
  up(card);
  let prevented = false;
  let stopped = false;
  browser.dispatch('click', { target: card, detail: 1, preventDefault: () => { prevented = true; }, stopPropagation: () => { stopped = true; } });
  assert.ok(prevented && stopped, 'el clic que sigue a la pulsación larga se descarta');
});

test('FICHA CON UN TOQUE: con tapInspect, un toque corto no deja pendiente la pulsación larga', async () => {
  await open();
  const card = cell(1, 2);
  tap(card);
  tap(card);
  assert.deepEqual(shown(), []);
  mock.timers.tick(LONG_PRESS_MS * 2);
  assert.deepEqual(shown(), [], 'el temporizador de pulsación larga se canceló al levantar el dedo');
});

test('FICHA CON RATÓN (PC): aparece al pasar por encima y se quita al salir; el clic del ratón no la abre ni la cierra', async () => {
  await open({}, { touch: false });
  const card = cell(1, 2);
  browser.dispatch('pointerover', events(card, 'mouse'));
  assert.deepEqual(shown(), [], 'tiene una pequeña espera de 140 ms');
  mock.timers.tick(140);
  assert.deepEqual(shown(), ['cell:1,2']);
  browser.dispatch('pointerout', { target: card, relatedTarget: new FakeElement(), pointerType: 'mouse' });
  assert.deepEqual(shown(), []);
  down(card, 'mouse');
  up(card, 'mouse');
  assert.deepEqual(shown(), [], 'con ratón el pointerup no cuenta como «toque»: no abre la ficha');
});

test('FICHA CON RATÓN (PC): los toques de dedo no se confunden con el ratón y el ratón no abre al instante', async () => {
  await open({}, { touch: false });
  const card = cell(0, 0);
  browser.dispatch('pointerover', events(card, 'touch'));
  mock.timers.tick(500);
  assert.deepEqual(shown(), [], 'un pointerover táctil no es «pasar el ratón»');
});

test('FICHA: Escape y quitar el foco la cierran', async () => {
  await open();
  tap(cell(1, 2));
  browser.dispatch('keydown', { key: 'Escape' });
  assert.deepEqual(shown(), []);
  tap(cell(1, 2));
  browser.dispatch('blur');
  assert.deepEqual(shown(), []);
});

test('FICHA: si no hay nada que enseñar (resolve devuelve null) no se abre nada', async () => {
  await open({ resolve: () => null });
  tap(cell(1, 2));
  assert.deepEqual(shown(), []);
});

test('FICHA: mientras está abierta se actualiza con la partida y se cierra si la carta desaparece', async () => {
  await open();
  tap(cell(1, 2));
  assert.equal(byData(layer.result, 'data-version')[0].props['data-version'], 1);
  layer.rerender({ resolve: (key: string) => probe(key, 2), suspendBoard: false, tapInspect: true });
  assert.equal(byData(layer.result, 'data-version')[0].props['data-version'], 2, 'el rival jugó y la ficha se refresca');
  layer.rerender({ resolve: () => null, suspendBoard: false, tapInspect: true });
  assert.deepEqual(shown(), [], 'la carta fue destruida: la ficha se quita sola');
});

test('FICHA: al elegir una carta de la mano (suspendBoard) la ficha abierta del tablero se cierra', async () => {
  await open();
  tap(cell(1, 2));
  assert.deepEqual(shown(), ['cell:1,2']);
  layer.rerender({ resolve: everything, suspendBoard: true, tapInspect: true });
  assert.deepEqual(shown(), []);
});

test('FICHA: al desmontar se quitan todos los escuchas de eventos', async () => {
  await open();
  const before = ['pointerdown', 'pointerup', 'pointerover', 'keydown', 'click'].map((type) => browser.listenerCount(type));
  assert.ok(before.every((amount) => amount > 0), `escuchas activos: ${before}`);
  layer.unmount();
  const after = ['pointerdown', 'pointerup', 'pointerover', 'keydown', 'click'].map((type) => browser.listenerCount(type));
  assert.deepEqual(after, [0, 0, 0, 0, 0]);
});
