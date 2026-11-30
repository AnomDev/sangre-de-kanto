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
const { pokemonToCard } = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const { STARTER_COLLECTION } = await import(new URL('../src/game/drops.ts', import.meta.url));
const { buyPrice, sellValue, suggestPayment, TRADE_CONFIG } = await import(new URL('../src/game/trade.ts', import.meta.url));

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8')).map(pokemonToCard);
const byId = id => catalog.find(card => card.id === String(id));
const OWNED = { ...STARTER_COLLECTION, 13: 3, 10: 3, 19: 3, 21: 2, 72: 4, 54: 3, 66: 1 };

let directory;
let view;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-trueque-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => { await rm(directory, { recursive: true, force: true }); });

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const section = (html, marker) => html.split(marker)[1]?.split(/data-shop-card=|data-shop-give=/)[0] ?? '';
/** El botón de confirmar está desactivado (el atributo, no las clases `disabled:` de Tailwind). */
const confirmDisabled = html => /data-shop-confirm="true" disabled=""/.test(html);

test('menú: la tienda de trueque aparece solo cuando hay Pokédex y explica para qué sirve', () => {
  const html = view.menuWithShop();
  assert.match(html, /data-menu-shop/);
  assert.match(text(html), /Tienda de trueque/);
  assert.match(text(html), /repetidas/);
  assert.doesNotMatch(view.menu(true, true), /data-menu-shop/);
});

test('tienda: sin elegir nada enseña las cartas con su precio y explica la pérdida de cada cambio', () => {
  const html = view.shopView(catalog, OWNED, null, null, {});
  const plain = text(html);
  assert.match(html, /data-shop="true"/);
  assert.match(plain, /Tienda de trueque/);
  assert.match(html, new RegExp(`data-shop-loss[^>]*>${Math.round((1 - TRADE_CONFIG.sellRate) * 100)} %`));
  assert.match(plain, /Elige las cartas que quieres/);
  assert.match(html, /data-shop-empty/);
  assert.doesNotMatch(html, /data-shop-offer/);
  const cards = html.match(/data-shop-card="/g) ?? [];
  assert.equal(cards.length, 386, 'por defecto se ofrecen las 386: se pueden comprar tantas copias como se quiera');
  const electabuzz = section(html, 'data-shop-card="125"');
  assert.match(electabuzz, new RegExp(`data-price="${buyPrice(byId(125))}"`));
  assert.match(electabuzz, new RegExp(`${buyPrice(byId(125))} €`));
  assert.match(electabuzz, /data-have="0"/);
  const mewtwo = section(html, 'data-shop-card="150"');
  assert.match(mewtwo, new RegExp(`${buyPrice(byId(150))} €`));
  assert.ok(buyPrice(byId(150)) > buyPrice(byId(125)) * 10);
  const bulbasaur = section(html, 'data-shop-card="1"');
  assert.match(bulbasaur, /data-have="2"/, 'Bulbasaur, del que ya tienes dos, sigue a la venta');
  assert.doesNotMatch(bulbasaur, /disabled/, 'y se puede elegir para comprar una tercera');
  assert.match(bulbasaur, /Tienes ×2/);
  assert.match(section(html, 'data-shop-card="13"'), /Tienes ×3/);
});

test('tienda: el filtro de las que me faltan cuenta las cartas que aún no tienes y desactivado enseña todas', () => {
  const html = view.shopView(catalog, OWNED, null, null, {});
  assert.match(text(html), new RegExp(`Todas \\(386\\)`));
  assert.match(html, /data-shop-missing="true" aria-pressed="false"/);
  assert.doesNotMatch(html, /data-shop-buyable/);
});

test('tienda: al elegir una carta enseña su precio, lo que ofreces y tus cartas con lo que dan', () => {
  const html = view.shopView(catalog, OWNED, null, '125', {});
  const plain = text(html);
  assert.match(html, /data-shop-target="125"/);
  assert.match(html, new RegExp(`data-shop-target-price[^>]*>${buyPrice(byId(125))} €`));
  assert.match(html, /data-shop-offered[^>]*>0/);
  assert.match(html, /data-shop-offer/);
  assert.match(html, /data-shop-suggest/);
  assert.equal(confirmDisabled(html), true, 'sin oferta no se puede confirmar');
  assert.match(plain, /Ofrece cartas a cambio/);
  const rows = html.match(/data-shop-give="/g) ?? [];
  assert.equal(rows.length, Object.keys(OWNED).length, 'una fila por cada carta que tienes');
  const weedle = section(html, 'data-shop-give="13"');
  assert.match(weedle, new RegExp(`da <span data-shop-sell[^>]*>${sellValue(byId(13))}`));
  assert.match(weedle, /×3/);
  assert.match(weedle, /sobrante/, 'tiene 3 copias: una sobra');
  const bulbasaur = section(html, 'data-shop-give="1"');
  assert.match(bulbasaur, /rompe una pareja que evoluciona/, 'dar uno de los dos Bulbasaur se avisa');
  assert.doesNotMatch(html, /data-shop-give="125"/, 'la carta que compras no se ofrece como pago');
});

test('tienda: con una oferta suficiente se puede confirmar y se marca lo que das', () => {
  const pay = suggestPayment(OWNED, catalog, '125');
  const html = view.shopView(catalog, OWNED, null, '125', pay);
  assert.equal(confirmDisabled(html), false);
  assert.match(text(html), /Todo listo/);
  assert.match(html, new RegExp(`data-shop-offered[^>]*>(\\d+)<`));
  const offered = Number(html.match(/data-shop-offered[^>]*>(\d+)</)[1]);
  assert.ok(offered >= buyPrice(byId(125)));
  for (const [id, count] of Object.entries(pay)) assert.match(section(html, `data-shop-give="${id}"`), new RegExp(`data-give="${count}"`));
});

test('tienda: una oferta corta, de sobra o que rompe el mazo se explica y no se puede confirmar', () => {
  const short = view.shopView(catalog, OWNED, null, '125', { 13: 1 });
  assert.equal(confirmDisabled(short), true);
  assert.match(text(short), /Te faltan \d+ €/);
  const over = view.shopView(catalog, OWNED, null, '125', { ...suggestPayment(OWNED, catalog, '125'), 66: 1 });
  assert.equal(confirmDisabled(over), true);
  assert.match(text(over), /Te sobra/);
  const tight = { ...OWNED };
  delete tight[215];
  delete tight[315];
  const breaking = view.shopView(catalog, tight, null, '66', { 77: 1 });
  assert.equal(confirmDisabled(breaking), true);
  assert.match(text(breaking), /sin cartas distintas para armar un mazo/);
});

test('tienda: avisa cuando das cartas de tu mazo guardado', () => {
  const deck = ['1', '1', '4', '4', '7', '7', '16', '77', '95', '108', '113', '137', '38', '73', '126'];
  const calm = view.shopView(catalog, OWNED, deck, '125', {});
  assert.doesNotMatch(calm, /data-shop-deck-warning/);
  const inDeck = section(calm, 'data-shop-give="72"');
  assert.doesNotMatch(inDeck, /está en tu mazo/, 'Tentacool no está en este mazo');
  assert.match(section(calm, 'data-shop-give="1"'), /está en tu mazo/, 'los Bulbasaur sí');
  const warned = view.shopView(catalog, OWNED, deck, '125', { 1: 1 });
  assert.match(warned, /data-shop-deck-warning/);
  assert.match(text(warned), /rehacerlo en «Mi mazo»/);
  const safe = view.shopView(catalog, OWNED, deck, '125', { 13: 1 });
  assert.doesNotMatch(safe, /data-shop-deck-warning/);
});

test('tienda: se pueden elegir varias cartas y varias copias, con el total y lo que sobra', () => {
  const html = view.shopView(catalog, OWNED, null, null, {}, { 125: 1, 66: 2 });
  const plain = text(html);
  assert.match(html, /data-shop-basket/);
  assert.match(html, /data-shop-target="125"[^>]*data-buy="1"/);
  assert.match(html, /data-shop-target="66"[^>]*data-buy="2"/);
  const total = buyPrice(byId(125)) + buyPrice(byId(66)) * 2;
  assert.match(html, new RegExp(`data-shop-total[^>]*>${total} €`));
  assert.match(plain, /Total de la compra \(3 cartas\)/);
  assert.match(html, /data-shop-in-basket="2"/, 'la carta con dos copias en la compra lo marca en el catálogo');
  assert.match(html, /data-shop-clear-basket/);
  assert.doesNotMatch(html, /data-shop-give="125"/, 'lo que compras no se ofrece como pago');
  assert.doesNotMatch(html, /data-shop-give="66"/);
  assert.match(plain, /Ofrece cartas a cambio: tu compra cuesta \d+ €/);
});

test('tienda: con una compra múltiple bien pagada se puede confirmar y, si sobran euros, se avisa', () => {
  const buy = { 125: 1, 66: 1 };
  const pay = suggestPayment(OWNED, catalog, buy);
  const html = view.shopView(catalog, OWNED, null, null, pay, buy);
  assert.equal(confirmDisabled(html), false);
  const price = buyPrice(byId(125)) + buyPrice(byId(66));
  const offered = Number(html.match(/data-shop-offered[^>]*>(\d+)</)[1]);
  assert.ok(offered >= price);
  if (offered > price) assert.match(text(html), /te sobran \d+ €: añade otra carta a la compra/);
  else assert.match(text(html), /Todo listo: confirma el cambio/);
  const rich = view.shopView(catalog, { ...OWNED, 131: 1 }, null, null, { 131: 1 }, { 66: 1 });
  assert.equal(confirmDisabled(rich), false);
  assert.match(text(rich), /te sobran \d+ €/, 'pagar una carta barata con Lapras avisa de lo que sobra');
});
