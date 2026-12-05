import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { COLLECTION_STORAGE_KEY, claimReward, initialCollection, loadCollection, parseCollection, saveCollection } from '../src/game/collection.ts';
import type { CollectionState } from '../src/game/collection.ts';
import { fingerprint, fromCloud, toCloud } from '../src/game/cloudCollection.ts';
import { seededRng } from '../src/game/deck.ts';
import { STARTER_COLLECTION } from '../src/game/drops.ts';
import { buyPrice, suggestPayment, tradeCards, validateTrade } from '../src/game/trade.ts';
import { MAX_COINS, WALLET_CONFIG, payoutBase, rollPayout } from '../src/game/wallet.ts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { byData, findAll, installBrowser, loadModule, textOf, treeText } from './_ui.ts';
import type { BrowserHandle, Mounted, Node } from './_ui.ts';
import { catalog } from './_util.ts';

const options = { today: '2026-01-01', now: 1_700_000_000_000 };
const match = (mine: number, rival: number, turns: number) => ({ mine, rival, played: ['25'], evolutions: 0, turns });
const memory = (): { getItem(key: string): string | null; setItem(key: string, value: string): void } => {
  const data = new Map<string, string>();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
};

// ------------------------------------------------------------------------------------------------------------------ cuánto da cada partida

test('DINERO: cuantos más movimientos y más diferencia de puntos (al ganar), más da la partida', () => {
  const win = (mine: number, rival: number, turns: number): number => payoutBase({ outcome: 'win', mine, rival, turns });
  assert.ok(win(20, 10, 20) > win(20, 10, 10), 'más movimientos, más dinero');
  assert.ok(win(30, 10, 14) > win(20, 10, 14), 'más diferencia, más dinero');
  assert.ok(win(10, 10, 14) < win(11, 10, 14), 'ganar de uno vale menos que ganar de dos');
  assert.equal(payoutBase({ outcome: 'loss', mine: 5, rival: 30, turns: 14 }), payoutBase({ outcome: 'loss', mine: 5, rival: 5, turns: 14 }), 'perder por mucho o por poco da lo mismo: la diferencia solo cuenta al ganar');
  assert.ok(payoutBase({ outcome: 'loss', mine: 0, rival: 9, turns: 14 }) < payoutBase({ outcome: 'win', mine: 9, rival: 9, turns: 14 }), 'perder da menos que ganar');
  assert.ok(payoutBase({ outcome: 'win', mine: 9999, rival: 0, turns: 9999 }) <= WALLET_CONFIG.base + WALLET_CONFIG.perMove * WALLET_CONFIG.maxMoves + WALLET_CONFIG.perPoint * WALLET_CONFIG.maxMargin, 'los datos absurdos no disparan el premio');
  assert.equal(payoutBase({ outcome: 'win', mine: Number.NaN, rival: 0, turns: Number.NaN }), WALLET_CONFIG.base);
});

test('DINERO: es aleatorio (a veces cae y a veces no), siempre un entero entre 1 y el tope, y ganar da dinero más a menudo que perder', () => {
  const rng = seededRng(7);
  const stats = { win: { paid: 0, total: 0 }, loss: { paid: 0, total: 0 } };
  for (let index = 0; index < 4000; index++) {
    for (const outcome of ['win', 'loss'] as const) {
      const amount = rollPayout({ outcome, mine: outcome === 'win' ? 24 : 6, rival: outcome === 'win' ? 10 : 26, turns: 16 }, rng);
      assert.ok(Number.isInteger(amount) && amount >= 0 && amount <= WALLET_CONFIG.maxPayout, `cantidad ${amount}`);
      stats[outcome].total++;
      if (amount > 0) stats[outcome].paid++;
    }
  }
  const winRate = stats.win.paid / stats.win.total;
  const lossRate = stats.loss.paid / stats.loss.total;
  assert.ok(winRate > 0.7 && winRate < 0.9, `las victorias dan dinero un ${winRate}`);
  assert.ok(lossRate > 0.3 && lossRate < 0.5, `las derrotas dan dinero un ${lossRate}`);
  assert.ok(winRate > lossRate);
});

test('DINERO: el premio gordo existe pero es raro, y nunca pasa del tope', () => {
  const rng = seededRng(99);
  let big = 0;
  const games = 5000;
  for (let index = 0; index < games; index++) {
    const amount = rollPayout({ outcome: 'win', mine: 25, rival: 10, turns: 16 }, rng);
    if (amount > payoutBase({ outcome: 'win', mine: 25, rival: 10, turns: 16 }) * WALLET_CONFIG.spread.max + 1) big++;
    assert.ok(amount <= WALLET_CONFIG.maxPayout);
  }
  assert.ok(big > 0 && big / games < 0.1, `premios gordos: ${big} de ${games}`);
});

// ------------------------------------------------------------------------------------------------------------------ de dónde sale y dónde se guarda

test('DINERO: una victoria contra la IA da carta y, a veces, dinero; el monedero crece y el premio lo cuenta', () => {
  let state: CollectionState = initialCollection();
  let withMoney = 0;
  for (let index = 0; index < 60; index++) {
    const result = claimReward(state, catalog, { key: `g${index}`, mode: 'ai', outcome: 'win', match: match(24, 10, 16) }, { ...options, rng: seededRng(index + 1) });
    assert.equal(result.reward?.kind, 'card');
    const earned = result.reward !== null && result.reward.kind !== 'online' ? (result.reward.coins ?? 0) : 0;
    assert.equal(result.state.coins ?? 0, (state.coins ?? 0) + earned, 'lo que dice el premio es lo que entra en el monedero');
    if (earned > 0) withMoney++;
    state = result.state;
  }
  assert.ok(withMoney > 20 && withMoney < 60, `partidas con dinero: ${withMoney} de 60 (no siempre, pero casi siempre al ganar)`);
  assert.ok((state.coins ?? 0) > 100);
});

test('DINERO: perder o empatar también puede dar algo, pero menos; sin marcador de la partida no hay dinero', () => {
  let earnedLoss = 0;
  let earnedWin = 0;
  let state: CollectionState = initialCollection();
  for (let index = 0; index < 300; index++) {
    const loss = claimReward(state, catalog, { key: `l${index}`, mode: 'ai', outcome: 'loss', match: match(8, 22, 16) }, { ...options, rng: seededRng(index + 1) });
    earnedLoss += loss.reward !== null && loss.reward.kind === 'none' ? (loss.reward.coins ?? 0) : 0;
    const win = claimReward(state, catalog, { key: `w${index}`, mode: 'ai', outcome: 'win', match: match(22, 8, 16) }, { ...options, rng: seededRng(index + 1) });
    earnedWin += win.reward !== null && win.reward.kind === 'card' ? (win.reward.coins ?? 0) : 0;
  }
  assert.ok(earnedLoss > 0, 'perder da dinero alguna vez');
  assert.ok(earnedLoss < earnedWin / 2, `perder (${earnedLoss}) da bastante menos que ganar (${earnedWin})`);
  const without = claimReward(initialCollection(), catalog, { key: 'sin-marcador', mode: 'ai', outcome: 'win' }, { ...options, rng: seededRng(3) });
  assert.equal(without.state.coins, undefined);
});

test('DINERO: las partidas online no dan dinero y una partida ya premiada no lo da dos veces', () => {
  const online = claimReward(initialCollection(), catalog, { key: 'sala', mode: 'online', outcome: 'win', match: match(30, 5, 20) }, { ...options, rng: seededRng(1) });
  assert.deepEqual(online.reward, { kind: 'online', outcome: 'win' });
  assert.equal(online.state.coins, undefined);
  const first = claimReward(initialCollection(), catalog, { key: 'misma', mode: 'ai', outcome: 'win', match: match(30, 5, 20) }, { ...options, rng: seededRng(4) });
  const again = claimReward(first.state, catalog, { key: 'misma', mode: 'ai', outcome: 'win', match: match(30, 5, 20) }, { ...options, rng: seededRng(5) });
  assert.equal(again.reward, null);
  assert.equal(again.state, first.state);
});

test('DINERO: la carta que cae no depende de si cae dinero (el dinero se tira después)', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const withMatch = claimReward(initialCollection(), catalog, { key: 'a', mode: 'ai', outcome: 'win', match: match(24, 10, 16) }, { ...options, rng: seededRng(seed) });
    const withoutMatch = claimReward(initialCollection(), catalog, { key: 'a', mode: 'ai', outcome: 'win' }, { ...options, rng: seededRng(seed) });
    assert.deepEqual(withMatch.state.owned, withoutMatch.state.owned, `semilla ${seed}`);
  }
});

test('DINERO: se guarda en el navegador y en la nube, y un dato manipulado se corrige o se descarta', () => {
  const state: CollectionState = { ...initialCollection(), coins: 137 };
  const storage = memory();
  assert.equal(saveCollection(state, storage), true);
  assert.equal(loadCollection(catalog, storage).coins, 137);
  assert.equal(fromCloud(toCloud(state), catalog)?.coins, 137, 'viaja en la nube');
  assert.notEqual(fingerprint(state), fingerprint({ ...state, coins: 138 }), 'otro dispositivo con otro monedero cuenta como cambio');
  assert.equal(toCloud(initialCollection()).meta.includes('coins'), false, 'sin dinero no ocupa sitio');
  const saved = JSON.parse(String(storage.getItem(COLLECTION_STORAGE_KEY)));
  for (const bad of [-5, 0, 1.5, 'x', null, Number.NaN]) assert.equal(parseCollection(JSON.stringify({ ...saved, coins: bad }), catalog)?.coins, undefined, `coins ${String(bad)}`);
  assert.equal(parseCollection(JSON.stringify({ ...saved, coins: 1e12 }), catalog)?.coins, MAX_COINS, 'se limita al tope');
});

// ------------------------------------------------------------------------------------------------------------------ gastarlo en El Rastro

const card = (id: string) => catalog.find((item) => item.id === id) as (typeof catalog)[number];
const richOwned = { ...STARTER_COLLECTION };

test('EL RASTRO: se puede pagar solo con dinero, y se descuenta del monedero y cuenta como gastado', () => {
  const target = card('9');
  const price = buyPrice(target);
  const state: CollectionState = { ...initialCollection(), owned: richOwned, coins: price + 7 };
  const result = tradeCards(state, catalog, { buy: { [target.id]: 1 }, pay: {}, coins: price });
  assert.ok(result.ok, result.ok ? '' : result.message);
  assert.equal(result.state.coins, 7);
  assert.equal(result.state.owned[target.id], 1);
  assert.deepEqual({ ...result.state.owned, [target.id]: 0 }, { ...richOwned, [target.id]: 0 }, 'no se pierde ninguna carta');
  assert.equal(result.state.spent, price);
  assert.equal(result.coins, price);
  const all = tradeCards({ ...state, coins: price }, catalog, { buy: { [target.id]: 1 }, pay: {}, coins: price });
  assert.ok(all.ok && all.state.coins === undefined, 'a cero el monedero desaparece');
});

test('EL RASTRO: cartas y dinero suman al precio, y no se puede gastar más dinero del que hay ni que sobre ni un euro', () => {
  const target = card('143');
  const price = buyPrice(target);
  const give = card('25');
  const pay = { [give.id]: 1 };
  const worth = Math.floor(buyPrice(give) * 0.8);
  assert.ok(worth < price);
  const mixed = validateTrade(richOwned, catalog, { buy: { [target.id]: 1 }, pay, coins: price - worth }, 500);
  assert.ok(mixed.ok, mixed.ok ? '' : mixed.message);
  const short = validateTrade(richOwned, catalog, { buy: { [target.id]: 1 }, pay, coins: price - worth - 1 }, 500);
  assert.ok(!short.ok && short.error === 'NOT_ENOUGH_VALUE');
  const spare = validateTrade(richOwned, catalog, { buy: { [target.id]: 1 }, pay, coins: price - worth + 1 }, 500);
  assert.ok(!spare.ok && spare.error === 'OVERPAY', 'un euro de más es dinero tirado');
  const poor = validateTrade(richOwned, catalog, { buy: { [target.id]: 1 }, pay, coins: price - worth }, price - worth - 1);
  assert.ok(!poor.ok && poor.error === 'NOT_ENOUGH_MONEY');
  const moneyCovers = validateTrade(richOwned, catalog, { buy: { [target.id]: 1 }, pay, coins: price }, 500);
  assert.ok(!moneyCovers.ok && moneyCovers.error === 'OVERPAY', 'si el dinero ya cubre todo, la carta sobra');
  for (const bad of [-1, 1.5, Number.NaN]) assert.equal(validateTrade(richOwned, catalog, { buy: { [target.id]: 1 }, pay, coins: bad }, 500).ok, false, `coins ${bad}`);
});

test('EL RASTRO: sin monedero todo funciona como antes y con el dinero se ofrecen menos cartas', () => {
  const target = card('143');
  const owned = { ...richOwned, '131': 1, '126': 1 };
  const plain = suggestPayment(owned, catalog, target.id);
  assert.ok(plain !== null);
  const price = buyPrice(target);
  const covered = suggestPayment(owned, catalog, target.id, {}, price);
  assert.deepEqual(covered, {}, 'con dinero de sobra no hay que dar nada');
  const half = suggestPayment(owned, catalog, target.id, {}, Math.floor(price / 2));
  assert.ok(half !== null);
  const value = (pay: Record<string, number>): number => Object.entries(pay).reduce((sum, [id, count]) => sum + Math.floor(buyPrice(card(id)) * 0.8) * count, 0);
  assert.ok(value(half) < value(plain), 'con la mitad en dinero se dan menos cartas');
  assert.ok(value(half) + Math.floor(price / 2) >= price, 'y aun así se llega al precio');
  const sent = validateTrade(owned, catalog, { buy: { [target.id]: 1 }, pay: half, coins: Math.max(0, price - value(half)) }, price);
  assert.ok(sent.ok, sent.ok ? '' : sent.message);
});

// ------------------------------------------------------------------------------------------------------------------ la pantalla

let browser: BrowserHandle;
let mounted: Mounted<unknown> | null = null;
let trades: unknown[] = [];

async function startShop(coins: number): Promise<void> {
  browser = installBrowser({ touch: false, width: 1280, height: 800 });
  const module = await loadModule<{ Shop: (props: Record<string, unknown>) => unknown }>('src/components/Shop.tsx', { hooks: true });
  trades = [];
  mounted = module.__mount(module.Shop, {
    collection: catalog,
    owned: STARTER_COLLECTION,
    coins,
    deck: null,
    initialBasket: { '9': 1 },
    onTrade: (request: unknown) => {
      trades.push(request);
      return { ok: false, message: 'prueba' };
    },
    onClose: () => undefined,
  });
}

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  browser?.uninstall();
});

const tree = (): unknown => (mounted as Mounted<unknown>).result;
const act = (action: () => void): void => (mounted as Mounted<unknown>).act(action);
const one = (name: string): Node => {
  const node = byData(tree(), name)[0];
  assert.ok(node !== undefined, `falta ${name}`);
  return node;
};
const press = (name: string): void => act(() => (one(name).props.onClick as (event: unknown) => void)({ preventDefault: () => undefined, stopPropagation: () => undefined }));

test('EL RASTRO (pantalla): se llama «El Rastro», enseña tu dinero y lo usa por defecto para cubrir lo que no cubren las cartas', async () => {
  const price = buyPrice(card('9'));
  await startShop(price + 10);
  const text = treeText(tree());
  assert.ok(text.includes('El Rastro') && !text.includes('Tienda de trueque'));
  assert.equal(one('data-shop-wallet').props['data-shop-wallet'], price + 10);
  assert.ok(treeText(one('data-shop-wallet')).includes(`${price + 10} \u20ac`));
  assert.equal(one('data-shop-coins-used').props['data-shop-coins-used'], price, 'sin cartas ofrecidas, el dinero paga todo');
  assert.equal(treeText(one('data-shop-offered')).startsWith(String(price)), true);
  const confirm = one('data-shop-confirm');
  assert.equal(confirm.props.disabled, false, 'se puede confirmar solo con dinero');
  press('data-shop-confirm');
  assert.deepEqual(trades[0], { buy: { '9': 1 }, pay: {}, coins: price });
});

test('EL RASTRO (pantalla): se puede dejar el dinero sin usar, y sin dinero no hay interruptor', async () => {
  const price = buyPrice(card('9'));
  await startShop(price);
  assert.equal(one('data-shop-use-money').props['aria-checked'], true);
  press('data-shop-use-money');
  assert.equal(one('data-shop-use-money').props['aria-checked'], false);
  assert.equal(byData(tree(), 'data-shop-coins-used').length, 0);
  assert.equal(one('data-shop-confirm').props.disabled, true, 'sin dinero ni cartas ofrecidas no se puede pagar');
  mounted?.unmount();
  browser.uninstall();
  await startShop(0);
  assert.equal(byData(tree(), 'data-shop-use-money').length, 0);
  assert.equal(byData(tree(), 'data-shop-coins-used').length, 0);
  assert.ok(findAll(tree(), (node) => node.props['data-shop-wallet'] === 0).length >= 1, 'el monedero a cero también se ve');
});

test('RESUMEN DE PARTIDA: enseña el dinero que ha dado (con o sin carta) y nada si esta vez no cayó', async () => {
  const handle = installBrowser({ touch: false, width: 1280, height: 800 });
  try {
    const module = await loadModule<{ EndSummary: unknown }>('src/components/EndSummary.tsx');
    const score = { rows: [0, 1, 2].map((row) => ({ row, P1: 5, AI: 3, winner: 'P1' as const, points: 5 })), totals: { P1: 15, AI: 0 } };
    const render = (reward: unknown, winner = 'P1'): string => {
      return textOf(renderToStaticMarkup(createElement(module.EndSummary as never, { score, winner, onRestart: () => undefined, onClose: () => undefined, reward } as never)));
    };
    const drop = { card: card('25'), isNew: true, copies: 1, guaranteed: null, chance: 0.1 };
    assert.ok(render({ kind: 'card', drop, coins: 9 }).includes('A tu rival se le han caído 9 \u20ac'));
    assert.ok(render({ kind: 'none', outcome: 'loss', coins: 3 }, 'AI').includes('Has encontrado 3 \u20ac'));
    assert.ok(!render({ kind: 'none', outcome: 'loss', coins: 3 }, 'AI').includes('se le han caído'));
    assert.ok(render({ kind: 'none', outcome: 'draw', coins: 2 }, 'draw').includes('Has encontrado 2 \u20ac'));
    assert.ok(!render({ kind: 'card', drop }).includes('se le han caído'), 'sin dinero no hay línea');
    assert.ok(!render({ kind: 'online', outcome: 'win' }).includes('se le han caído'));
  } finally {
    handle.uninstall();
  }
});

test('MENÚ: el dinero no se enseña en el menú principal, solo dentro de El Rastro', async () => {
  const handle = installBrowser({ touch: false, width: 1280, height: 800 });
  try {
    const module = await loadModule<{ MainMenu: unknown }>('src/components/MainMenu.tsx');
    const html = renderToStaticMarkup(createElement(module.MainMenu as never, { hasCollection: true, onlineConfigured: false, deckIsCustom: false, collectionProgress: { owned: 34, total: 493 }, coins: 250, onPlayAi: () => undefined, onPlayOnline: () => undefined, onOpenDeckBuilder: () => undefined, onOpenShop: () => undefined } as never));
    assert.ok(!html.includes('data-wallet') && !textOf(html).includes('Tu dinero'), 'el menú no habla del dinero');
    assert.ok(textOf(html).includes('El Rastro'), 'pero sí enlaza con El Rastro');
  } finally {
    handle.uninstall();
  }
});

test('RITMO DEL DINERO: una partida media da entre 1 y 2 \u20ac y una carta de 400 \u20ac exige de media m\u00e1s de 200 partidas (si esto falla, el dinero se come la rareza de los legendarios)', () => {
  const rng = seededRng(2026);
  const typical = [
    { outcome: 'win', mine: 24, rival: 10, turns: 16 },
    { outcome: 'loss', mine: 8, rival: 22, turns: 18 },
  ] as const;
  let total = 0;
  const games = 20000;
  for (let index = 0; index < games; index++) total += rollPayout(typical[index % 2], rng);
  const perGame = total / games;
  assert.ok(perGame > 1 && perGame < 2, `\u20ac por partida: ${perGame.toFixed(2)}`);
  assert.ok(400 / perGame > 200, `partidas para 400 \u20ac: ${(400 / perGame).toFixed(0)}`);
  const cheapest = Math.min(...[1, 2, 3].map((cost) => Math.min(...catalog.filter((card) => card.cost === cost).map(buyPrice))));
  assert.ok(cheapest <= 4, 'las cartas m\u00e1s baratas siguen estando al alcance de las primeras partidas');
});
