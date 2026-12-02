import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const drops = await import(new URL('../src/game/drops.ts', import.meta.url));
const collection = await import(new URL('../src/game/collection.ts', import.meta.url));
const builder = await import(new URL('../src/game/deckbuilder.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));

const { pokemonToCard, DECK_COMPOSITION, buildPokemonDeck } = pokemon;
const { DROP_CONFIG, STARTER_COLLECTION, NO_PITY, dropOdds, rollDrop, advancePity, aiCap, aiPool, formatChance } = drops;
const { COLLECTION_STORAGE_KEY, initialCollection, ownedCards, distinctOwned, claimReward, parseCollection, loadCollection, saveCollection } = collection;
const { canAdd, validateDeck, autoComplete, saveDeck, loadSavedDeck } = builder;

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8')).map(pokemonToCard);
const byId = id => catalog.find(card => card.id === id);
const fakeStorage = () => {
  const data = {};
  return { data, getItem: key => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = value; }, removeItem: key => { delete data[key]; } };
};
const win = (key, mode = 'ai') => ({ key, mode, outcome: 'win' });
const TODAY = '2026-11-28';

test('la colección inicial son cartas reales y flojas, y permite armar un mazo 7/5/3 completo', () => {
  const state = initialCollection();
  const ids = Object.keys(STARTER_COLLECTION);
  for (const id of ids) assert.ok(byId(id), `la carta ${id} existe`);
  const cards = ownedCards(catalog, state);
  assert.equal(cards.length, ids.length);
  assert.equal(distinctOwned(state), ids.length);
  for (const card of cards) assert.ok(card.power <= 5, `${card.name} no es una carta fuerte`);
  for (const [cost, amount] of Object.entries(DECK_COMPOSITION)) assert.ok(cards.filter(card => card.cost === Number(cost)).length >= amount, `hay cartas distintas de coste ${cost} para un mazo aleatorio`);
  const deck = autoComplete([], catalog, seededRng(1), state.owned);
  assert.equal(deck.length, 15);
  assert.deepEqual(validateDeck(deck, catalog, state.owned), []);
  const random = buildPokemonDeck(cards, seededRng(2));
  assert.equal(random.length, 15);
  assert.ok(random.every(card => (state.owned[card.id] ?? 0) > 0), 'el mazo aleatorio solo lleva cartas que tienes');
});

test('la tabla de probabilidades suma 1, respeta los pesos por coste y los multiplicadores de cada carta', () => {
  const odds = dropOdds(catalog, {});
  assert.ok(Math.abs(odds.reduce((sum, entry) => sum + entry.chance, 0) - 1) < 1e-9);
  const share = cost => odds.filter(entry => entry.card.cost === cost).reduce((sum, entry) => sum + entry.chance, 0);
  assert.ok(Math.abs(share(1) - 0.7) < 1e-9);
  assert.ok(Math.abs(share(2) - 0.25) < 1e-9);
  assert.ok(Math.abs(share(3) - 0.05) < 1e-9);
  const chance = id => odds.find(entry => entry.card.id === id).chance;
  assert.ok(Math.abs(chance('150') / chance('65') - DROP_CONFIG.cardMultipliers['150']) < 1e-9, 'Mewtwo sale diez veces menos que Alakazam');
  assert.ok(Math.abs(chance('137') / chance('113') - DROP_CONFIG.cardMultipliers['137']) < 1e-9, 'Porygon sale el doble de fácil');
  const high = dropOdds(catalog, {}, 3);
  assert.ok(high.every(entry => entry.card.cost === 3));
  assert.ok(Math.abs(high.reduce((sum, entry) => sum + entry.chance, 0) - 1) < 1e-9);
});

test('la probabilidad que se enseña es la real de la tabla en el momento de la tirada', () => {
  const owned = initialCollection().owned;
  const normal = dropOdds(catalog, owned);
  for (let seed = 1; seed <= 200; seed++) {
    const roll = rollDrop(catalog, owned, NO_PITY, seededRng(seed));
    assert.ok(Math.abs(roll.chance - normal.find(entry => entry.card.id === roll.card.id).chance) < 1e-12, `semilla ${seed}`);
    assert.ok(roll.chance > 0 && roll.chance < 1);
  }
  const rare = dropOdds(catalog, owned, 3);
  const forced = rollDrop(catalog, owned, { uncommon: 99, rare: DROP_CONFIG.pity.rareAfter }, seededRng(5));
  assert.ok(Math.abs(forced.chance - rare.find(entry => entry.card.id === forced.card.id).chance) < 1e-12, 'con garantía, la probabilidad es dentro del nivel forzado');
  const result = claimReward(initialCollection(), catalog, win('prob'), { rng: seededRng(21), today: TODAY });
  assert.equal(result.reward.drop.chance, rollDrop(catalog, initialCollection().owned, NO_PITY, seededRng(21)).chance);
  const ratio = (id, other) => dropOdds(catalog, {}).find(entry => entry.card.id === id).chance / dropOdds(catalog, {}).find(entry => entry.card.id === other).chance;
  assert.ok(ratio('150', '65') < ratio('137', '113'), 'una carta rara tiene menos probabilidad que una común');
});

test('formatChance: un decimal entre 1 y 10 %, ninguno desde 10 %, dos por debajo de 1 %, y coma decimal', () => {
  assert.equal(formatChance(0.5), '50 %');
  assert.equal(formatChance(0.1), '10 %');
  assert.equal(formatChance(0.0731), '7,3 %');
  assert.equal(formatChance(0.01), '1,0 %');
  assert.equal(formatChance(0.00083), '0,08 %');
  assert.equal(formatChance(0.000051), '0,01 %');
  assert.equal(formatChance(1), '100 %');
});

test('las cartas que aún no tienes salen más a menudo que las que ya tienes (mismo coste)', () => {
  const odds = dropOdds(catalog, { '19': 1 });
  const chance = id => odds.find(entry => entry.card.id === id).chance;
  assert.ok(Math.abs(chance('21') / chance('19') - DROP_CONFIG.unownedMultiplier) < 1e-9);
});

test('20.000 drops reales: el reparto por coste sigue la tabla y los legendarios casi no salen', () => {
  const owned = initialCollection().owned;
  const rng = seededRng(2024);
  const counts = { 1: 0, 2: 0, 3: 0 };
  let mewtwo = 0;
  for (let index = 0; index < 20000; index++) {
    const roll = rollDrop(catalog, owned, NO_PITY, rng);
    counts[roll.card.cost]++;
    if (roll.card.id === '150') mewtwo++;
    assert.equal(roll.guaranteed, null);
  }
  assert.ok(Math.abs(counts[1] / 20000 - 0.7) < 0.015, `coste 1: ${counts[1]}`);
  assert.ok(Math.abs(counts[2] / 20000 - 0.25) < 0.015, `coste 2: ${counts[2]}`);
  assert.ok(Math.abs(counts[3] / 20000 - 0.05) < 0.01, `coste 3: ${counts[3]}`);
  assert.ok(mewtwo / 20000 < 0.002, `Mewtwo salió ${mewtwo} veces`);
});

test('garantía: con el contador lleno la siguiente carta es de coste >= 2 (o de coste 3) seguro', () => {
  const owned = initialCollection().owned;
  const rng = seededRng(7);
  for (let index = 0; index < 300; index++) {
    const uncommon = rollDrop(catalog, owned, { uncommon: DROP_CONFIG.pity.uncommonAfter, rare: 0 }, rng);
    assert.ok(uncommon.card.cost >= 2);
    assert.equal(uncommon.guaranteed, 'uncommon');
    const rare = rollDrop(catalog, owned, { uncommon: 99, rare: DROP_CONFIG.pity.rareAfter }, rng);
    assert.equal(rare.card.cost, 3);
    assert.equal(rare.guaranteed, 'rare');
  }
  assert.equal(rollDrop(catalog, owned, { uncommon: 4.5, rare: 14.5 }, rng).guaranteed, null, 'por debajo del umbral no se fuerza nada');
});

test('el contador de garantía: victorias y derrotas suman, y una carta de nivel alto lo reinicia', () => {
  const { winPoints, lossPoints, drawPoints } = DROP_CONFIG.pity;
  assert.deepEqual(advancePity(NO_PITY, 'loss', null), { uncommon: lossPoints, rare: lossPoints });
  assert.deepEqual(advancePity(NO_PITY, 'draw', null), { uncommon: drawPoints, rare: drawPoints });
  assert.deepEqual(advancePity({ uncommon: 2, rare: 3 }, 'win', byId('25')), { uncommon: 2 + winPoints, rare: 3 + winPoints });
  assert.deepEqual(advancePity({ uncommon: 4, rare: 9 }, 'win', byId('77')), { uncommon: 0, rare: 9 + winPoints }, 'coste 2: reinicia solo el nivel poco común');
  assert.deepEqual(advancePity({ uncommon: 4, rare: 9 }, 'win', byId('9')), { uncommon: 0, rare: 0 }, 'coste 3: reinicia los dos');
});

test('ganar da una carta: entra en la colección, avisa si es nueva y suma una copia si ya la tenías', () => {
  const state = initialCollection();
  const expected = rollDrop(catalog, state.owned, state.pity, seededRng(11));
  const result = claimReward(state, catalog, win('a1'), { rng: seededRng(11), today: TODAY });
  assert.equal(result.reward.kind, 'card');
  const { drop } = result.reward;
  assert.equal(drop.card.id, expected.card.id);
  const before = state.owned[drop.card.id] ?? 0;
  assert.equal(drop.isNew, before === 0);
  assert.equal(drop.copies, before + 1);
  assert.equal(result.state.owned[drop.card.id], before + 1);
  assert.equal(distinctOwned(result.state), distinctOwned(state) + (before === 0 ? 1 : 0));
  assert.deepEqual(state.owned, initialCollection().owned, 'el estado anterior no se modifica');
  const duplicate = claimReward(state, catalog, win('a2'), { rng: () => 0, today: TODAY });
  assert.equal(duplicate.reward.drop.card.id, '1', 'con rng 0 sale la primera carta, que ya tienes');
  assert.equal(duplicate.reward.drop.isNew, false);
  assert.equal(duplicate.reward.drop.copies, 3);
});

test('una misma partida no se premia dos veces, aunque se reclame otra vez', () => {
  const first = claimReward(initialCollection(), catalog, win('misma'), { rng: seededRng(3), today: TODAY });
  const again = claimReward(first.state, catalog, win('misma'), { rng: seededRng(4), today: TODAY });
  assert.equal(again.reward, null);
  assert.equal(again.state, first.state, 'el estado ni se toca');
  let state = first.state;
  for (let index = 0; index < 50; index++) state = claimReward(state, catalog, win(`g${index}`), { rng: seededRng(index), today: TODAY }).state;
  assert.equal(state.claimed.length, DROP_CONFIG.rememberedClaims);
  assert.equal(state.claimed.at(-1), 'g49');
});

test('perder o empatar no da carta pero suma a la garantía; tras varias derrotas la siguiente victoria sale garantizada', () => {
  let state = initialCollection();
  const lost = claimReward(state, catalog, { key: 'l0', mode: 'ai', outcome: 'loss' }, { today: TODAY });
  assert.deepEqual(lost.reward, { kind: 'none', outcome: 'loss' });
  assert.deepEqual(lost.state.owned, state.owned);
  assert.equal(lost.state.pity.uncommon, DROP_CONFIG.pity.lossPoints);
  const drawn = claimReward(state, catalog, { key: 'd0', mode: 'ai', outcome: 'draw' }, { today: TODAY });
  assert.equal(drawn.reward.kind, 'none');
  assert.equal(drawn.state.pity.uncommon, DROP_CONFIG.pity.drawPoints);
  const losses = Math.ceil(DROP_CONFIG.pity.uncommonAfter / DROP_CONFIG.pity.lossPoints);
  for (let index = 0; index < losses; index++) state = claimReward(state, catalog, { key: `l${index}`, mode: 'ai', outcome: 'loss' }, { today: TODAY }).state;
  const next = claimReward(state, catalog, win('despues'), { rng: seededRng(5), today: TODAY });
  assert.equal(next.reward.drop.guaranteed, 'uncommon');
  assert.ok(next.reward.drop.card.cost >= 2);
  assert.equal(next.state.pity.uncommon, 0);
});

test('online: una partida contra otra persona nunca da carta ni mueve la garantía (así no se fabrican premios con varias cuentas); contra la IA no cambia nada', () => {
  let state = initialCollection();
  const total = () => Object.values(state.owned).reduce((sum, copies) => sum + copies, 0);
  const start = total();
  for (const outcome of ['win', 'loss', 'draw']) {
    for (let index = 0; index < 5; index++) {
      const result = claimReward(state, catalog, { key: `o-${outcome}-${index}`, mode: 'online', outcome }, { rng: seededRng(index), today: TODAY });
      assert.deepEqual(result.reward, { kind: 'online', outcome });
      assert.equal(total(), start, 'no entra ninguna carta');
      assert.deepEqual(result.state.pity, state.pity, 'la garantía no se mueve');
      assert.deepEqual(result.state.owned, state.owned);
      assert.ok(result.state.claimed.includes(`o-${outcome}-${index}`), 'y esa partida no se reclama otra vez');
      state = result.state;
    }
  }
  const again = claimReward(state, catalog, { key: 'o-win-0', mode: 'online', outcome: 'win' }, { rng: seededRng(1), today: TODAY });
  assert.equal(again.reward, null, 'la misma partida no se vuelve a reclamar');
  const versusAi = claimReward(state, catalog, win('ia-despues'), { rng: seededRng(8), today: TODAY });
  assert.equal(versusAi.reward.kind, 'card', 'contra la IA sigue dando carta');
  const tomorrow = claimReward(state, catalog, win('o-manana', 'online'), { rng: seededRng(9), today: '2026-11-29' });
  assert.deepEqual(tomorrow.reward, { kind: 'online', outcome: 'win' }, 'otro día, igual');
});

test('progresión: 300 victorias llenan la colección de forma gradual, con cartas siempre válidas y algunas raras', () => {
  let state = initialCollection();
  const rng = seededRng(42);
  let rares = 0;
  const start = Object.values(state.owned).reduce((sum, copies) => sum + copies, 0);
  const known = new Set(catalog.map(card => card.id));
  for (let index = 0; index < 300; index++) {
    const result = claimReward(state, catalog, win(`p${index}`), { rng, today: TODAY });
    assert.equal(result.reward.kind, 'card');
    if (result.reward.drop.card.cost === 3) rares++;
    state = result.state;
  }
  assert.equal(Object.values(state.owned).reduce((sum, copies) => sum + copies, 0), start + 300);
  assert.ok(Object.keys(state.owned).every(id => known.has(id)));
  assert.ok(distinctOwned(state) > 150 && distinctOwned(state) < 300, `cartas distintas: ${distinctOwned(state)} (de 386)`);
  assert.ok(rares >= 10, `cartas de coste 3 conseguidas: ${rares}`);
});

test('persistencia: se guarda y se lee igual, y lo manipulado o roto se descarta sin romper nada', () => {
  const storage = fakeStorage();
  assert.deepEqual(loadCollection(catalog, storage), initialCollection(), 'sin nada guardado empiezas con la colección inicial');
  const state = claimReward(initialCollection(), catalog, win('s1'), { rng: seededRng(1), today: TODAY }).state;
  assert.equal(saveCollection(state, storage), true);
  assert.deepEqual(loadCollection(catalog, storage), state);
  const valid = JSON.parse(storage.data[COLLECTION_STORAGE_KEY]);
  const broken = patch => JSON.stringify({ ...valid, ...patch });
  for (const raw of ['no es json', '[]', broken({ v: 2 }), broken({ owned: { 999: 1 } }), broken({ owned: { 25: 0 } }), broken({ owned: { 25: 1.5 } }), broken({ owned: { 25: 100 } }), broken({ pity: { uncommon: -1, rare: 0 } }), broken({ online: { day: 5, drops: 0 } })]) {
    assert.equal(parseCollection(raw, catalog), null, raw);
    storage.data[COLLECTION_STORAGE_KEY] = raw;
    assert.deepEqual(loadCollection(catalog, storage), initialCollection());
  }
  const poor = parseCollection(broken({ owned: { 25: 1 } }), catalog);
  assert.equal(poor, null, 'una colección con la que no se puede armar un mazo no es fiable: se vuelve a la inicial');
  storage.data[COLLECTION_STORAGE_KEY] = broken({ owned: { 25: 1 } });
  assert.deepEqual(loadCollection(catalog, storage), initialCollection());
  const sold = { ...valid.owned };
  delete sold['1'];
  const reloaded = parseCollection(broken({ owned: sold }), catalog);
  assert.equal(reloaded.owned['1'], undefined, 'una carta inicial que ya no tienes (la cambiaste en la tienda) no reaparece al recargar');
  const failing = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('lleno'); } };
  assert.deepEqual(loadCollection(catalog, failing), initialCollection());
  assert.equal(saveCollection(state, failing), false);
  assert.equal(saveCollection(state, null), false);
  assert.deepEqual(loadCollection(catalog, null), initialCollection());
});

test('mazos con colección: solo cartas que tienes y nunca más copias de las que tienes', () => {
  const owned = initialCollection().owned;
  const mewtwo = byId('150');
  const locked = canAdd([], mewtwo, catalog, owned);
  assert.equal(locked.ok, false);
  assert.equal(locked.reason, 'NOT_OWNED');
  assert.match(locked.message, /Aún no tienes/);
  const pikachu = byId('25');
  assert.equal(canAdd([], pikachu, catalog, owned).ok, true);
  const second = canAdd(['25'], pikachu, catalog, owned);
  assert.equal(second.reason, 'MAX_COPIES');
  assert.match(second.message, /Solo tienes 1 copia de Pikachu/);
  const squirtle = byId('7');
  assert.equal(canAdd(['7'], squirtle, catalog, owned).ok, true, 'con dos copias se pueden llevar dos (y evolucionar)');
  assert.match(canAdd(['7', '7'], squirtle, catalog, owned).message, /2 copias/);
  assert.equal(canAdd([], mewtwo, catalog).ok, true, 'sin colección todo sigue como antes');
  const base = ['1', '1', '4', '4', '7', '7', '16', '77', '95', '108', '113', '137', '38', '73', '126'];
  assert.deepEqual(validateDeck(base, catalog, owned), []);
  assert.ok(validateDeck([...base.slice(0, 14), '150'], catalog, owned).some(problem => /Aún no tienes Mewtwo/.test(problem)));
  assert.ok(validateDeck(['25', '25', ...base.slice(2)], catalog, owned).some(problem => /más copias de las que tienes \(1\)/.test(problem)));
});

test('el mazo guardado deja de valer si ya no tienes sus cartas, y no se guarda un mazo con cartas ajenas', () => {
  const owned = initialCollection().owned;
  const storage = fakeStorage();
  const base = ['1', '1', '4', '4', '7', '7', '16', '77', '95', '108', '113', '137', '38', '73', '126'];
  assert.equal(saveDeck(base, catalog, storage, owned), true);
  assert.deepEqual(loadSavedDeck(catalog, storage, owned), base);
  const without16 = { ...owned };
  delete without16['16'];
  assert.equal(loadSavedDeck(catalog, storage, without16), null);
  assert.equal(saveDeck([...base.slice(0, 14), '150'], catalog, fakeStorage(), owned), false);
});

test('autoComplete respeta lo que tienes y sigue funcionando con una colección grande', () => {
  const owned = initialCollection().owned;
  for (let seed = 1; seed <= 25; seed++) {
    const deck = autoComplete([], catalog, seededRng(seed), owned);
    assert.deepEqual(validateDeck(deck, catalog, owned), [], `semilla ${seed}`);
  }
  const everything = Object.fromEntries(catalog.map(card => [card.id, 2]));
  assert.deepEqual(validateDeck(autoComplete([], catalog, seededRng(3), everything), catalog, everything), []);
});

test('la IA escala con tu colección: al principio solo lleva cartas flojas y con todo el catálogo usa cualquiera', () => {
  assert.equal(aiCap(0), DROP_CONFIG.ai.baseCap);
  assert.equal(aiCap(DROP_CONFIG.ai.extraCapEvery - 1), DROP_CONFIG.ai.baseCap);
  assert.equal(aiCap(DROP_CONFIG.ai.extraCapEvery), DROP_CONFIG.ai.baseCap + 1);
  assert.equal(aiCap(10000), DROP_CONFIG.ai.maxCap);
  for (const distinct of [0, 29, 60, 100, 200, 386]) {
    const pool = aiPool(catalog, distinct, DECK_COMPOSITION);
    const deck = buildPokemonDeck(pool, seededRng(distinct + 1));
    assert.equal(deck.length, 15, `mazo de la IA con ${distinct} cartas`);
    for (const [cost, amount] of Object.entries(DECK_COMPOSITION)) assert.equal(deck.filter(card => card.cost === Number(cost)).length, amount);
  }
  assert.ok(aiPool(catalog, 29, DECK_COMPOSITION).every(card => card.power <= aiCap(29)));
  assert.equal(aiPool(catalog, 386, DECK_COMPOSITION).length, 386);
  const tiny = [{ ...byId('25') }, { ...byId('77') }, { ...byId('38') }];
  assert.equal(aiPool(tiny, 0, { 1: 7, 2: 5, 3: 3 }).length, 3, 'si no hay cartas suficientes devuelve todo el catálogo en vez de romper');
});
