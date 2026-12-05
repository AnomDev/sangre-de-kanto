import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { autoComplete } from '../src/game/deckbuilder.ts';
import { EMPTY_BOOK, MAX_DECKS, addDeck, renameDeck, setActiveDeck } from '../src/game/decks.ts';
import type { DeckBook } from '../src/game/decks.ts';
import { seededRng } from '../src/game/deck.ts';
import { STARTER_COLLECTION } from '../src/game/drops.ts';
import { createMatch, scoreBoard } from '../src/game/gameEngine.ts';
import { buildPokemonDeck } from '../src/game/pokemonCards.ts';
import type { Card } from '../src/game/types.ts';
import { count, installBrowser, loadModule, textOf } from './_ui.ts';
import type { BrowserOptions } from './_ui.ts';
import { catalog } from './_util.ts';

const PHONE: BrowserOptions = { touch: true, width: 390, height: 844 };
const TABLET: BrowserOptions = { touch: true, width: 820, height: 1180 };
const PC: BrowserOptions = { touch: false, width: 1280, height: 800 };
const FULL = autoComplete([], catalog, STARTER_COLLECTION);

/** Carga un componente, lo pinta con un navegador simulado y lo deja limpio. */
async function render(entry: string, name: string, props: Record<string, unknown>, browser: BrowserOptions = PC): Promise<string> {
  const handle = installBrowser(browser);
  try {
    const module = await loadModule<Record<string, unknown>>(entry);
    return renderToStaticMarkup(createElement(module[name] as never, props as never));
  } finally {
    handle.uninstall();
  }
}

function bookOf(count: number, options: { active?: string; names?: readonly string[]; cards?: readonly string[] } = {}): DeckBook {
  let book: DeckBook = EMPTY_BOOK;
  for (let index = 0; index < count; index++) {
    const created = addDeck(book, options.cards ?? FULL);
    assert.ok(created !== null);
    book = options.names?.[index] === undefined ? created.book : renameDeck(created.book, created.id, options.names[index]);
  }
  return options.active === undefined ? book : setActiveDeck(book, options.active);
}

const noop = (): void => undefined;

// ---------------------------------------------------------------------------------------------------------------- botón de pantalla completa

test('PANTALLA COMPLETA: sale en PC y no en móvil ni en tableta; tampoco si el navegador no la permite', async () => {
  const cases: readonly [string, BrowserOptions, boolean][] = [
    ['PC', PC, true],
    ['móvil', PHONE, false],
    ['tableta táctil', TABLET, false],
    ['móvil en horizontal', { touch: true, width: 844, height: 390 }, false],
    ['PC sin pantalla completa', { ...PC, fullscreenEnabled: false }, false],
  ];
  for (const [label, browser, expected] of cases) {
    const html = await render('src/components/FullscreenButton.tsx', 'FullscreenButton', {}, browser);
    assert.equal(html.includes('data-fullscreen'), expected, `${label}: ${html.slice(0, 80)}`);
  }
});

// ---------------------------------------------------------------------------------------------------------------- menú principal

const menuProps = { hasCollection: true, onlineConfigured: false, deckIsCustom: false, collectionProgress: { owned: 34, total: 493 }, onPlayAi: noop, onPlayOnline: noop, onOpenDeckBuilder: noop };

test('MENÚ: el botón se llama «Mazos» (nunca «Mi mazo») y explica qué mazo se usa', async () => {
  const random = textOf(await render('src/components/MainMenu.tsx', 'MainMenu', menuProps, PHONE));
  assert.ok(random.includes('Mazos'), random);
  assert.ok(!/Mi mazo/.test(random), 'ya no debe llamarse «Mi mazo»');
  assert.ok(random.includes('Ahora juegas con un mazo aleatorio de tus cartas. Crea tus mazos y elige uno.'));

  const using = textOf(await render('src/components/MainMenu.tsx', 'MainMenu', { ...menuProps, deckIsCustom: true, deckName: 'Fuego' }, PHONE));
  assert.ok(using.includes('Mazo en uso: Fuego. Lo usas en las dos modalidades.'), using);
  assert.ok(!using.includes('mazo aleatorio'));
});

test('MENÚ: si el mazo en uso ya no se puede jugar, avisa en ámbar y dice que se usa uno aleatorio', async () => {
  const html = await render('src/components/MainMenu.tsx', 'MainMenu', { ...menuProps, deckIsCustom: false, deckName: 'Fuego', deckBroken: true });
  assert.ok(textOf(html).includes('Tu mazo «Fuego» no está completo o tiene cartas que ya no tienes: se usa uno aleatorio.'), textOf(html));
  assert.match(html, /data-deck-note="?[^>]*text-amber-300/);
});

test('MENÚ: sin acceso al constructor (sin Pokédex) no sale el botón de mazos', async () => {
  const html = await render('src/components/MainMenu.tsx', 'MainMenu', { ...menuProps, onOpenDeckBuilder: undefined });
  assert.ok(!html.includes('data-menu-deck'));
});

test('MENÚ (inglés): «Decks» y el aviso del mazo en uso están traducidos', async () => {
  const html = textOf(await render('src/components/MainMenu.tsx', 'MainMenu', { ...menuProps, deckIsCustom: true, deckName: 'Fuego' }, { ...PHONE, language: 'en-GB' }));
  assert.ok(html.includes('Decks') && !/Mazos|Mi mazo/.test(html), html);
  assert.ok(html.includes('Deck in use: Fuego. You use it in both modes.'), html);
});

// ---------------------------------------------------------------------------------------------------------------- cabecera de partida

function headerProps(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const rng = seededRng(3);
  const game = createMatch({ decks: { P1: buildPokemonDeck(catalog, rng), AI: buildPokemonDeck(catalog, rng) }, rng });
  return { game, score: scoreBoard(game.board), winner: null, onExit: noop, ...overrides };
}

test('CABECERA: ya no lleva botones de mazos ni leyenda, ni el recuento de mano y mazo', async () => {
  const html = await render('src/components/Header.tsx', 'Header', headerProps());
  assert.ok(!html.includes('data-deckbuilder-open') && !html.includes('data-legend-toggle') && !html.includes('data-decks'));
  assert.ok(!html.includes('brand-mark') && !/en mano/.test(textOf(html)));
});

test('CABECERA: el botón de pantalla completa solo existe en PC (móvil y tableta no lo llevan)', async () => {
  assert.ok((await render('src/components/Header.tsx', 'Header', headerProps(), PC)).includes('data-fullscreen'));
  assert.ok(!(await render('src/components/Header.tsx', 'Header', headerProps(), PHONE)).includes('data-fullscreen'));
  assert.ok(!(await render('src/components/Header.tsx', 'Header', headerProps(), TABLET)).includes('data-fullscreen'));
});

// ---------------------------------------------------------------------------------------------------------------- constructor de mazos

const builder = (book: DeckBook, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ collection: catalog, owned: STARTER_COLLECTION, book, onSave: noop, onClose: noop, ...extra });

test('MAZOS (PC): sin mazos sale el aviso, «Nuevo mazo» activo y ya no existen los botones antiguos', async () => {
  const html = await render('src/components/DeckBuilder.tsx', 'DeckBuilder', builder(EMPTY_BOOK), PC);
  const text = textOf(html);
  assert.ok(text.includes(`Mazos (0/${MAX_DECKS})`), text);
  assert.ok(text.includes('Todavía no tienes ningún mazo'));
  assert.ok(text.includes('+ Nuevo mazo') && text.includes('Autocompletar') && text.includes('Vaciar'));
  for (const gone of ['Completar al azar', 'Mazo aleatorio', 'Jugar con este mazo', 'Mi mazo']) assert.ok(!text.includes(gone), `no debe quedar «${gone}»`);
  assert.ok(!html.includes('data-deck-random') && !html.includes('data-deck-play'));
  assert.ok(!/data-deck-new[^>]*disabled=""/.test(html), '«Nuevo mazo» debe estar activo');
  assert.ok(!html.includes('role="tablist"'), 'en PC las dos vistas van lado a lado, sin pestañas');
  assert.equal(count(html, /data-deck-slot=/g), 0);
});

test('MAZOS (móvil): pestañas «Colección» y «Mazos», con una sola vista a la vez', async () => {
  const html = await render('src/components/DeckBuilder.tsx', 'DeckBuilder', builder(bookOf(2)), PHONE);
  assert.ok(html.includes('role="tablist"'));
  const tabs = [...html.matchAll(/data-deck-tab="(\w+)"[^>]*>([^<]*)</g)].map((match) => [match[1], match[2]]);
  assert.deepEqual(tabs, [['collection', 'Colección'], ['deck', 'Mazos']]);
  assert.ok(!textOf(html).includes('Mi mazo'));
  assert.match(html, /<section aria-label="Mazos" data-deck-panel="true" class="[^"]*\bhidden\b/, 'al empezar se ve la colección y el panel de mazos queda oculto');
});

test('MAZOS: con 5 mazos «Nuevo mazo» se desactiva y explica por qué', async () => {
  const html = await render('src/components/DeckBuilder.tsx', 'DeckBuilder', builder(bookOf(5)), PC);
  assert.equal(count(html, /data-deck-slot=/g), 5);
  assert.ok(textOf(html).includes('Mazos (5/5)'));
  assert.match(html, /data-deck-new="true"[^>]*disabled=""|disabled=""[^>]*data-deck-new="true"/);
  assert.ok(html.includes('Ya tienes 5 mazos: borra uno para crear otro.'));
  const four = await render('src/components/DeckBuilder.tsx', 'DeckBuilder', builder(bookOf(4)), PC);
  assert.ok(!/data-deck-new="true"[^>]*disabled=""|disabled=""[^>]*data-deck-new="true"/.test(four), 'con 4 se puede crear otro');
});

test('MAZOS: el mazo en uso lleva la insignia «En uso» y solo hay uno; los incompletos se avisan', async () => {
  const book = setActiveDeck(bookOf(3, { names: ['Fuego', 'Agua', 'Planta'] }), '2');
  const html = await render('src/components/DeckBuilder.tsx', 'DeckBuilder', builder(book), PC);
  assert.equal(count(html, /data-deck-badge/g), 1);
  assert.match(html, /data-deck-slot="2" data-active="true"/);
  assert.match(html, /data-deck-slot="1" data-active="false"/);
  for (const name of ['Fuego', 'Agua', 'Planta']) assert.ok(textOf(html).includes(name), name);
  assert.ok(textOf(html).includes('Completo · 15/15 cartas'));

  const partial = bookOf(2, { cards: FULL.slice(0, 4) });
  const incomplete = await render('src/components/DeckBuilder.tsx', 'DeckBuilder', builder(partial), PC);
  assert.ok(textOf(incomplete).includes('Incompleto · 4/15 cartas'));
  assert.match(incomplete, /data-deck-activate="1"[^>]*disabled=""|disabled=""[^>]*data-deck-activate="1"/, 'un mazo incompleto no se puede usar');

  const brokenActive = setActiveDeck(partial, '1');
  const warn = textOf(await render('src/components/DeckBuilder.tsx', 'DeckBuilder', builder(brokenActive), PC));
  assert.ok(warn.includes('En uso, pero no está completo: de momento se juega con un mazo aleatorio.'), warn);
});

test('MAZOS: un mazo con una carta que ya no tienes se marca como revisable', async () => {
  const lost = { ...STARTER_COLLECTION };
  delete lost[FULL[0]];
  const html = textOf(await render('src/components/DeckBuilder.tsx', 'DeckBuilder', builder(bookOf(1), { owned: lost }), PC));
  assert.ok(html.includes('Tiene cartas que ya no tienes o que no encajan: revísalo.'), html);
});

test('MAZOS: el nombre se puede editar con límite de 20 caracteres y las cartas del mazo se listan', async () => {
  const html = await render('src/components/DeckBuilder.tsx', 'DeckBuilder', builder(bookOf(1, { names: ['Equipo rojo'] })), PC);
  assert.match(html, /data-deck-name-input="true"[^>]*maxLength="20"|maxLength="20"[^>]*data-deck-name-input="true"/);
  assert.match(html, /value="Equipo rojo"/);
  assert.ok(count(html, /data-deck-card=/g) > 0 && count(html, /data-deck-card=/g) <= 15);
  assert.ok(textOf(html).includes('Cartas de «Equipo rojo» (15)'));
});

test('MAZOS (inglés): todo el constructor está traducido', async () => {
  const text = textOf(await render('src/components/DeckBuilder.tsx', 'DeckBuilder', builder(setActiveDeck(bookOf(2), '1')), { ...PHONE, language: 'en-GB' }));
  for (const expected of ['Decks (2/5)', '+ New deck', 'Auto-complete', 'In use', 'Delete', 'Complete · 15/15 cards', 'Use']) assert.ok(text.includes(expected), `falta «${expected}» en: ${text.slice(0, 400)}`);
  assert.ok(!/Mazos|Borrar|Nuevo mazo|Completo ·/.test(text), 'queda texto en español');
});

// ---------------------------------------------------------------------------------------------------------------- ficha de carta

const cardNamed = (id: string): Card => catalog.find((card) => card.id === id) as Card;

test('FICHA: Eevee explica la regla de su evolución y las demás cartas no', async () => {
  const eevee = textOf(await render('src/components/CardTip.tsx', 'CardTip', { card: cardNamed('133') }));
  assert.ok(eevee.includes('Evoluciona (con otra copia encima) solo a una forma cuyo tipo ya esté en su fila, en una carta tuya o del rival.'), eevee);
  for (const id of ['25', '236', '132']) assert.ok(!(await render('src/components/CardTip.tsx', 'CardTip', { card: cardNamed(id) })).includes('data-tip-evo-rule'), `la carta ${id} no lleva esa regla`);
  const english = textOf(await render('src/components/CardTip.tsx', 'CardTip', { card: cardNamed('133') }, { ...PC, language: 'en-GB' }));
  assert.ok(english.includes('Evolves (with another copy on top) only into a form whose type is already in its row'), english);
});

test('FICHA: Ditto cuesta 2 y su texto habla de su misma fila', async () => {
  const html = await render('src/components/CardTip.tsx', 'CardTip', { card: cardNamed('132') });
  const text = textOf(html);
  assert.ok(text.includes('coste 2'), text);
  assert.ok(text.includes('Al jugarla: elige una carta de su misma fila (tuya o rival) y se transforma en ella, con 1 menos de poder.'), text);
  assert.ok(!text.includes('Al soltarla eliges una carta de su misma fila'), 'la línea de alcance ya no sale');
  assert.ok(!/del tablero \(tuya o rival\)/.test(text), 'quedan restos del texto antiguo');
  assert.equal(count(html, /from-amber-100/g), 2, 'dos peones de coste');
});

test('MENÚ: el sobre diario espera 8 horas; la cuenta admin lo tiene siempre listo, pero solo con la sesión iniciada', async () => {
  const opened = 1_700_000_000_000;
  const pack = (extra: Record<string, unknown>) => ({ ...menuProps, pack: { signedIn: true, packAt: opened, serverNow: () => opened + 1000, onOpen: noop, ...extra } });
  const waiting = await render('src/components/MainMenu.tsx', 'MainMenu', pack({}), PHONE);
  assert.match(waiting, /data-pack-ready="false"/);
  assert.match(waiting, /data-menu-pack="true"[^>]*\sdisabled=""/, 'sin ser admin, el botón está apagado mientras espera');
  assert.ok(textOf(waiting).includes('Próximo sobre en'));
  const admin = await render('src/components/MainMenu.tsx', 'MainMenu', pack({ unlimited: true }), PHONE);
  assert.match(admin, /data-pack-ready="true"/);
  assert.ok(!/data-menu-pack="true"[^>]*\sdisabled=""/.test(admin), 'el admin no tiene el botón apagado');
  assert.ok(textOf(admin).includes('Sin espera'));
  const guest = await render('src/components/MainMenu.tsx', 'MainMenu', pack({ unlimited: true, signedIn: false }), PHONE);
  assert.ok(!textOf(guest).includes('Sin espera'), 'sin sesión no hay privilegios');
  const english = textOf(await render('src/components/MainMenu.tsx', 'MainMenu', pack({ unlimited: true }), { ...PHONE, language: 'en-GB' }));
  assert.ok(english.includes('No waiting: open as many packs as you like.'), english);
});
