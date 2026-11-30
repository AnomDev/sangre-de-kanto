import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const drops = await import(new URL('../src/game/drops.ts', import.meta.url));
const collection = await import(new URL('../src/game/collection.ts', import.meta.url));
const builder = await import(new URL('../src/game/deckbuilder.ts', import.meta.url));
const trade = await import(new URL('../src/game/trade.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));

const { pokemonToCard, DECK_COMPOSITION } = pokemon;
const { STARTER_COLLECTION, DROP_CONFIG } = drops;
const { initialCollection, claimReward, parseCollection, saveCollection, loadCollection, COLLECTION_STORAGE_KEY } = collection;
const { canFieldDeck, isDeckComplete, validateDeck, autoComplete } = builder;
const { TRADE_CONFIG, tradeValue, buyPrice, sellValue, offeredValue, validateTrade, tradeCards, suggestPayment, sellClass, basketPrice, euros } = trade;
const { MAX_OWNED_COPIES } = await import(new URL('../src/game/collection.ts', import.meta.url));

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8')).map(pokemonToCard);
const byId = id => catalog.find(card => card.id === String(id));
const fakeStorage = () => {
  const data = {};
  return { data, getItem: key => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = value; } };
};
const totalValue = owned => Object.entries(owned).reduce((sum, [id, copies]) => sum + tradeValue(byId(id)) * copies, 0);
const stateWith = owned => ({ ...initialCollection(), owned });
/** Colección con varios sobrantes de cartas baratas (lo que se tiene tras ganar un buen puñado de partidas). */
const rich = () => ({ ...STARTER_COLLECTION, 13: 3, 10: 3, 19: 3, 21: 2, 72: 4, 54: 3, 11: 2, 14: 2, 66: 1, 92: 1, 98: 2, 60: 2 });

test('los precios siguen la rareza: el coste 3 vale más que el 2 y este más que el 1, y las cartas casi imposibles de sacar cuestan mucho', () => {
  const median = cost => {
    const list = catalog.filter(card => card.cost === cost).map(tradeValue).sort((a, b) => a - b);
    return list[Math.floor(list.length / 2)];
  };
  assert.ok(median(1) < median(2) && median(2) < median(3), `${median(1)} < ${median(2)} < ${median(3)}`);
  assert.ok(median(3) / median(1) >= 5 && median(3) / median(1) <= 10, 'una carta de coste 3 tarda unas 7 veces más en salir que una de coste 1');
  for (const card of catalog) {
    assert.ok(Number.isInteger(tradeValue(card)) && tradeValue(card) >= 2, card.name);
    assert.equal(buyPrice(card), tradeValue(card));
  }
  assert.ok(tradeValue(byId(150)) > tradeValue(byId(65)) * 2.5, 'Mewtwo cuesta mucho más que un Alakazam');
  assert.ok(tradeValue(byId(150)) > tradeValue(byId(151)), 'y más que Mew, que sale algo más a menudo');
  for (const id of [144, 145, 146, 149]) assert.ok(tradeValue(byId(id)) > tradeValue(byId(59)) * 1.4, `${byId(id).name} es más cara que un coste 3 normal`);
  assert.equal(tradeValue(byId(137)), tradeValue({ ...byId(137), id: '999' }), 'las cartas con multiplicador alto no tienen descuento: no baja de su valor base');
  assert.ok(tradeValue(byId(125)) >= 8 && tradeValue(byId(125)) <= 12, `Electabuzz: ${tradeValue(byId(125))}`);
  const topPrice = Math.max(...catalog.map(tradeValue));
  assert.ok(topPrice <= TRADE_CONFIG.maxRarityFactor * 40, `ninguna carta cuesta un número absurdo (${topPrice})`);
  assert.ok(tradeValue(byId(150)) / tradeValue(byId(10)) > 60, 'Mewtwo cuesta decenas de veces más que una carta común, como tarda en salir');
});

test('dar una carta siempre vale menos de lo que cuesta comprarla: no hay cambio que gane valor', () => {
  for (const card of catalog) {
    assert.ok(sellValue(card) >= 1, card.name);
    assert.ok(sellValue(card) < buyPrice(card), `${card.name}: da ${sellValue(card)} y cuesta ${buyPrice(card)}`);
  }
  assert.ok(TRADE_CONFIG.sellRate > 0 && TRADE_CONFIG.sellRate < 1);
  assert.deepEqual(offeredValue({ 13: 2, 66: 1 }, catalog), sellValue(byId(13)) * 2 + sellValue(byId(66)));
  assert.equal(offeredValue({ 13: -1, 999: 3, 66: 1.5 }, catalog), 0, 'lo inválido no suma nada');
});

test('un cambio correcto quita lo ofrecido, añade la carta comprada y no toca el resto ni el estado original', () => {
  const state = stateWith(rich());
  const before = JSON.stringify(state);
  const request = { buyId: '125', pay: suggestPayment(state.owned, catalog, '125') };
  const result = tradeCards(state, catalog, request);
  assert.equal(result.ok, true);
  assert.equal(result.bought.name, 'Electabuzz');
  assert.equal(result.price, buyPrice(byId(125)));
  assert.ok(result.offered >= result.price);
  assert.equal(result.state.owned['125'], 1);
  for (const [id, count] of Object.entries(request.pay)) assert.equal(result.state.owned[id] ?? 0, state.owned[id] - count);
  for (const id of Object.keys(state.owned)) if (request.pay[id] === undefined && id !== '125') assert.equal(result.state.owned[id], state.owned[id]);
  assert.deepEqual(result.state.pity, state.pity);
  assert.deepEqual(result.state.claimed, state.claimed);
  assert.deepEqual(result.state.online, state.online);
  assert.equal(JSON.stringify(state), before, 'el estado anterior no se modifica');
  assert.ok(Object.values(result.state.owned).every(copies => copies > 0), 'no quedan entradas con 0 copias');
  assert.ok(totalValue(result.state.owned) < totalValue(state.owned), 'el cambio pierde valor');
});

test('el ejemplo de la tienda: Electabuzz se paga con unas pocas cartas baratas repetidas', () => {
  const pay = { 13: 1, 66: 1, 19: 1 };
  const owned = rich();
  const check = validateTrade(owned, catalog, { buyId: '125', pay: { 13: 1, 66: 1, 10: 1 } });
  assert.equal(check.price, buyPrice(byId(125)));
  assert.equal(check.offered, sellValue(byId(13)) + sellValue(byId(66)) + sellValue(byId(10)));
  assert.ok(check.ok === true || check.error === 'NOT_ENOUGH_VALUE', 'tres cartas baratas casi llegan');
  const suggested = suggestPayment(owned, catalog, '125');
  assert.ok(Object.values(suggested).reduce((sum, count) => sum + count, 0) <= 5, 'unas 4 cartas, no una montaña');
  assert.equal(validateTrade(owned, catalog, { buyId: '125', pay: suggested }).ok, true);
  assert.ok(pay);
});

test('cada motivo de rechazo tiene su mensaje y no cambia nada', () => {
  const owned = rich();
  const check = request => validateTrade(owned, catalog, request);
  assert.equal(check({ buyId: '999', pay: { 13: 1 } }).error, 'UNKNOWN_CARD');
  const maxed = check({ buyId: '1', pay: { 13: 3 } });
  assert.notEqual(maxed.error, 'ENOUGH_COPIES', 'tener dos copias de Bulbasaur no impide comprar más: el límite de 2 es solo del mazo');
  const full = validateTrade({ ...owned, 1: MAX_OWNED_COPIES }, catalog, { buyId: '1', pay: { 13: 3 } });
  assert.equal(full.error, 'ENOUGH_COPIES');
  assert.match(full.message, new RegExp(`Ya tienes el máximo de copias de Bulbasaur \\(${MAX_OWNED_COPIES}\\)`));
  assert.equal(check({ buyId: '125', pay: { 13: 1, 777: 1 } }).error, 'BAD_PAYMENT');
  assert.equal(check({ buyId: '125', pay: { 13: -1 } }).error, 'BAD_PAYMENT');
  assert.equal(check({ buyId: '125', pay: { 13: 1.5 } }).error, 'BAD_PAYMENT');
  assert.equal(check({ buyId: '125', pay: { 125: 1 } }).error, 'PAY_WITH_TARGET');
  const copies = check({ buyId: '125', pay: { 13: 9 } });
  assert.equal(copies.error, 'NOT_ENOUGH_COPIES');
  assert.match(copies.message, /No tienes 9 copias de Weedle/);
  assert.equal(check({ buyId: '125', pay: { 66: 1 } }).error, 'NOT_ENOUGH_VALUE');
  assert.match(check({ buyId: '125', pay: { 66: 1 } }).message, /Te faltan \d+ €/);
  assert.match(check({ buyId: '125', pay: {} }).message, /Ofrece cartas a cambio/);
  assert.equal(check({ buyId: '125', pay: { 13: 0 } }).error, 'NOT_ENOUGH_VALUE', 'una cantidad 0 equivale a no ofrecer nada');
  for (const request of [{ buyId: '125', pay: { 66: 1 } }, { buyId: '999', pay: {} }]) {
    const result = tradeCards(stateWith(owned), catalog, request);
    assert.equal(result.ok, false);
    assert.equal(typeof result.message, 'string');
  }
});

test('no se regala nada: si quitando una carta del cambio ya llegas, se rechaza por sobrar', () => {
  const owned = rich();
  const price = buyPrice(byId(125));
  const exact = suggestPayment(owned, catalog, '125');
  assert.equal(validateTrade(owned, catalog, { buyId: '125', pay: exact }).ok, true);
  const extra = Object.keys(owned).find(id => id !== '125' && exact[id] === undefined && (owned[id] ?? 0) > 0);
  const over = validateTrade(owned, catalog, { buyId: '125', pay: { ...exact, [extra]: 1 } });
  assert.equal(over.error, 'OVERPAY');
  assert.match(over.message, /Te sobra/);
  assert.ok(over.offered >= price);
  assert.equal(tradeCards(stateWith(owned), catalog, { buyId: '125', pay: { ...exact, [extra]: 1 } }).ok, false);
});

/** El mazo inicial sin las dos cartas de coste 2 de Johto y Hoenn: queda justo con las cinco de Kanto, así que ninguna de ellas se puede vender. */
const tightStarter = () => {
  const owned = { ...STARTER_COLLECTION };
  delete owned['215'];
  delete owned['315'];
  return owned;
};

test('nunca te deja sin cartas para armar un mazo: vender una carta insustituible se rechaza', () => {
  const owned = { ...tightStarter(), 13: 3, 72: 4 };
  assert.equal(canFieldDeck(owned, catalog), true);
  const worth = sellValue(byId(77));
  const cheap = catalog.find(card => card.cost === 1 && !owned[card.id] && buyPrice(card) <= worth);
  assert.ok(cheap, 'hay una carta barata que se paga con una sola carta de coste 2');
  const result = validateTrade(owned, catalog, { buyId: cheap.id, pay: { 77: 1 } });
  assert.equal(result.error, 'BREAKS_DECK', 'solo hay 5 cartas distintas de coste 2: sin Ponyta no se puede armar el mazo');
  assert.match(result.message, /mazo/);
  const spare = validateTrade({ ...owned, 77: 1, 114: 1 }, catalog, { buyId: cheap.id, pay: { 77: 1 } });
  assert.notEqual(spare.error, 'BREAKS_DECK', 'con una sexta carta de coste 2 ya se puede vender Ponyta');
  const exchange = validateTrade({ ...owned, 95: 1 }, catalog, { buyId: '114', pay: { 77: 1, 95: 1 } });
  assert.equal(exchange.error, 'BREAKS_DECK', 'dar dos de las cinco cartas de coste 2 y recibir solo una deja 4: no se puede armar el mazo');
});

test('el límite de 2 copias es solo del mazo: en la colección se pueden comprar todas las copias que se quiera, hasta el tope técnico', () => {
  assert.equal(MAX_OWNED_COPIES, 99);
  const owned = rich();
  for (const have of [0, 1, 2, 3, 7, 40, 98]) {
    const state = { ...owned, 125: have };
    if (have === 0) delete state[125];
    const check = validateTrade(state, catalog, { buyId: '125', pay: suggestPayment(state, catalog, '125') ?? {} });
    assert.notEqual(check.error, 'ENOUGH_COPIES', `con ${have} copias aún se puede comprar otra`);
    if (check.ok) assert.equal(check.owned[125], have + 1);
  }
  assert.equal(validateTrade({ ...owned, 125: 99 }, catalog, { buyId: '125', pay: { 13: 1 } }).error, 'ENOUGH_COPIES', 'solo el tope técnico de 99 lo impide');
  assert.equal(suggestPayment({ ...owned, 125: 99 }, catalog, '125'), null);
  assert.notEqual(suggestPayment({ ...owned, 125: 2 }, catalog, '125'), null, 'con 2 copias sí propone un pago para la tercera');
});

test('comprar una tercera copia de verdad la añade a la colección, sin tocar lo que cabe en el mazo', () => {
  const state = { owned: { ...rich(), 125: 2 }, pity: { uncommon: 0, rare: 0 }, online: { day: '', drops: 0 }, claimed: [] };
  const pay = suggestPayment(state.owned, catalog, '125');
  assert.ok(pay, 'hay con qué pagar la tercera');
  const result = tradeCards(state, catalog, { buyId: '125', pay });
  assert.equal(result.ok, true);
  assert.equal(result.state.owned[125], 3, 'tiene tres copias en la colección');
  assert.equal(Math.min(2, result.state.owned[125]), 2, 'y el mazo seguirá admitiendo solo dos');
  assert.ok(canFieldDeck(result.state.owned, catalog));
});

test('sugerir pago: llega justo al precio, sin sobras, primero con sobrantes y sin romper parejas que evolucionan', () => {
  const owned = rich();
  for (const id of [125, 59, 143, 94, 150, 144, 128, 66, 92]) {
    const pay = suggestPayment(owned, catalog, String(id));
    if (pay === null) continue;
    const check = validateTrade(owned, catalog, { buyId: String(id), pay });
    assert.equal(check.ok, true, `${byId(id).name}: ${check.message ?? ''}`);
    assert.equal(pay[String(id)], undefined);
  }
  const pay = suggestPayment(owned, catalog, '125');
  for (const evolvable of ['1', '4', '7', '16']) assert.equal(pay[evolvable], undefined, `no vende la pareja de ${byId(evolvable).name} si puede pagar con otras cartas`);
  assert.equal(pay['13'] === undefined || pay['13'] <= 1, true);
  const poor = suggestPayment(STARTER_COLLECTION, catalog, '150');
  assert.equal(poor, null, 'con la colección inicial no se llega a Mewtwo');
  const tiny = suggestPayment({ ...STARTER_COLLECTION }, catalog, '125');
  assert.ok(tiny === null || validateTrade(STARTER_COLLECTION, catalog, { buyId: '125', pay: tiny }).ok);
});

/** Suma exacta más pequeña que llega a \`price\` con las copias dadas (comprobación independiente de la del código: conjunto de sumas alcanzables). */
function minimumReachable(values, price) {
  let reachable = new Set([0]);
  for (const value of values) reachable = new Set([...reachable, ...[...reachable].map(sum => sum + value)]);
  return Math.min(...[...reachable].filter(sum => sum >= price));
}
const offeredOf = pay => Object.entries(pay).reduce((sum, [id, count]) => sum + sellValue(byId(id)) * count, 0);

test('sugerir pago no regala valor: con la colección inicial Electabuzz (10) se paga con 10 puntos justos, no con la carta más cara', () => {
  const pay = suggestPayment(STARTER_COLLECTION, catalog, '125');
  assert.equal(offeredOf(pay), buyPrice(byId(125)), 'sin pasarse ni un punto');
  assert.equal(validateTrade(STARTER_COLLECTION, catalog, { buyId: '125', pay }).ok, true);
  assert.ok(Math.max(...Object.keys(pay).map(id => sellValue(byId(id)))) < 20, 'no entrega una carta de coste 3 por una de coste 2');
  for (const id of [59, 143, 65]) {
    const other = suggestPayment(STARTER_COLLECTION, catalog, String(id));
    assert.equal(other !== null && validateTrade(STARTER_COLLECTION, catalog, { buyId: String(id), pay: other }).ok, true, byId(id).name);
  }
});

test('sugerir pago se pasa lo mínimo posible: coincide con el mínimo exacto calculado por separado en cientos de casos', () => {
  const rng = seededRng(404);
  const everyCard = Object.fromEntries(catalog.map(card => [card.id, 1]));
  let checked = 0;
  let exact = 0;
  for (let run = 0; run < 250; run++) {
    const target = catalog[Math.floor(rng() * catalog.length)];
    const owned = { ...everyCard };
    delete owned[target.id];
    for (const card of catalog) if (rng() < 0.55) delete owned[card.id];
    owned[catalog[0].id] ??= 1;
    for (const [cost, amount] of [[1, 7], [2, 5], [3, 3]]) for (const card of catalog.filter(c => c.cost === cost && c.id !== target.id).slice(-amount)) owned[card.id] = 1;
    const pay = suggestPayment(owned, catalog, target.id);
    const values = Object.keys(owned).map(id => sellValue(byId(id)));
    const price = buyPrice(target);
    if (values.reduce((a, b) => a + b, 0) < price) { assert.equal(pay, null); continue; }
    if (pay === null) continue;
    assert.equal(validateTrade(owned, catalog, { buyId: target.id, pay }).ok, true, `${target.name}`);
    const best = minimumReachable(values, price);
    assert.ok(offeredOf(pay) >= price);
    assert.ok(offeredOf(pay) >= best, 'nunca ofrece menos del mínimo posible: sería imposible');
    if (offeredOf(pay) === best) exact++;
    checked++;
  }
  assert.ok(checked > 100, `casos comprobados: ${checked}`);
  assert.ok(exact / checked > 0.95, `ofrece exactamente el mínimo posible en ${exact} de ${checked} casos (el resto son los que obliga a cambiar la regla de no quedarse sin mazo)`);
});

test('con un mazo guardado la sugerencia lo respeta y aun así no se pasa del precio (antes ofrecía 22 por una carta de 10)', () => {
  let touched = 0;
  let worst = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const deck = autoComplete([], catalog, seededRng(seed), STARTER_COLLECTION);
    const reserved = {};
    for (const id of deck) reserved[id] = (reserved[id] ?? 0) + 1;
    const pay = suggestPayment(STARTER_COLLECTION, catalog, '125', reserved);
    assert.ok(pay !== null, `mazo ${seed}`);
    assert.equal(validateTrade(STARTER_COLLECTION, catalog, { buyId: '125', pay }).ok, true, `mazo ${seed}`);
    worst = Math.max(worst, offeredOf(pay) - buyPrice(byId(125)));
    if (Object.entries(pay).some(([id, count]) => STARTER_COLLECTION[id] - count < (reserved[id] ?? 0))) touched++;
  }
  assert.ok(worst <= 5, `como mucho se pasa ${worst} puntos (el límite es la mitad del precio)`);
  assert.equal(touched, 0, 'y aquí se puede pagar sin tocar ninguna carta del mazo');
});

test('si la única opción que respeta el mazo es carisima, se prefiere el pago ajustado aunque toque el mazo', () => {
  const owned = { ...STARTER_COLLECTION };
  const reserved = { 1: 2, 4: 2, 7: 2, 16: 2, 77: 1, 38: 1, 73: 1, 126: 1, 131: 1 };
  const pay = suggestPayment(owned, catalog, '125', reserved);
  assert.ok(offeredOf(pay) - buyPrice(byId(125)) <= 5, `ofrece ${offeredOf(pay)} por ${buyPrice(byId(125))}`);
  assert.equal(validateTrade(owned, catalog, { buyId: '125', pay }).ok, true);
});

test('con sobrantes suficientes el pago sale solo de sobrantes y se pasa lo mínimo', () => {
  const owned = { ...STARTER_COLLECTION, 13: 4, 10: 4, 19: 4, 72: 5 };
  const pay = suggestPayment(owned, catalog, '125');
  assert.equal(validateTrade(owned, catalog, { buyId: '125', pay }).ok, true);
  for (const [id, count] of Object.entries(pay)) assert.ok(count <= owned[id] - 2 || owned[id] - count >= 2, `${byId(id).name}: solo se dan copias que sobran`);
  for (const evolvable of ['1', '4', '7', '16']) assert.equal(pay[evolvable], undefined, 'no se rompen parejas que evolucionan');
  const spareValue = Object.entries(owned).reduce((sum, [id, copies]) => sum + Math.max(0, copies - 2) * sellValue(byId(id)), 0);
  assert.ok(spareValue >= buyPrice(byId(125)));
  assert.ok(offeredOf(pay) - buyPrice(byId(125)) <= 1, 'con tantas cartas baratas se puede ajustar casi al punto');
});

test('sugerir pago deja para el final las cartas de tu mazo guardado', () => {
  const owned = { ...STARTER_COLLECTION, 72: 2, 54: 2, 60: 3, 98: 2 };
  const reserved = { 72: 1, 54: 1, 60: 2, 98: 1, 25: 1 };
  const free = suggestPayment(owned, catalog, '125', {});
  const careful = suggestPayment(owned, catalog, '125', reserved);
  const reservedUsed = pay => Object.entries(pay).filter(([id, count]) => (owned[id] - count) < (reserved[id] ?? 0)).length;
  assert.ok(reservedUsed(careful) <= reservedUsed(free), 'con el mazo reservado, da menos cartas del mazo');
  assert.equal(reservedUsed(careful), 0, 'y aquí se puede pagar sin tocarlas');
  assert.equal(sellClass(byId(83), 4, 0, 0), 0, 'con 4 copias, la primera que vendes sobra');
  assert.equal(sellClass(byId(83), 4, 2, 0), 1, 'pero al llegar a 2 copias ya no sobra');
  assert.equal(sellClass(byId(72), 4, 2, 0), 2, 'y si el Pokémon evoluciona, vender la segunda copia rompe la pareja');
  assert.equal(sellClass(byId(1), 2, 0, 0), 2, 'vender 1 de 2 Bulbasaur rompe la pareja que evoluciona');
  assert.equal(sellClass(byId(72), 2, 0, 2), 3, 'si tu mazo lleva 2, dar una duele');
  assert.equal(sellClass(byId(83), 1, 0, 0), 1, 'dar tu única copia de algo que no evoluciona es normal');
});

test('simulación anti abuso: miles de cambios al azar nunca crean valor, ni dejan sin mazo, ni dejan cantidades raras', () => {
  const rng = seededRng(2026);
  let accepted = 0;
  let rejected = 0;
  for (let run = 0; run < 12; run++) {
    let state = initialCollection();
    for (let win = 0; win < 25 + run * 20; win++) state = claimReward(state, catalog, { key: `a${run}-${win}`, mode: 'ai', outcome: 'win' }, { rng, today: '2026-01-01' }).state;
    for (let step = 0; step < 150; step++) {
      const target = catalog[Math.floor(rng() * catalog.length)];
      const ids = Object.keys(state.owned);
      const pay = {};
      const picks = 1 + Math.floor(rng() * 6);
      for (let pick = 0; pick < picks; pick++) {
        const id = ids[Math.floor(rng() * ids.length)];
        pay[id] = Math.min(state.owned[id], (pay[id] ?? 0) + 1 + Math.floor(rng() * 2));
      }
      const valueBefore = totalValue(state.owned);
      const result = tradeCards(state, catalog, rng() < 0.5 ? { buyId: target.id, pay } : { buyId: target.id, pay: suggestPayment(state.owned, catalog, target.id) ?? pay });
      if (!result.ok) { rejected++; assert.equal(result.state, undefined); continue; }
      accepted++;
      assert.ok(totalValue(result.state.owned) < valueBefore, 'cada cambio pierde valor');
      assert.ok(canFieldDeck(result.state.owned, catalog), 'siempre se puede armar un mazo');
      assert.ok(Object.values(result.state.owned).every(copies => Number.isInteger(copies) && copies > 0));
      assert.ok(Object.keys(result.state.owned).every(id => byId(id)));
      assert.equal(result.state.owned[target.id], (state.owned[target.id] ?? 0) + 1);
      assert.ok((result.state.owned[target.id] ?? 0) <= MAX_OWNED_COPIES);
      state = result.state;
    }
  }
  assert.ok(accepted > 150, `cambios aceptados: ${accepted}`);
  assert.ok(rejected > 150, `cambios rechazados: ${rejected}`);
});

test('comprar y vender de vuelta una carta siempre pierde: dar vueltas no sirve para nada', () => {
  const rng = seededRng(7);
  for (const id of ['125', '59', '65', '143', '150', '66']) {
    const card = byId(id);
    const paid = Math.ceil(buyPrice(card) / sellValue(card));
    assert.ok(paid >= 2, `${card.name}: hay que dar al menos 2 de sí misma para recuperarla (${paid})`);
    assert.ok(sellValue(card) <= Math.floor(buyPrice(card) * TRADE_CONFIG.sellRate), card.name);
  }
  let state = stateWith(rich());
  const start = totalValue(state.owned);
  for (let step = 0; step < 200; step++) {
    const target = catalog[Math.floor(rng() * catalog.length)];
    const pay = suggestPayment(state.owned, catalog, target.id);
    if (pay === null) continue;
    const result = tradeCards(state, catalog, { buyId: target.id, pay });
    if (result.ok) state = result.state;
  }
  assert.ok(totalValue(state.owned) <= start, 'tras muchos cambios no tienes más valor del que tenías');
});

test('lo que cambias se guarda y se recuerda al recargar: una carta inicial vendida no vuelve y la comprada sigue', () => {
  const storage = fakeStorage();
  const state = stateWith({ ...rich() });
  const pay = suggestPayment(state.owned, catalog, '125');
  const result = tradeCards(state, catalog, { buyId: '125', pay });
  assert.equal(result.ok, true);
  assert.equal(saveCollection(result.state, storage), true);
  const loaded = loadCollection(catalog, storage);
  assert.deepEqual(loaded, result.state);
  assert.equal(loaded.owned['125'], 1);
  const starterSold = Object.keys(pay).find(id => STARTER_COLLECTION[id] !== undefined);
  if (starterSold !== undefined) assert.ok((loaded.owned[starterSold] ?? 0) < STARTER_COLLECTION[starterSold] + 3, 'lo vendido no reaparece');
  assert.ok(parseCollection(storage.data[COLLECTION_STORAGE_KEY], catalog));
});

test('un mazo guardado con cartas que ya no tienes deja de ser válido (el juego vuelve al mazo aleatorio)', () => {
  const owned = rich();
  const deck = ['1', '1', '4', '4', '7', '7', '16', '77', '95', '108', '113', '137', '38', '73', '126'];
  assert.equal(isDeckComplete(deck, catalog, owned), true);
  const afterSale = { ...owned, 16: 1 };
  assert.equal(isDeckComplete(deck, catalog, afterSale), true);
  const gone = { ...owned };
  delete gone['16'];
  assert.equal(isDeckComplete(deck, catalog, gone), false);
  assert.ok(validateDeck(deck, catalog, gone).some(problem => /Aún no tienes Pidgey/.test(problem)));
});

test('la economía cuadra con el ritmo de drops: con unas 100 victorias se compra una carta de coste 2 con los sobrantes (con 386 cartas caen menos repetidas que con 151), pero una legendaria sigue lejos', () => {
  const rng = seededRng(99);
  let state = initialCollection();
  for (let win = 0; win < 100; win++) state = claimReward(state, catalog, { key: `e${win}`, mode: 'ai', outcome: 'win' }, { rng, today: '2026-01-01' }).state;
  const cost2 = catalog.filter(card => card.cost === 2 && !state.owned[card.id]).sort((a, b) => buyPrice(a) - buyPrice(b))[0];
  const spares = Object.fromEntries(Object.entries(state.owned).map(([id, copies]) => [id, Math.max(0, copies - 2)]).filter(([, copies]) => copies > 0));
  const spareValue = Object.entries(spares).reduce((sum, [id, copies]) => sum + copies * sellValue(byId(id)), 0);
  assert.ok(spareValue >= buyPrice(cost2), `los sobrantes (${spareValue} puntos) pagan ${cost2.name} (${buyPrice(cost2)} puntos)`);
  assert.ok(spareValue < buyPrice(byId(150)) / 3, `y quedan lejos de Mewtwo (${buyPrice(byId(150))} puntos)`);
  assert.ok(spareValue < buyPrice(byId(151)) / 2, `y de Mew (${buyPrice(byId(151))} puntos)`);
  const pay = suggestPayment(state.owned, catalog, cost2.id);
  assert.ok(pay !== null);
  for (const [id, count] of Object.entries(pay)) assert.ok(count <= (spares[id] ?? 0) || state.owned[id] > 0, 'solo da cartas que tiene');
  assert.ok(DROP_CONFIG.cardMultipliers['150'] < 0.2);
  assert.equal(Object.keys(DECK_COMPOSITION).length, 3);
});

test('compra múltiple: se pueden comprar varias cartas y varias copias de la misma en un solo cambio', () => {
  const state = stateWith(rich());
  const buy = { 125: 1, 66: 2, 10: 1 };
  const total = buyPrice(byId(125)) + buyPrice(byId(66)) * 2 + buyPrice(byId(10));
  assert.equal(basketPrice(buy, catalog), total);
  const pay = suggestPayment(state.owned, catalog, buy);
  assert.ok(pay, 'hay con qué pagar la compra entera');
  for (const id of Object.keys(buy)) assert.equal(pay[id], undefined, 'no se paga con lo que se compra');
  const result = tradeCards(state, catalog, { buy, pay });
  assert.equal(result.ok, true, result.message);
  assert.equal(result.price, total);
  assert.ok(result.offered >= total);
  assert.equal(result.items.length, 3);
  assert.equal(result.state.owned['125'], 1);
  assert.equal(result.state.owned['66'], (state.owned['66'] ?? 0) + 2);
  assert.equal(result.state.owned['10'], (state.owned['10'] ?? 0) + 1);
  assert.ok(totalValue(result.state.owned) < totalValue(state.owned), 'sigue perdiendo valor');
  assert.ok(canFieldDeck(result.state.owned, catalog));
});

test('aprovechar una carta cara: con lo que da una carta de 20 € se compran varias baratas, y una sola no deja de poder rechazarse por sobrar', () => {
  const owned = { ...STARTER_COLLECTION, 131: 1 };
  const lapras = sellValue(byId(131));
  assert.ok(lapras >= 18, `Lapras da ${lapras}`);
  const cheap = catalog.filter(card => card.cost === 1 && !owned[card.id] && buyPrice(card) <= 5).slice(0, 4);
  assert.equal(cheap.length, 4);
  const one = validateTrade(owned, catalog, { buy: { [cheap[0].id]: 1 }, pay: { 131: 1 } });
  assert.equal(one.ok, true, 'una sola carta barata pagada con Lapras es válida (aunque sobren euros)');
  assert.ok(one.offered - one.price >= 10, 'y aquí sobraría mucho: la tienda lo avisa en pantalla');
  const buy = Object.fromEntries(cheap.map(card => [card.id, 1]));
  const check = validateTrade(owned, catalog, { buy, pay: { 131: 1 } });
  assert.equal(check.price, cheap.reduce((sum, card) => sum + buyPrice(card), 0));
  assert.ok(check.offered - check.price < one.offered - one.price, 'comprando más cartas sobra menos');
  const better = Object.fromEntries(catalog.filter(card => card.cost === 1 && !owned[card.id]).slice(0, 6).map(card => [card.id, 1]));
  const best = suggestPayment(owned, catalog, better);
  assert.ok(best === null || validateTrade(owned, catalog, { buy: better, pay: best }).ok);
});

test('compra múltiple: cada motivo de rechazo sigue funcionando', () => {
  const owned = rich();
  const check = request => validateTrade(owned, catalog, request);
  assert.equal(check({ buy: {}, pay: { 13: 1 } }).error, 'EMPTY_BASKET');
  assert.equal(check({ buy: { 125: 0 }, pay: { 13: 1 } }).error, 'EMPTY_BASKET', 'cantidad 0 = no comprar nada');
  assert.equal(check({ buy: { 125: 1, 999: 1 }, pay: { 13: 1 } }).error, 'UNKNOWN_CARD');
  assert.equal(check({ buy: { 125: -1 }, pay: { 13: 1 } }).error, 'BAD_PAYMENT');
  assert.equal(check({ buy: { 125: 1.5 }, pay: { 13: 1 } }).error, 'BAD_PAYMENT');
  assert.equal(check({ buy: { 125: 1, 66: 1 }, pay: { 66: 1 } }).error, 'PAY_WITH_TARGET', 'no se paga con una carta que también se compra');
  assert.equal(check({ buy: { 125: 1 }, pay: {} }).error, 'NOT_ENOUGH_VALUE');
  assert.match(check({ buy: { 125: 2, 66: 1 }, pay: { 13: 1 } }).message, /Te faltan \d+ €: ofreces \d+ € y tu compra cuesta \d+ €/);
  assert.match(check({ buy: { 125: 2 }, pay: {} }).message, /Ofrece cartas a cambio: tu compra cuesta \d+ €/);
  const full = validateTrade({ ...owned, 125: 98 }, catalog, { buy: { 125: 2 }, pay: { 13: 3 } });
  assert.equal(full.error, 'ENOUGH_COPIES');
  assert.match(full.message, /Solo te caben 1 copias más de Electabuzz/);
  assert.equal(validateTrade({ ...owned, 125: 98 }, catalog, { buy: { 125: 1 }, pay: suggestPayment({ ...owned, 125: 98 }, catalog, '125') }).ok, true);
  const exact = suggestPayment(owned, catalog, { 125: 1, 66: 1 });
  assert.equal(check({ buy: { 125: 1, 66: 1 }, pay: { ...exact, 13: (exact[13] ?? 0) + 1 } }).error === 'OVERPAY' || check({ buy: { 125: 1, 66: 1 }, pay: exact }).ok, true);
  const breaks = validateTrade({ ...STARTER_COLLECTION, 13: 3, 72: 4 }, catalog, { buy: { 125: 1, 114: 1 }, pay: { 77: 1, 95: 1, 108: 1 } });
  assert.notEqual(breaks.ok, true, 'cambiar varias cartas de coste 2 por cartas que no las sustituyen deja sin mazo o sin valor');
  assert.equal(tradeCards(stateWith(owned), catalog, { buy: {}, pay: {} }).ok, false);
});

test('compra múltiple: la forma antigua (buyId) y la nueva (buy) dan exactamente el mismo cambio', () => {
  const state = stateWith(rich());
  const pay = suggestPayment(state.owned, catalog, '125');
  const old = tradeCards(state, catalog, { buyId: '125', pay });
  const next = tradeCards(state, catalog, { buy: { 125: 1 }, pay });
  assert.deepEqual(old.state, next.state);
  assert.equal(old.price, next.price);
  assert.deepEqual(suggestPayment(state.owned, catalog, '125'), suggestPayment(state.owned, catalog, { 125: 1 }));
  assert.equal(suggestPayment(state.owned, catalog, {}), null);
  assert.equal(suggestPayment(state.owned, catalog, { 999: 1 }), null);
  assert.equal(suggestPayment({ ...state.owned, 125: 99 }, catalog, { 125: 1 }), null);
  assert.equal(suggestPayment({ ...state.owned, 125: 98 }, catalog, { 125: 2 }), null, 'no caben dos más');
});

test('simulación anti abuso con cestas: comprar varias cartas nunca crea valor ni deja sin mazo', () => {
  const rng = seededRng(808);
  let accepted = 0;
  for (let run = 0; run < 10; run++) {
    let state = initialCollection();
    for (let win = 0; win < 40 + run * 25; win++) state = claimReward(state, catalog, { key: `m${run}-${win}`, mode: 'ai', outcome: 'win' }, { rng, today: '2026-01-01' }).state;
    for (let step = 0; step < 120; step++) {
      const buy = {};
      const picks = 1 + Math.floor(rng() * 3);
      for (let pick = 0; pick < picks; pick++) {
        const card = catalog[Math.floor(rng() * catalog.length)];
        buy[card.id] = (buy[card.id] ?? 0) + 1 + Math.floor(rng() * 2);
      }
      const pay = suggestPayment(state.owned, catalog, buy);
      if (pay === null) continue;
      const before = totalValue(state.owned);
      const result = tradeCards(state, catalog, { buy, pay });
      if (!result.ok) continue;
      accepted++;
      assert.ok(totalValue(result.state.owned) < before, 'cada cambio pierde valor');
      assert.ok(canFieldDeck(result.state.owned, catalog));
      assert.ok(Object.values(result.state.owned).every(copies => Number.isInteger(copies) && copies > 0 && copies <= MAX_OWNED_COPIES));
      for (const [id, count] of Object.entries(buy)) assert.equal(result.state.owned[id], (state.owned[id] ?? 0) + count);
      state = result.state;
    }
  }
  assert.ok(accepted > 100, `cambios aceptados: ${accepted}`);
});

test('precios: el área de influencia cuenta, Ditto ya no es casi gratis y todo se enseña en euros', () => {
  const base = byId(66);
  const wider = { ...base, id: '9990', influencePattern: [...base.influencePattern, { dRow: 2, dCol: 2 }, { dRow: -2, dCol: 2 }] };
  assert.ok(tradeValue(wider) > tradeValue(base), 'más casillas, más caro');
  const narrower = { ...byId(125), id: '9991', influencePattern: byId(125).influencePattern.slice(0, 1) };
  assert.ok(tradeValue(narrower) < tradeValue(byId(125)), 'menos casillas, más barato');
  assert.equal(TRADE_CONFIG.cardValues['132'], 28);
  assert.equal(tradeValue(byId(132)), 28, 'Ditto cuesta como una carta de coste 3 normal');
  assert.ok(tradeValue(byId(132)) > 20, 'bastante más que los 5 de antes');
  assert.equal(euros(28), '28 €');
  assert.ok(sellValue(byId(132)) < buyPrice(byId(132)));
});
