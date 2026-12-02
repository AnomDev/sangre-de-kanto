import assert from 'node:assert/strict';
import { test } from 'node:test';
import { claimReward, initialCollection } from '../src/game/collection.ts';
import type { CollectionState } from '../src/game/collection.ts';
import { seededRng } from '../src/game/deck.ts';
import { DROP_CONFIG, STARTER_COLLECTION, advancePity, aiCap, aiMistakeRate, dropOdds, rollDrop } from '../src/game/drops.ts';
import { canFieldDeck } from '../src/game/deckbuilder.ts';
import { MAX_SPENT } from '../src/game/collection.ts';
import { buyPrice, sellValue, suggestPayment, tradeCards, tradeValue, validateTrade } from '../src/game/trade.ts';
import { catalog, randomOwned, totalCopies } from './_util.ts';

const options = { today: '2026-01-01', now: 1_700_000_000_000 };
const summary = { mine: 12, rival: 8, played: ['25', '4'], evolutions: 1 };
const valueOf = (owned: Readonly<Record<string, number>>): number => catalog.reduce((sum, card) => sum + (owned[card.id] ?? 0) * tradeValue(card), 0);

test('la colección inicial existe y permite armar un mazo', () => {
  const known = new Set(catalog.map((card) => card.id));
  for (const id of Object.keys(STARTER_COLLECTION)) assert.ok(known.has(id), `carta inicial ${id}`);
  assert.ok(canFieldDeck(STARTER_COLLECTION, catalog));
  assert.deepEqual(initialCollection().owned, STARTER_COLLECTION);
});

test('las probabilidades de drop suman 1 y todas son positivas', () => {
  for (const owned of [STARTER_COLLECTION, randomOwned(seededRng(3), 120)]) {
    for (const minCost of [1, 2, 3]) {
      const odds = dropOdds(catalog, owned, minCost);
      assert.ok(odds.length > 0);
      assert.ok(odds.every((entry) => entry.chance > 0 && entry.chance <= 1));
      assert.ok(Math.abs(odds.reduce((sum, entry) => sum + entry.chance, 0) - 1) < 1e-9, `suma con minCost ${minCost}`);
      assert.ok(odds.every((entry) => entry.card.cost >= minCost));
    }
  }
});

test('rollDrop nunca devuelve null y respeta la garantía', () => {
  const rng = seededRng(11);
  for (let index = 0; index < 3000; index++) {
    const plain = rollDrop(catalog, STARTER_COLLECTION, { uncommon: 0, rare: 0 }, rng);
    assert.ok(plain !== null && plain.card.cost >= 1);
    const uncommon = rollDrop(catalog, STARTER_COLLECTION, { uncommon: DROP_CONFIG.pity.uncommonAfter, rare: 0 }, rng);
    assert.ok(uncommon !== null && uncommon.card.cost >= 2 && uncommon.guaranteed === 'uncommon');
    const rare = rollDrop(catalog, STARTER_COLLECTION, { uncommon: 99, rare: DROP_CONFIG.pity.rareAfter }, rng);
    assert.ok(rare !== null && rare.card.cost === 3 && rare.guaranteed === 'rare');
  }
});

test('el contador de garantía sube con cada partida y se reinicia al salir una carta de su nivel', () => {
  const start = { uncommon: 0, rare: 0 };
  assert.deepEqual(advancePity(start, 'win', null), { uncommon: 1, rare: 1 });
  assert.deepEqual(advancePity(start, 'loss', null), { uncommon: 0.5, rare: 0.5 });
  assert.deepEqual(advancePity(start, 'draw', null), { uncommon: 0.25, rare: 0.25 });
  const mid = catalog.find((card) => card.cost === 2)!;
  const top = catalog.find((card) => card.cost === 3)!;
  assert.deepEqual(advancePity({ uncommon: 6, rare: 6 }, 'win', mid), { uncommon: 0, rare: 7 });
  assert.deepEqual(advancePity({ uncommon: 6, rare: 16 }, 'win', top), { uncommon: 0, rare: 0 });
});

test('la dificultad de la IA es monótona y está acotada', () => {
  let previousCap = 0;
  let previousMistake = 1;
  for (let distinct = 0; distinct <= 493; distinct += 5) {
    assert.ok(aiCap(distinct) >= previousCap && aiCap(distinct) <= DROP_CONFIG.ai.maxCap);
    const mistake = aiMistakeRate(distinct);
    assert.ok(mistake >= 0 && mistake <= DROP_CONFIG.ai.mistakeStart && mistake <= previousMistake + 1e-12);
    previousCap = aiCap(distinct);
    previousMistake = mistake;
  }
  assert.equal(aiMistakeRate(493), 0);
});

test('PREMIOS: una partida online no da carta ni mueve la garantía, gane quien gane', () => {
  for (const outcome of ['win', 'loss', 'draw'] as const) {
    const state = initialCollection();
    const result = claimReward(state, catalog, { key: `room-${outcome}`, mode: 'online', outcome, match: summary }, { ...options, rng: seededRng(1) });
    assert.deepEqual(result.reward, { kind: 'online', outcome }, outcome);
    assert.deepEqual(result.state.owned, state.owned, `${outcome}: cambió la colección`);
    assert.deepEqual(result.state.pity, state.pity, `${outcome}: cambió la garantía`);
    assert.ok(result.state.claimed.includes(`room-${outcome}`));
    assert.equal(result.state.stats?.onlineGames, 1, `${outcome}: no cuenta en estadísticas`);
    assert.equal(result.state.stats?.wins, outcome === 'win' ? 1 : 0);
  }
});

test('PREMIOS: contra la IA una victoria da exactamente una carta y las demás nada', () => {
  const state = initialCollection();
  const win = claimReward(state, catalog, { key: 'ai-1', mode: 'ai', outcome: 'win', match: summary }, { ...options, rng: seededRng(5) });
  assert.equal(win.reward?.kind, 'card');
  assert.equal(totalCopies(win.state.owned), totalCopies(state.owned) + 1);
  assert.equal(win.state.stats?.aiGames, 1);
  for (const outcome of ['loss', 'draw'] as const) {
    const other = claimReward(state, catalog, { key: `ai-${outcome}`, mode: 'ai', outcome }, { ...options, rng: seededRng(5) });
    assert.deepEqual(other.reward, { kind: 'none', outcome });
    assert.deepEqual(other.state.owned, state.owned);
    assert.ok(other.state.pity.uncommon > 0, `${outcome} acerca la garantía`);
  }
});

test('PREMIOS: la misma partida no se premia dos veces y las claves guardadas son pocas', () => {
  let state: CollectionState = initialCollection();
  const first = claimReward(state, catalog, { key: 'same', mode: 'ai', outcome: 'win', match: summary }, { ...options, rng: seededRng(2) });
  state = first.state;
  const again = claimReward(state, catalog, { key: 'same', mode: 'ai', outcome: 'win', match: summary }, { ...options, rng: seededRng(3) });
  assert.equal(again.reward, null);
  assert.equal(again.state, state);
  for (let index = 0; index < 100; index++) state = claimReward(state, catalog, { key: `k${index}`, mode: 'online', outcome: 'draw' }, options).state;
  assert.ok(state.claimed.length <= DROP_CONFIG.rememberedClaims, `claimed ${state.claimed.length}`);
});

test('TIENDA: vender siempre da menos que comprar y los precios son razonables', () => {
  for (const card of catalog) {
    const price = buyPrice(card);
    assert.ok(Number.isInteger(price) && price >= 2 && price <= 400, `precio de ${card.name}: ${price}`);
    assert.ok(sellValue(card) < price, `${card.name}: se vende por ${sellValue(card)} y cuesta ${price}`);
    assert.ok(sellValue(card) >= 1);
  }
});

test('TIENDA: ningún cambio permitido puede hacerte ganar valor (500 cambios al azar)', () => {
  const rng = seededRng(77);
  let done = 0;
  for (let index = 0; index < 500; index++) {
    const owned = randomOwned(rng, 30 + Math.floor(rng() * 150));
    const state: CollectionState = { ...initialCollection(), owned };
    const target = catalog[Math.floor(rng() * catalog.length)];
    const pay = suggestPayment(owned, catalog, target.id);
    if (pay === null) continue;
    const result = tradeCards(state, catalog, { buy: { [target.id]: 1 }, pay });
    if (!result.ok) {
      assert.ok(['ENOUGH_COPIES', 'BREAKS_DECK', 'NOT_ENOUGH_VALUE', 'PAY_WITH_TARGET', 'OVERPAY'].includes(result.error), `error inesperado ${result.error}`);
      continue;
    }
    done++;
    assert.ok(canFieldDeck(result.state.owned, catalog), 'el cambio deja sin mazo');
    assert.equal(totalCopies(result.state.owned), totalCopies(owned) + 1 - totalCopies(pay), 'se pierden o aparecen cartas');
    assert.ok(valueOf(result.state.owned) < valueOf(owned), 'el cambio sube el valor de la colección');
    assert.equal(result.state.spent, result.price);
    assert.ok(result.state.spent! <= MAX_SPENT);
    assert.deepEqual(owned, state.owned, 'se modificó la colección original');
  }
  assert.ok(done > 100, `solo ${done} cambios válidos de 500`);
});

test('TIENDA: se rechazan pagos que no valen, que sobran o con cartas que no tienes', () => {
  const owned = { ...STARTER_COLLECTION };
  const target = catalog.find((card) => card.id === '150')!;
  assert.equal(validateTrade(owned, catalog, { buy: {}, pay: {} }).ok, false);
  const nothing = validateTrade(owned, catalog, { buy: { '150': 1 }, pay: {} });
  assert.ok(!nothing.ok && nothing.error === 'NOT_ENOUGH_VALUE', `${JSON.stringify(nothing)}`);
  const ghost = validateTrade(owned, catalog, { buy: { '150': 1 }, pay: { '386': 5 } });
  assert.ok(!ghost.ok && ghost.error === 'NOT_ENOUGH_COPIES');
  const self = validateTrade({ ...owned, '150': 1 }, catalog, { buy: { '150': 1 }, pay: { '150': 1 } });
  assert.ok(!self.ok && self.error === 'PAY_WITH_TARGET');
  const unknown = validateTrade(owned, catalog, { buy: { '9999': 1 }, pay: { '1': 1 } });
  assert.ok(!unknown.ok && unknown.error === 'UNKNOWN_CARD');
  const bad = validateTrade(owned, catalog, { buy: { '150': -1 }, pay: { '1': 1 } });
  assert.ok(!bad.ok && bad.error === 'BAD_PAYMENT');
  assert.ok(buyPrice(target) > 100, 'Mewtwo debería ser carísimo');
});
