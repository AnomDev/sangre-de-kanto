import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const service = await import(new URL('../src/services/pokemonService.ts', import.meta.url));
const { validateCard } = await import(new URL('../src/game/cards.ts', import.meta.url));
const patterns = await import(new URL('../src/game/patterns.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));
const { createMatch, getLegalMoves, playCard, pass } = await import(new URL('../src/game/gameEngine.ts', import.meta.url));

const { summarizePokemon, pokemonToCard, costFromBst, powerFromAttack, patternFor, abilityFor, displayName, buildPokemonDeck, officialArtworkUrl, spriteUrl, pokedexId, describeAbility } = pokemon;
const { loadPokedex, readCachedCatalog, CACHE_KEY, PokedexError, BATCH_SIZE } = service;

const fixture = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8'));
const N = 386;
const cardsFromFixture = fixture.map(pokemonToCard);

const STAT_NAMES = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'];
function summary(id, name, values, types) {
  return { id, name, stats: STAT_NAMES.map((stat, index) => ({ base_stat: values[index], stat: { name: stat } })), types: types.map((type, index) => ({ slot: index + 1, type: { name: type } })) };
}
function heavy(summaryData) {
  return {
    ...summaryData,
    moves: Array.from({ length: 800 }, (_, index) => ({ move: { name: 'move-' + index } })),
    game_indices: Array.from({ length: 50 }, () => ({ game_index: 1 })),
    past_abilities: [{ x: 1 }], held_items: [{ x: 1 }], location_area_encounters: 'https://x', sprites: { front_default: 'x' }, abilities: [{ x: 1 }], cries: {},
    stats: summaryData.stats.map(entry => ({ ...entry, effort: 0, stat: { ...entry.stat, url: 'https://x' } })),
    types: summaryData.types.map(entry => ({ ...entry, type: { ...entry.type, url: 'https://x' } })),
  };
}
function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: key => (data.has(key) ? data.get(key) : null), setItem: (key, value) => { data.set(key, value); }, removeItem: key => { data.delete(key); } };
}
function fakeFetch({ failures = {}, delay = 1, onStart, onEnd } = {}) {
  const calls = new Map();
  let inflight = 0, peak = 0, finished = 0;
  const fn = async (url, init) => {
    const id = Number(String(url).split('/').pop());
    calls.set(id, (calls.get(id) || 0) + 1);
    onStart?.(id, finished);
    inflight++; peak = Math.max(peak, inflight);
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, delay);
        init?.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('abort', 'AbortError')); }, { once: true });
      });
      const rule = failures[id];
      if (rule && calls.get(id) <= (rule.times ?? Infinity)) return { ok: false, status: rule.status ?? 500, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => heavy(fixture[id - 1]) };
    } finally { inflight--; finished++; onEnd?.(id); }
  };
  return { fn, calls, peak: () => peak };
}

test('summarizePokemon conserva solo id, name, stats y types y descarta todo lo pesado', () => {
  const result = summarizePokemon(heavy(summary(25, 'pikachu', [35, 55, 40, 50, 50, 90], ['electric'])));
  assert.deepEqual(Object.keys(result).sort(), ['id', 'name', 'stats', 'types']);
  assert.deepEqual(result, summary(25, 'pikachu', [35, 55, 40, 50, 50, 90], ['electric']));
  for (const dropped of ['moves', 'game_indices', 'past_abilities', 'held_items', 'location_area_encounters', 'sprites', 'abilities', 'cries']) assert.equal(dropped in result, false, dropped);
  assert.ok(JSON.stringify(result).length < 400, 'el resumen es diminuto');
  assert.ok(JSON.stringify(heavy(result)).length > 20000);
  for (const bad of [null, [], 'x', {}, { id: 1 }, { id: 'a', name: 'x', stats: [], types: [] }, { id: 1, name: 'x', stats: [], types: [] }, { id: 1, name: 'x', stats: [{ base_stat: 'a', stat: { name: 'hp' } }], types: [{ type: { name: 'fire' } }] }]) assert.throws(() => summarizePokemon(bad), Error);
});

test('coste por BST: <380 -> 1, <495 -> 2, >=495 -> 3', () => {
  assert.deepEqual([0, 379, 380, 494, 495, 680].map(costFromBst), [1, 1, 2, 2, 3, 3]);
  assert.equal(pokemonToCard(summary(1, 'a', [60, 60, 60, 60, 60, 79], ['grass'])).cost, 1);
  assert.equal(pokemonToCard(summary(1, 'a', [60, 60, 60, 60, 60, 80], ['grass'])).cost, 2);
  assert.equal(pokemonToCard(summary(1, 'a', [80, 80, 80, 80, 80, 94], ['grass'])).cost, 2);
  assert.equal(pokemonToCard(summary(1, 'a', [80, 80, 80, 80, 80, 95], ['grass'])).cost, 3);
});

test('poder = redondeo de max(ataque, ataque especial) / 20, entre 1 y 8', () => {
  assert.deepEqual([[0, 0], [10, 5], [29, 1], [30, 1], [31, 1], [50, 55], [100, 60], [110, 40], [154, 20], [200, 200]].map(([a, s]) => powerFromAttack(a, s)), [1, 1, 1, 2, 2, 3, 5, 6, 8, 8]);
  assert.equal(powerFromAttack(55, 50), 3, 'toma el máximo, no la suma');
  assert.equal(powerFromAttack(30, 70), 4, 'usa el ataque especial si es mayor');
});

test('el área de influencia sale de la familia del tipo principal, del coste y del número de Pokédex', () => {
  const family = { fire: 'striker', electric: 'striker', fighting: 'striker', water: 'wave', ice: 'wave', grass: 'grove', bug: 'grove', flying: 'grove', rock: 'bastion', ground: 'bastion', normal: 'bastion', psychic: 'mystic', ghost: 'mystic', dragon: 'mystic', poison: 'mystic', fairy: 'mystic' };
  for (const [type, expected] of Object.entries(family)) assert.equal(patterns.familyOfType(type), expected, type);
  assert.equal(patterns.familyOfType('desconocido'), 'bastion', 'tipo desconocido: familia por defecto');
  assert.equal(patterns.familyOfType(undefined), 'bastion');
  assert.deepEqual([0, 1, 2, 3, 4].map(patterns.tierOfCost), [1, 1, 2, 3, 3]);
  for (const [type, expected] of Object.entries(family)) for (const cost of [1, 2, 3]) for (const id of [1, 25, 94, 138, 151]) {
    const area = patternFor(type, cost, id);
    assert.ok(patterns.PATTERN_LIBRARY[expected][cost].includes(area), `${type} coste ${cost} #${id} sale de la biblioteca de ${expected}`);
    assert.equal(patternFor(type, cost, id), area, 'determinista: siempre la misma para el mismo Pokémon');
  }
  assert.deepEqual(patternFor('fire', 1, 4), patterns.PATTERN_LIBRARY.striker[1][patterns.variantIndex(4, 3)]);
  assert.equal(pokemonToCard(summary(4, 'charmander', [39, 52, 43, 60, 50, 65], ['fire', 'flying'])).influencePattern, patternFor('fire', 1, 4), 'usa types[0]');
  const swapped = pokemonToCard({ ...summary(7, 'x', [39, 52, 43, 60, 50, 65], ['flying', 'water']), types: [{ slot: 2, type: { name: 'water' } }, { slot: 1, type: { name: 'normal' } }] });
  assert.equal(swapped.influencePattern, patternFor('normal', 1, 7), 'ordena por slot');
  assert.notEqual(patternFor('fire', 3, 6), patternFor('fire', 1, 6), 'el nivel de coste cambia el área');
});

test('habilidades: poison/ghost -2 o -3, hp >= 95 +2 aliados, psychic/dragon coste 3 comandante, con el orden indicado', () => {
  assert.deepEqual(abilityFor('poison', 2, 40), { type: 'DEBUFF_ENEMIES', value: 2 });
  assert.deepEqual(abilityFor('ghost', 3, 40), { type: 'DEBUFF_ENEMIES', value: 3 });
  assert.equal(abilityFor('poison', 1, 40), undefined, 'coste 1 no cuenta');
  assert.deepEqual(abilityFor('normal', 2, 95), { type: 'BUFF_ALLIES', value: 2 });
  assert.equal(abilityFor('normal', 2, 94), undefined);
  assert.equal(abilityFor('normal', 1, 200), undefined, 'hp alto con coste 1 no cuenta');
  assert.deepEqual(abilityFor('psychic', 3, 50), { type: 'ROW_COMMANDER', value: 1 });
  assert.deepEqual(abilityFor('dragon', 3, 50), { type: 'ROW_COMMANDER', value: 1 });
  assert.equal(abilityFor('psychic', 2, 50), undefined, 'solo coste 3');
  assert.deepEqual(abilityFor('ghost', 3, 150), { type: 'DEBUFF_ENEMIES', value: 3 }, 'poison/ghost va antes que el hp');
  assert.deepEqual(abilityFor('psychic', 3, 100), { type: 'BUFF_ALLIES', value: 2 }, 'el hp va antes que psychic/dragon');
  assert.equal(abilityFor('fire', 3, 50), undefined);
  assert.match(describeAbility({ type: 'DEBUFF_ENEMIES', value: 3 }), /-3.*rivales.*destruyen/);
  assert.match(describeAbility({ type: 'BUFF_ALLIES', value: 2 }), /\+2.*patrón/);
  assert.match(describeAbility({ type: 'ROW_COMMANDER', value: 1 }), /\+1.*fila/);
});

test('nombres capitalizados con las excepciones de las tres primeras generaciones', () => {
  assert.deepEqual(['pikachu', 'mr-mime', 'nidoran-f', 'nidoran-m', 'farfetchd', 'ho-oh', 'deoxys-normal', 'porygon2', 'mewtwo'].map(displayName), ['Pikachu', 'Mr. Mime', 'Nidoran ♀', 'Nidoran ♂', "Farfetch'd", 'Ho-Oh', 'Deoxys', 'Porygon2', 'Mewtwo']);
  assert.deepEqual(cardsFromFixture.filter(card => /[^A-Za-z0-9 .'♀♂-]/.test(card.name)), []);
  assert.equal(cardsFromFixture[385].name, 'Deoxys');
  assert.equal(cardsFromFixture[249].name, 'Ho-Oh');
});

test('la carta resultante tiene exactamente los campos pedidos y las imágenes oficiales por id', () => {
  const card = pokemonToCard(fixture[24]);
  assert.deepEqual(Object.keys(card).sort(), ['cost', 'id', 'imageUrl', 'influencePattern', 'name', 'power', 'primaryType']);
  assert.equal(card.id, '25');
  assert.equal(card.name, 'Pikachu');
  assert.equal(card.imageUrl, 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png');
  assert.equal(spriteUrl(25), 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png');
  assert.equal(officialArtworkUrl(151), 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/151.png');
  assert.deepEqual([pokedexId({ id: '25' }), pokedexId({ id: 'c01' }), pokedexId({ id: '1000' })], [25, null, null]);
  assert.ok('ability' in pokemonToCard(fixture[93]), 'Gengar tiene habilidad');
});

test('los 386 Pokémon reales (Kanto, Johto y Hoenn) se convierten en 386 cartas válidas con los valores esperados', () => {
  assert.equal(fixture.length, N);
  assert.deepEqual(fixture.map(item => item.id), Array.from({ length: N }, (_, index) => index + 1));
  assert.equal(cardsFromFixture.length, N);
  assert.equal(new Set(cardsFromFixture.map(card => card.id)).size, N);
  for (const card of cardsFromFixture) { assert.deepEqual(validateCard(card), [], card.name); assert.ok(card.power >= 1 && card.power <= 8 && card.cost >= 1 && card.cost <= 3 && card.imageUrl.endsWith(`/${card.id}.png`), card.name); }
  const count = key => cardsFromFixture.reduce((map, card) => { const value = key(card); map[value] = (map[value] || 0) + 1; return map; }, {});
  assert.deepEqual(count(card => card.cost), { 1: 151, 2: 148, 3: 87 });
  assert.deepEqual(count(card => card.primaryType), { grass: 33, fire: 26, water: 70, bug: 34, normal: 55, poison: 18, electric: 19, ground: 17, fairy: 7, fighting: 13, psychic: 23, rock: 21, ghost: 8, ice: 12, dragon: 10, dark: 9, steel: 11 }, 'los 18 tipos');
  assert.deepEqual(count(card => card.ability?.type ?? 'ninguna'), { ninguna: 243, GLOBAL_BUFF: 9, ROW_BLAST: 16, SMITE: 15, ROW_COMMANDER: 18, DEBUFF_ENEMIES: 19, DRAIN: 12, BUFF_ALLIES: 32, GLOBAL_DEBUFF: 7, SELF_SURGE: 14, TRANSFORM: 1 });
  const by = name => cardsFromFixture.find(card => card.name === name);
  const shape = card => [card.cost, card.power, card.primaryType, card.ability?.type ?? null, card.ability?.value ?? null];
  assert.deepEqual(shape(by('Pikachu')), [1, 3, 'electric', null, null]);
  assert.deepEqual(shape(by('Charizard')), [3, 5, 'fire', 'ROW_BLAST', 2]);
  assert.deepEqual(shape(by('Gengar')), [3, 7, 'ghost', 'DRAIN', 3]);
  assert.deepEqual(shape(by('Snorlax')), [3, 6, 'normal', 'BUFF_ALLIES', 2]);
  assert.deepEqual(shape(by('Mewtwo')), [3, 8, 'psychic', 'GLOBAL_DEBUFF', 2]);
  assert.deepEqual(shape(by('Alakazam')).slice(3), ['ROW_COMMANDER', 2]);
  assert.deepEqual(shape(by('Dragonite')).slice(3), ['ROW_COMMANDER', 3]);
  assert.deepEqual(shape(by('Muk')).slice(3), ['DEBUFF_ENEMIES', 3]);
  assert.deepEqual(shape(by('Arbok')).slice(3), ['DEBUFF_ENEMIES', 2]);
});

test('buildPokemonDeck arma 15 cartas únicas con curva 7/5/3 y es reproducible', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const deck = buildPokemonDeck(cardsFromFixture, seededRng(seed));
    assert.equal(deck.length, 15);
    assert.deepEqual([1, 2, 3].map(cost => deck.filter(card => card.cost === cost).length), [7, 5, 3], 'semilla ' + seed);
    assert.equal(new Set(deck.map(card => card.id)).size, 15);
  }
  assert.deepEqual(buildPokemonDeck(cardsFromFixture, seededRng(5)).map(card => card.id), buildPokemonDeck(cardsFromFixture, seededRng(5)).map(card => card.id));
  assert.notDeepEqual(buildPokemonDeck(cardsFromFixture, seededRng(5)).map(card => card.id), buildPokemonDeck(cardsFromFixture, seededRng(6)).map(card => card.id));
  assert.equal(buildPokemonDeck(cardsFromFixture).length, 15, 'sin rng usa Math.random');
  assert.throws(() => buildPokemonDeck(cardsFromFixture.filter(card => card.cost !== 3)), /coste 3/);
  assert.throws(() => buildPokemonDeck(cardsFromFixture.slice(0, 5)), /colección/);
  const distinct = new Set();
  for (let seed = 1; seed <= 100; seed++) buildPokemonDeck(cardsFromFixture, seededRng(seed)).forEach(card => distinct.add(card.id));
  assert.ok(distinct.size > 100, 'los mazos varían: ' + distinct.size + ' cartas distintas en 100 mazos');
});

test('una partida con mazos Pokémon distintos para cada jugador se juega entera sin romper reglas', () => {
  let cardsPlayed = 0, abilityTriggers = 0, destroyed = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rng = seededRng(seed);
    let state = createMatch({ rng, decks: { P1: buildPokemonDeck(cardsFromFixture, rng), AI: buildPokemonDeck(cardsFromFixture, rng) } });
    assert.deepEqual([state.hands.P1.length + state.decks.P1.length, state.hands.AI.length + state.decks.AI.length], [15, 15]);
    assert.deepEqual([state.hands.P1.length, state.hands.AI.length], [6, 5]);
    let guard = 0;
    while (state.status === 'playing') {
      assert.ok(++guard < 80, 'la partida no termina');
      const moves = getLegalMoves(state);
      let result;
      if (moves.length === 0 || rng() < 0.1) result = pass(state);
      else {
        const move = moves[Math.floor(rng() * moves.length)];
        result = playCard(state, move.cardId, move.row, move.col);
        assert.equal(result.ok, true, 'la jugada elegida entre las legales debe aceptarse');
        cardsPlayed++;
        abilityTriggers += result.powerChanges.length;
        destroyed += result.powerChanges.filter(change => change.kind === 'destroy').length;
      }
      assert.equal(result.ok, true);
      state = result.state;
    }
    assert.equal(state.status, 'finished');
  }
  assert.ok(cardsPlayed > 60 * 6, 'se jugaron cartas de verdad: ' + cardsPlayed);
  assert.ok(abilityTriggers > 0, 'alguna habilidad afectó a otra carta: ' + abilityTriggers + ' (' + destroyed + ' destrucciones)');
});

test('loadPokedex descarga los 386 Pokémon en lotes de 25 concurrentes, filtra y guarda en caché', async () => {
  const storage = memoryStorage();
  const starts = [];
  const net = fakeFetch({ delay: 3, onStart: (id, finished) => starts.push([id, finished]) });
  const progress = [];
  const result = await loadPokedex({ fetchFn: net.fn, storage, onProgress: value => progress.push(value) });
  assert.equal(result.fromCache, false);
  assert.equal(result.cards.length, N);
  assert.deepEqual(result.cards, cardsFromFixture, 'las cartas salen del resumen filtrado');
  assert.equal(BATCH_SIZE, 25);
  assert.equal(net.peak(), 25, 'como mucho 25 peticiones a la vez');
  assert.equal([...net.calls.values()].reduce((a, b) => a + b, 0), N, 'una petición por Pokémon');
  for (const [id, finished] of starts) assert.ok(finished >= Math.floor((id - 1) / 25) * 25, `el Pokémon ${id} no empieza hasta acabar el lote anterior`);
  assert.deepEqual(progress[0], { done: 0, total: N });
  assert.deepEqual(progress.at(-1), { done: N, total: N });
  assert.ok(progress.every((value, index) => index === 0 || value.done === progress[index - 1].done + 1), 'el progreso avanza de uno en uno');
  const stored = storage.data.get(CACHE_KEY);
  assert.ok(stored, 'guardado bajo corona_indigo_deck_v1');
  assert.ok(stored.length < 200 * 1024, 'la caché es ligera: ' + stored.length + ' bytes');
  for (const forbidden of ['moves', 'game_indices', 'past_abilities', 'held_items', 'location_area_encounters', 'sprites']) assert.equal(stored.includes('"' + forbidden + '"'), false, forbidden);
  assert.equal(CACHE_KEY, 'corona_indigo_deck_v1');
});

test('la segunda carga sale de la caché sin red y una caché manipulada o incompleta se descarta', async () => {
  const storage = memoryStorage();
  await loadPokedex({ fetchFn: fakeFetch({ delay: 0 }).fn, storage });
  const net = fakeFetch();
  const again = await loadPokedex({ fetchFn: net.fn, storage });
  assert.equal(again.fromCache, true);
  assert.equal(net.calls.size, 0, 'sin ninguna petición');
  assert.deepEqual(again.cards, cardsFromFixture);
  assert.deepEqual(readCachedCatalog(storage), cardsFromFixture);

  const good = JSON.parse(storage.data.get(CACHE_KEY));
  const variants = {
    'imagen apuntando a otro sitio': { ...good, cards: good.cards.map((card, index) => (index === 3 ? { ...card, imageUrl: 'https://evil.example/x.png' } : card)) },
    'faltan cartas': { ...good, cards: good.cards.slice(0, N - 1) },
    'versión distinta': { ...good, version: 3 },
    'sin versión': { cards: good.cards },
    'carta inválida': { ...good, cards: good.cards.map((card, index) => (index === 0 ? { ...card, cost: 9 } : card)) },
    'ids desordenados': { ...good, cards: [...good.cards].reverse() },
    'poder fuera de rango': { ...good, cards: good.cards.map((card, index) => (index === 9 ? { ...card, power: 99 } : card)) },
  };
  for (const [name, value] of Object.entries(variants)) {
    storage.setItem(CACHE_KEY, JSON.stringify(value));
    assert.equal(readCachedCatalog(storage), null, name);
    assert.equal(storage.data.has(CACHE_KEY), false, name + ': se elimina la caché mala');
  }
  storage.setItem(CACHE_KEY, '{no es json');
  const net2 = fakeFetch({ delay: 0 });
  const recovered = await loadPokedex({ fetchFn: net2.fn, storage });
  assert.equal(recovered.fromCache, false);
  assert.equal(net2.calls.size, N, 'una caché corrupta se vuelve a descargar');
  assert.deepEqual(readCachedCatalog(storage), cardsFromFixture, 'y se vuelve a guardar bien');
});

test('el área de influencia nunca se toma de la caché: se recalcula, y una caché antigua o manipulada no necesita descargar nada', async () => {
  const storage = memoryStorage();
  await loadPokedex({ fetchFn: fakeFetch({ delay: 0 }).fn, storage });
  const good = JSON.parse(storage.data.get(CACHE_KEY));
  assert.equal(good.version, 2);

  const oldFormat = { version: 1, savedAt: '2026-11-25T10:00:00.000Z', cards: good.cards.map(card => ({ ...card, influencePattern: [[0, 1], [0, 2]] })) };
  storage.setItem(CACHE_KEY, JSON.stringify(oldFormat));
  const net = fakeFetch();
  const migrated = await loadPokedex({ fetchFn: net.fn, storage });
  assert.equal(migrated.fromCache, true, 'la caché antigua (versión 1) se acepta');
  assert.equal(net.calls.size, 0, 'sin ninguna petición de red');
  assert.deepEqual(migrated.cards, cardsFromFixture, 'con los patrones actuales y no con los guardados');
  assert.equal(JSON.parse(storage.data.get(CACHE_KEY)).version, 2, 'y se reescribe en el formato nuevo');
  assert.deepEqual(readCachedCatalog(storage), cardsFromFixture);

  const tampered = { ...good, cards: good.cards.map((card, index) => (index === 24 ? { ...card, influencePattern: [[-2, 2], [2, 2], [0, 0]] } : card)) };
  storage.setItem(CACHE_KEY, JSON.stringify(tampered));
  assert.deepEqual(readCachedCatalog(storage)[24], cardsFromFixture[24], 'un patrón manipulado se sustituye por el correcto');
  const missing = { ...good, cards: good.cards.map(card => { const { influencePattern, ...rest } = card; return rest; }) };
  storage.setItem(CACHE_KEY, JSON.stringify(missing));
  assert.deepEqual(readCachedCatalog(storage), cardsFromFixture, 'sin patrón guardado también funciona');
  const offline = await loadPokedex({ fetchFn: async () => { throw new Error('sin red'); }, storage });
  assert.equal(offline.fromCache, true, 'con una caché antigua se puede jugar sin conexión');
});

test('un Pokémon que falla se reintenta; un 404 no; y si sigue fallando no se guarda nada ni se piden más lotes', async () => {
  const storage = memoryStorage();
  const flaky = fakeFetch({ delay: 0, failures: { 7: { times: 2, status: 503 } } });
  const ok = await loadPokedex({ fetchFn: flaky.fn, storage, retryDelayMs: 0 });
  assert.equal(ok.cards.length, N);
  assert.equal(flaky.calls.get(7), 3, 'dos fallos y un éxito');

  const broken = memoryStorage();
  const down = fakeFetch({ delay: 0, failures: { 40: { status: 500 } } });
  await assert.rejects(loadPokedex({ fetchFn: down.fn, storage: broken, retryDelayMs: 0 }), error => {
    assert.ok(error instanceof PokedexError);
    assert.ok(error.failedIds.includes(40));
    assert.match(error.message, /Pokémon 40/);
    return true;
  });
  assert.equal(down.calls.get(40), 3, 'intento inicial + 2 reintentos');
  assert.equal(broken.data.has(CACHE_KEY), false, 'no se guarda un catálogo incompleto');
  assert.ok(Math.max(...down.calls.keys()) <= 50, 'el lote 3 (51+) nunca se pide');

  const missing = fakeFetch({ delay: 0, failures: { 3: { status: 404 } } });
  await assert.rejects(loadPokedex({ fetchFn: missing.fn, storage: memoryStorage(), retryDelayMs: 0 }), PokedexError);
  assert.equal(missing.calls.get(3), 1, 'un 404 no se reintenta');

  const wrongId = { ...fakeFetch({ delay: 0 }), fn: async url => ({ ok: true, status: 200, json: async () => heavy(fixture[Number(String(url).split('/').pop()) % N]) }) };
  await assert.rejects(loadPokedex({ fetchFn: wrongId.fn, storage: memoryStorage(), retryDelayMs: 0 }), PokedexError);
});

test('la descarga se puede cancelar y funciona aunque localStorage no esté disponible o falle al guardar', async () => {
  const controller = new AbortController();
  const net = fakeFetch({ delay: 20 });
  const storage = memoryStorage();
  const pending = loadPokedex({ fetchFn: net.fn, storage, signal: controller.signal });
  setTimeout(() => controller.abort(), 5);
  await assert.rejects(pending, error => error.name === 'AbortError');
  assert.equal(storage.data.size, 0);
  assert.ok(net.calls.size <= 25, 'no se piden más lotes tras cancelar');

  const noStorage = await loadPokedex({ fetchFn: fakeFetch({ delay: 0 }).fn, storage: null });
  assert.equal(noStorage.cards.length, N);
  const full = { ...memoryStorage(), setItem() { throw new Error('QuotaExceededError'); } };
  assert.equal((await loadPokedex({ fetchFn: fakeFetch({ delay: 0 }).fn, storage: full })).cards.length, N);
  const hostile = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
  assert.equal((await loadPokedex({ fetchFn: fakeFetch({ delay: 0 }).fn, storage: hostile })).cards.length, N);
});
