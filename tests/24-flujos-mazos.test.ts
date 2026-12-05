import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { autoComplete } from '../src/game/deckbuilder.ts';
import { EMPTY_BOOK, MAX_DECK_NAME, addDeck, renameDeck, setActiveDeck } from '../src/game/decks.ts';
import type { DeckBook } from '../src/game/decks.ts';
import { STARTER_COLLECTION } from '../src/game/drops.ts';
import type { Card } from '../src/game/types.ts';
import { byData, click, findAll, installBrowser, loadModule, treeText } from './_ui.ts';
import type { BrowserHandle, BrowserOptions, Mounted, Node } from './_ui.ts';
import { catalog } from './_util.ts';

const FULL = autoComplete([], catalog, STARTER_COLLECTION);
const SAVE_DELAY = 1200;

let browser: BrowserHandle;
let mounted: Mounted<unknown> | null = null;
let saved: DeckBook[] = [];
let events: string[] = [];
let module: Awaited<ReturnType<typeof loadModule<{ DeckBuilder: (props: Record<string, unknown>) => unknown }>>>;

async function start(book: DeckBook, options: { browser?: BrowserOptions; owned?: Record<string, number> } = {}): Promise<void> {
  browser = installBrowser(options.browser ?? { touch: false, width: 1280, height: 800 });
  module = await loadModule('src/components/DeckBuilder.tsx', { hooks: true });
  saved = [];
  events = [];
  mounted = module.__mount(module.DeckBuilder, {
    collection: catalog,
    owned: options.owned ?? STARTER_COLLECTION,
    book,
    onSave: (next: DeckBook) => {
      saved.push(next);
      events.push('save');
    },
    onClose: () => events.push('close'),
  });
}

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  browser?.uninstall();
  mock.timers.reset();
});

const tree = (): unknown => (mounted as Mounted<unknown>).result;
const act = (action: () => void): void => (mounted as Mounted<unknown>).act(action);
const one = (name: string, value?: string): Node => byData(tree(), name, value)[0];
const text = (name: string, value?: string): string => treeText(one(name, value));
const slots = (): Node[] => byData(tree(), 'data-deck-slot');
const tiles = (): Node[] => findAll(tree(), (node) => typeof node.type === 'function' && node.props.card !== undefined && typeof node.props.onAdd === 'function');
const lastSaved = (): DeckBook => saved[saved.length - 1];
const press = (name: string, value?: string): void => act(() => click(one(name, value), name));
const addTile = (index = 0, exclude: readonly string[] = []): string => {
  const tile = tiles().filter((candidate) => candidate.props.blockedMessage === null && !exclude.includes((candidate.props.card as Card).id))[index];
  assert.ok(tile !== undefined, 'no hay una carta que se pueda añadir');
  act(() => (tile.props.onAdd as () => void)());
  return (tile.props.card as Card).id;
};

function bookOf(count: number, options: { active?: string; names?: readonly string[]; cards?: readonly string[] } = {}): DeckBook {
  let book: DeckBook = EMPTY_BOOK;
  for (let index = 0; index < count; index++) {
    const created = addDeck(book, options.cards ?? FULL);
    assert.ok(created !== null);
    book = options.names?.[index] === undefined ? created.book : renameDeck(created.book, created.id, options.names[index]);
  }
  return options.active === undefined ? book : setActiveDeck(book, options.active);
}

test('MAZOS (flujo): «Nuevo mazo» crea y guarda al momento hasta 5; el sexto no se puede crear', async () => {
  await start(EMPTY_BOOK);
  assert.equal(text('data-deck-count'), 'Mazos (0/5)');
  for (let created = 1; created <= 5; created++) {
    press('data-deck-new');
    assert.equal(saved.length, created, 'cada creación se guarda en el momento, sin esperar');
    assert.equal(lastSaved().decks.length, created);
    assert.equal(text('data-deck-count'), `Mazos (${created}/5)`);
  }
  assert.deepEqual(lastSaved().decks.map((deck) => deck.name), ['Mazo 1', 'Mazo 2', 'Mazo 3', 'Mazo 4', 'Mazo 5']);
  assert.equal(lastSaved().activeId, null, 'crear un mazo no lo pone en uso');
  assert.equal(one('data-deck-new').props.disabled, true, 'con 5 el botón queda desactivado');
  assert.match(String(one('data-deck-new').props.title), /Ya tienes 5 mazos: borra uno para crear otro\./);
  assert.throws(() => click(one('data-deck-new')), /desactivado/);
  assert.equal(slots().length, 5);
});

test('MAZOS (flujo): la primera carta que se añade crea el primer mazo, y se guarda una sola vez tras la espera', async () => {
  await start(EMPTY_BOOK);
  const id = addTile();
  assert.equal(slots().length, 1, 'se crea «Mazo 1» solo');
  assert.equal(saved.length, 0, 'todavía no se ha guardado: se espera por si vienen más cambios');
  mock.timers.tick(SAVE_DELAY - 1);
  assert.equal(saved.length, 0);
  mock.timers.tick(1);
  assert.equal(saved.length, 1);
  assert.deepEqual(lastSaved().decks[0].cards, [id]);
  assert.equal(lastSaved().decks[0].name, 'Mazo 1');
});

test('MAZOS (flujo): varias ediciones seguidas generan un solo guardado (no se sube a la nube carta a carta)', async () => {
  await start(bookOf(1, { cards: [] }));
  const first = addTile(0);
  mock.timers.tick(500);
  const second = addTile(0, [first]);
  mock.timers.tick(500);
  const third = addTile(0, [first, second]);
  mock.timers.tick(SAVE_DELAY - 1);
  assert.equal(saved.length, 0, 'cada cambio reinicia la espera');
  mock.timers.tick(1);
  assert.equal(saved.length, 1, 'un único guardado');
  assert.deepEqual([...lastSaved().decks[0].cards].sort(), [first, second, third].sort());
});

test('MAZOS (flujo): Autocompletar rellena el mazo y «Usar este mazo» lo deja en uso al momento', async () => {
  await start(EMPTY_BOOK);
  assert.match(text('data-deck-fill'), /Autocompletar/);
  press('data-deck-fill');
  assert.equal(slots().length, 1, 'sin mazos, autocompletar crea el primero');
  assert.equal(one('data-deck-use').props.disabled, false, 'ya está completo: se puede usar');
  press('data-deck-use');
  assert.equal(saved.length, 1, 'usarlo se guarda en el momento, con las cartas incluidas');
  assert.equal(lastSaved().activeId, '1');
  assert.equal(lastSaved().decks[0].cards.length, 15);
  assert.equal(byData(tree(), 'data-deck-badge').length, 1, 'insignia «En uso»');
  assert.equal(text('data-deck-use'), 'En uso');
  assert.equal(one('data-deck-use').props.disabled, true, 'ya no hay nada más que hacer con él');
  assert.match(text('data-deck-notice'), /«Mazo 1» es ahora tu mazo en uso\./);
  mock.timers.tick(10_000);
  assert.equal(saved.length, 1, 'y la espera pendiente no lo vuelve a guardar');
});

test('MAZOS (flujo): solo se puede usar un mazo completo', async () => {
  await start(EMPTY_BOOK);
  press('data-deck-new');
  addTile();
  assert.equal(one('data-deck-use').props.disabled, true);
  assert.equal(one('data-deck-activate', '1').props.disabled, true);
  assert.throws(() => click(one('data-deck-activate', '1')), /desactivado/);
  mock.timers.tick(SAVE_DELAY);
  assert.equal(lastSaved().activeId, null, 'sigue sin mazo en uso');
  assert.match(text('data-deck-notice'), /Faltan|falta|Sobran|cartas/i, 'y el aviso dice qué le falta');
});

test('MAZOS (flujo): un mazo cuyas cartas ya no tienes no se puede usar', async () => {
  const lost = { ...STARTER_COLLECTION };
  delete lost[FULL[0]];
  await start(bookOf(1), { owned: lost });
  assert.equal(one('data-deck-activate', '1').props.disabled, true);
  assert.equal(one('data-deck-use').props.disabled, true);
});

test('MAZOS (flujo): borrar pide confirmación; si es el mazo en uso avisa de que se jugará con uno aleatorio', async () => {
  await start(bookOf(2, { active: '1' }));
  browser.answerConfirm(false);
  press('data-deck-delete', '1');
  assert.equal(browser.confirms.length, 1);
  assert.match(browser.confirms[0], /«Mazo 1»/);
  assert.match(browser.confirms[0], /Es el que usas ahora/);
  assert.match(browser.confirms[0], /mazo aleatorio/);
  assert.match(browser.confirms[0], /no se puede deshacer/);
  assert.equal(saved.length, 0, 'si dices que no, no pasa nada');
  assert.equal(slots().length, 2);

  browser.answerConfirm(true);
  press('data-deck-delete', '1');
  assert.equal(saved.length, 1, 'borrar se guarda al momento');
  assert.deepEqual(lastSaved().decks.map((deck) => deck.id), ['2']);
  assert.equal(lastSaved().activeId, null, 'sin mazo en uso: partidas con uno aleatorio');
  assert.equal(slots().length, 1);

  press('data-deck-delete', '2');
  assert.ok(!/Es el que usas ahora/.test(browser.confirms[2]), 'un mazo que no está en uso no lleva ese aviso');
  assert.match(browser.confirms[2], /Se perderá y no se puede deshacer/);
  assert.equal(lastSaved().decks.length, 0);
  assert.equal(slots().length, 0);
  assert.match(text('data-deck-empty'), /Todavía no tienes ningún mazo/);
  assert.equal(one('data-deck-new').props.disabled, false, 'con hueco libre se puede crear otro');
});

test('MAZOS (flujo): borrar uno de cinco libera el hueco y el id se reutiliza sin chocar', async () => {
  await start(bookOf(5, { active: '5' }));
  assert.equal(one('data-deck-new').props.disabled, true);
  press('data-deck-delete', '3');
  assert.equal(one('data-deck-new').props.disabled, false);
  press('data-deck-new');
  assert.equal(new Set(lastSaved().decks.map((deck) => deck.id)).size, 5);
  assert.equal(lastSaved().activeId, '5', 'el mazo en uso no cambia al borrar otro');
});

test('MAZOS (flujo): renombrar guarda al salir del campo, corta a 20 caracteres y no admite nombres vacíos', async () => {
  await start(bookOf(1));
  const change = (value: string): void => act(() => (one('data-deck-name-input').props.onChange as (event: unknown) => void)({ target: { value } }));
  const blur = (): void => act(() => (one('data-deck-name-input').props.onBlur as () => void)());
  change('Fuego');
  assert.match(treeText(slots()[0]), /Fuego/);
  assert.equal(saved.length, 0, 'mientras escribes no se guarda');
  blur();
  assert.equal(saved.length, 1);
  assert.equal(lastSaved().decks[0].name, 'Fuego');
  change('x'.repeat(50));
  assert.equal((one('data-deck-name-input').props.value as string).length, MAX_DECK_NAME);
  change('A\u0007B');
  assert.equal(one('data-deck-name-input').props.value, 'AB', 'sin caracteres de control');
  change('   ');
  blur();
  assert.equal(lastSaved().decks[0].name, 'Mazo 1', 'un nombre vacío vuelve al nombre por defecto');
  change('  Equipo   rojo  ');
  blur();
  assert.equal(lastSaved().decks[0].name, 'Equipo rojo', 'espacios recortados y colapsados');
});

test('MAZOS (flujo): las cartas que añades van al mazo seleccionado y a ningún otro', async () => {
  const some = FULL.slice(0, 3);
  await start(bookOf(2, { names: ['Fuego', 'Agua'], cards: some }));
  assert.equal(text('data-deck-name'), 'Fuego', 'al abrir se edita el primero');
  press('data-deck-select', '2');
  assert.equal(text('data-deck-name'), 'Agua');
  const added = addTile(0, some);
  mock.timers.tick(SAVE_DELAY);
  assert.equal(lastSaved().decks[0].cards.length, 3, 'Fuego no cambia');
  assert.deepEqual(lastSaved().decks[1].cards, [...some, added], 'Agua recibe la carta');
  press('data-deck-clear');
  mock.timers.tick(SAVE_DELAY);
  assert.deepEqual(lastSaved().decks[1].cards, [], 'Vaciar deja el mazo vacío, no lo borra');
  assert.equal(lastSaved().decks.length, 2);
});

test('MAZOS (flujo): al abrir se edita el mazo en uso', async () => {
  await start(bookOf(3, { names: ['Uno', 'Dos', 'Tres'], active: '3' }));
  assert.equal(text('data-deck-name'), 'Tres');
});

test('MAZOS (flujo): «Volver» guarda lo pendiente ANTES de cerrar, y desmontar también', async () => {
  await start(EMPTY_BOOK);
  const id = addTile();
  assert.equal(saved.length, 0);
  press('data-deck-close');
  assert.deepEqual(events, ['save', 'close'], 'primero se guarda, luego se cierra');
  assert.deepEqual(lastSaved().decks[0].cards, [id]);
  mounted?.unmount();
  mounted = null;
  browser.uninstall();

  await start(EMPTY_BOOK);
  addTile();
  (mounted as Mounted<unknown>).unmount();
  assert.equal(saved.length, 1, 'si la pantalla se cierra por otro camino (botón «atrás»), tampoco se pierde');
  mounted = null;
});

test('MAZOS (flujo): ya no existen «Completar al azar», «Mazo aleatorio» ni «Jugar con este mazo»', async () => {
  await start(bookOf(2, { active: '1' }));
  const all = treeText(tree());
  for (const gone of ['Completar al azar', 'Mazo aleatorio', 'Jugar con este mazo', 'Mi mazo']) assert.ok(!all.includes(gone), `no debe quedar «${gone}»`);
  assert.equal(byData(tree(), 'data-deck-random').length, 0);
  assert.equal(byData(tree(), 'data-deck-play').length, 0);
});

test('MAZOS (móvil): la vista alterna entre «Colección» y «Mazos», y al crear un mazo vuelve a la colección para llenarlo', async () => {
  await start(bookOf(1), { browser: { touch: true, width: 390, height: 844 } });
  const hidden = (node: Node): boolean => /(^|\s)hidden(\s|$)/.test(String(node.props.className));
  const collection = (): Node => findAll(tree(), (node) => node.type === 'section' && node.props['aria-label'] === 'Colección')[0];
  assert.deepEqual(byData(tree(), 'data-deck-tab').map((tab) => treeText(tab)), ['Colección', 'Mazos']);
  assert.ok(!hidden(collection()) && hidden(one('data-deck-panel')), 'al empezar se ve la colección');
  press('data-deck-tab', 'deck');
  assert.ok(hidden(collection()) && !hidden(one('data-deck-panel')), 'la pestaña «Mazos» enseña el panel');
  assert.equal(one('data-deck-tab', 'deck').props['aria-selected'], true);
  press('data-deck-new');
  assert.ok(!hidden(collection()) && hidden(one('data-deck-panel')), 'tras crear un mazo vuelve a la colección para añadir cartas');
});

test('MAZOS (PC): colección y mazos se ven a la vez, sin pestañas', async () => {
  await start(bookOf(1));
  assert.equal(byData(tree(), 'data-deck-tab').length, 0);
  assert.ok(!/(^|\s)hidden(\s|$)/.test(String(one('data-deck-panel').props.className)));
});

const filterNode = (prop: string): Node => {
  const node = findAll(tree(), (candidate) => typeof candidate.type === 'function' && candidate.props.prefix === 'deck' && prop in candidate.props)[0];
  assert.ok(node !== undefined, `no está el componente con ${prop}`);
  return node;
};
const panelNodes = (): Node[] => findAll(tree(), (candidate) => typeof candidate.type === 'function' && candidate.props.prefix === 'deck' && 'typeOptions' in candidate.props);
const setAdvanced = (patch: Record<string, unknown>): void => {
  const panel = filterNode('typeOptions');
  act(() => (panel.props.onChange as (filters: unknown) => void)({ ...(panel.props.filters as object), ...patch }));
};

test('MAZOS (filtros): los avanzados empiezan colapsados y filtran por tipo, poder, legendario y habilidad', async () => {
  const everything = Object.fromEntries(catalog.map((card) => [card.id, 3]));
  await start(EMPTY_BOOK, { owned: everything });
  assert.equal(panelNodes().length, 0, 'colapsados de entrada');
  const total = tiles().length;
  assert.ok(total > 100);

  act(() => (filterNode('onToggle').props.onToggle as () => void)());
  assert.equal(panelNodes().length, 1, 'se abren al pulsar');

  setAdvanced({ types: ['fire'] });
  assert.ok(tiles().length > 0 && tiles().length < total);
  assert.ok(tiles().every((tile) => (tile.props.card as Card).primaryType === 'fire'));

  setAdvanced({ power: 'top' });
  assert.ok(tiles().every((tile) => (tile.props.card as Card).power >= 8 && (tile.props.card as Card).primaryType === 'fire'));
  assert.equal(filterNode('onToggle').props.active, 2, 'el botón cuenta los filtros puestos');

  act(() => (filterNode('onClear').props.onClear as () => void)());
  assert.equal(tiles().length, total, 'quitar los avanzados devuelve toda la lista');

  setAdvanced({ legendary: 'yes' });
  const legendary = tiles().length;
  assert.ok(legendary > 0 && legendary < total);
  setAdvanced({ legendary: 'no' });
  assert.equal(tiles().length, total - legendary);
  setAdvanced({ legendary: 'all' });

  setAdvanced({ ability: 'without' });
  assert.ok(tiles().every((tile) => (tile.props.card as Card).ability === undefined));
  setAdvanced({ ability: 'with' });
  assert.ok(tiles().every((tile) => (tile.props.card as Card).ability !== undefined));
});
