import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { STARTER_COLLECTION } from '../src/game/drops.ts';
import { buyPrice } from '../src/game/trade.ts';
import type { Card } from '../src/game/types.ts';
import { byData, findAll, installBrowser, loadModule, treeText } from './_ui.ts';
import type { BrowserHandle, Mounted, Node } from './_ui.ts';
import { catalog } from './_util.ts';

let browser: BrowserHandle;
let mounted: Mounted<unknown> | null = null;

async function start(): Promise<void> {
  browser = installBrowser({ touch: false, width: 1280, height: 800 });
  const module = await loadModule<{ Shop: (props: Record<string, unknown>) => unknown }>('src/components/Shop.tsx', { hooks: true });
  mounted = module.__mount(module.Shop, {
    collection: catalog,
    owned: STARTER_COLLECTION,
    deck: null,
    onTrade: () => ({ ok: false, message: 'no' }),
    onClose: () => undefined,
  });
}

beforeEach(async () => {
  await start();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  browser?.uninstall();
});

const tree = (): unknown => (mounted as Mounted<unknown>).result;
const act = (action: () => void): void => (mounted as Mounted<unknown>).act(action);
const cards = (): Card[] => byData(tree(), 'data-shop-card').map((node) => catalog.find((card) => card.id === String(node.props['data-shop-card'])) as Card);
const part = (prop: string): Node => {
  const node = findAll(tree(), (candidate) => typeof candidate.type === 'function' && candidate.props.prefix === 'shop' && prop in candidate.props)[0];
  assert.ok(node !== undefined, `no está el componente con ${prop}`);
  return node;
};
const panelOpen = (): boolean => findAll(tree(), (candidate) => typeof candidate.type === 'function' && candidate.props.prefix === 'shop' && 'typeOptions' in candidate.props).length > 0;
const setAdvanced = (patch: Record<string, unknown>): void => {
  const panel = part('typeOptions');
  act(() => (panel.props.onChange as (filters: unknown) => void)({ ...(panel.props.filters as object), ...patch }));
};
const priceInput = (name: 'data-shop-price-min' | 'data-shop-price-max'): Node => {
  const input = byData(tree(), name)[0];
  assert.ok(input !== undefined, `falta ${name}`);
  return input;
};
const typePrice = (name: 'data-shop-price-min' | 'data-shop-price-max', value: string): void => act(() => (priceInput(name).props.onChange as (event: unknown) => void)({ target: { value } }));
const openAdvanced = (): void => act(() => (part('onToggle').props.onToggle as () => void)());

test('TIENDA: ya no sale el aviso «Elige las cartas que quieres a la izquierda…» y el recuadro de estado solo aparece cuando hay algo que decir', () => {
  assert.equal(byData(tree(), 'data-shop-notice').length, 0);
  assert.ok(!treeText(tree()).includes('Elige las cartas que quieres a la izquierda'));
});

test('TIENDA: los filtros avanzados empiezan colapsados y, al abrirlos, el precio va de 0 € a la carta más cara', () => {
  const total = cards().length;
  assert.ok(total > 100);
  assert.equal(panelOpen(), false);
  openAdvanced();
  assert.equal(panelOpen(), true);
  const top = Math.max(...catalog.map(buyPrice));
  assert.equal(priceInput('data-shop-price-min').props.value, 0);
  assert.equal(priceInput('data-shop-price-max').props.value, top);
  assert.equal(cards().length, total, 'con los valores por defecto no se filtra nada');
  assert.equal(part('onToggle').props.active, 0);
});

test('TIENDA: el filtro de precio deja solo las cartas dentro del intervalo y se puede combinar con los demás', () => {
  openAdvanced();
  const total = cards().length;
  typePrice('data-shop-price-min', '10');
  typePrice('data-shop-price-max', '30');
  const inRange = cards();
  assert.ok(inRange.length > 0 && inRange.length < total);
  assert.ok(inRange.every((card) => buyPrice(card) >= 10 && buyPrice(card) <= 30));
  assert.equal(part('onToggle').props.active, 1, 'el precio cuenta como un filtro');

  setAdvanced({ types: ['fire'] });
  assert.ok(cards().every((card) => card.primaryType === 'fire' && buyPrice(card) >= 10 && buyPrice(card) <= 30));
  assert.equal(part('onToggle').props.active, 2);

  act(() => (part('onClear').props.onClear as () => void)());
  assert.equal(cards().length, total, 'quitar los avanzados devuelve el precio por defecto y toda la lista');
  assert.equal(priceInput('data-shop-price-min').props.value, 0);
});

test('TIENDA: un precio fuera de rango se ajusta, uno vacío vuelve al valor por defecto y un intervalo al revés sigue funcionando', () => {
  openAdvanced();
  const top = Math.max(...catalog.map(buyPrice));
  typePrice('data-shop-price-max', '99999');
  assert.equal(priceInput('data-shop-price-max').props.value, top, 'no pasa de la carta más cara');
  typePrice('data-shop-price-min', '-5');
  assert.equal(priceInput('data-shop-price-min').props.value, 0, 'no baja de 0');
  typePrice('data-shop-price-min', '');
  assert.equal(priceInput('data-shop-price-min').props.value, 0, 'vacío = 0');
  typePrice('data-shop-price-min', '30');
  typePrice('data-shop-price-max', '10');
  assert.ok(cards().length > 0 && cards().every((card) => buyPrice(card) >= 10 && buyPrice(card) <= 30), 'con el mínimo mayor que el máximo se usa el intervalo igualmente');
});

test('TIENDA: los filtros avanzados de tipo, poder, legendario y habilidad también filtran el catálogo', () => {
  openAdvanced();
  const total = cards().length;
  setAdvanced({ types: ['water'], power: 'low' });
  assert.ok(cards().length > 0 && cards().length < total);
  assert.ok(cards().every((card) => card.primaryType === 'water' && card.power >= 1 && card.power <= 3));
  setAdvanced({ types: [], power: 'all', legendary: 'yes' });
  const legendary = cards().length;
  assert.ok(legendary > 0 && legendary < total);
  setAdvanced({ legendary: 'no' });
  assert.equal(cards().length, total - legendary);
});
