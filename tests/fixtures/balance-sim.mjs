import { readFile } from 'node:fs/promises';

/*
 * Simulador de balance de Sangre de Kanto. Lo comparten el test de balance (cartas-balance.test.js) y la herramienta de línea de comandos
 * (cartas-balance-simulador.mjs). Juega partidas completas del motor real: un «jugador» contra la IA tal y como la configura el juego en cada
 * momento (mazo con tope de poder y tasa de error), con los premios, la garantía y las evoluciones reales. Todo con semilla: mismos números siempre.
 */

const src = '../../src/game/';
const load = name => import(new URL(src + name, import.meta.url));
const [pokemon, engine, ai, deck, evolution, drops, collection, builder] = await Promise.all(
  ['pokemonCards.ts', 'gameEngine.ts', 'ai.ts', 'deck.ts', 'evolution.ts', 'drops.ts', 'collection.ts', 'deckbuilder.ts'].map(load),
);

export const { DROP_CONFIG, STARTER_COLLECTION, aiPool, aiMistakeRate } = drops;
export const { initialCollection, ownedCards, claimReward, distinctOwned } = collection;
export const { seededRng } = deck;
const { pokemonToCard, buildPokemonDeck, DECK_COMPOSITION } = pokemon;
const { createMatch, getWinner, playCard, pass, getLegalMoves } = engine;
const { chooseBestMove, chooseMoveWithMistakes } = ai;
const { materializeDeck } = builder;

export const catalog = JSON.parse(await readFile(new URL('./pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemonToCard);
evolution.setEvolutionCatalog(catalog);

/**
 * Cuánto se parece el jugador simulado a un humano: probabilidad de que juegue una jugada legal al azar en vez de la mejor.
 * heuristic = juega como la IA (muy bueno), mixed = acierta tres de cada cuatro, casual = acierta la mitad, random = no sabe jugar.
 */
export const SKILLS = { heuristic: 0, mixed: 0.25, casual: 0.5, random: 1 };

/** Una partida. `aiMistake`: probabilidad de que la IA juegue al azar. Devuelve 'P1' (el jugador), 'AI' o 'draw'. */
export function playGame(decks, firstPlayer, playerMistake, aiMistake, rng) {
  let state = createMatch({ decks, firstPlayer, rng });
  for (let guard = 0; guard < 200 && state.status === 'playing'; guard++) {
    let move;
    if (state.current === 'P1') {
      if (rng() < playerMistake) {
        const legal = getLegalMoves(state);
        move = legal.length === 0 ? null : legal[Math.floor(rng() * legal.length)];
      } else move = chooseBestMove(state);
    } else move = chooseMoveWithMistakes(state, aiMistake, rng);
    state = (move === null ? pass(state) : playCard(state, move.cardId, move.row, move.col)).state;
  }
  return getWinner(state);
}

/** El mejor mazo posible con lo que tienes: las cartas de más poder de cada coste, hasta 2 copias de cada una. */
export function bestDeck(owned) {
  const cards = ownedCards(catalog, { owned });
  const ids = [];
  for (const [cost, amount] of Object.entries(DECK_COMPOSITION)) {
    const pool = cards.filter(card => card.cost === Number(cost)).sort((a, b) => b.power - a.power || a.id - b.id);
    let taken = 0;
    for (const card of pool) for (let copy = 0; copy < Math.min(2, owned[card.id]) && taken < amount; copy++, taken++) ids.push(card.id);
  }
  return materializeDeck(ids, catalog, owned);
}

/**
 * Tasa de victoria (0 a 1) de un jugador con la colección `owned` contra la IA que el juego le pondría. `aiMistake` se calcula como en el juego
 * salvo que se indique. `deckKind`: 'best' (mejor mazo posible) o 'random' (el mazo aleatorio de sus cartas, el que recibe por defecto).
 */
export function winRate({ owned, skill, deckKind, games, seed, aiMistake }) {
  const rng = seededRng(seed);
  const distinct = Object.keys(owned).length;
  const cards = ownedCards(catalog, { owned });
  const mistake = aiMistake ?? aiMistakeRate(distinct);
  let wins = 0;
  for (let game = 0; game < games; game++) {
    const mine = deckKind === 'best' ? bestDeck(owned) : buildPokemonDeck(cards, rng);
    const theirs = buildPokemonDeck(aiPool(catalog, distinct, DECK_COMPOSITION), rng);
    if (playGame({ P1: mine, AI: theirs }, game % 2 === 0 ? 'P1' : 'AI', SKILLS[skill], mistake, rng) === 'P1') wins++;
  }
  return wins / games;
}

export const GOALS = [30, 50, 80, 100, 120, 140];

/**
 * Una «carrera»: el jugador juega `totalGames` partidas seguidas, reclama el premio de cada una (solo las victorias dan carta, con garantía) y
 * rehace su mazo con lo que va consiguiendo. Devuelve en qué partida alcanzó cada cantidad de cartas distintas y su tasa de victoria cada 50 partidas.
 */
export function career({ skill, deckKind, seed, totalGames }) {
  const rng = seededRng(seed);
  let state = initialCollection();
  const reached = {};
  const windows = [];
  let windowWins = 0;
  for (let n = 1; n <= totalGames; n++) {
    const distinct = distinctOwned(state);
    const mine = deckKind === 'best' ? bestDeck(state.owned) : buildPokemonDeck(ownedCards(catalog, state), rng);
    const theirs = buildPokemonDeck(aiPool(catalog, distinct, DECK_COMPOSITION), rng);
    const winner = playGame({ P1: mine, AI: theirs }, n % 2 ? 'P1' : 'AI', SKILLS[skill], aiMistakeRate(distinct), rng);
    const outcome = winner === 'P1' ? 'win' : winner === 'draw' ? 'draw' : 'loss';
    if (outcome === 'win') windowWins++;
    state = claimReward(state, catalog, { key: `c${n}`, mode: 'ai', outcome }, { rng, today: '2026-01-01' }).state;
    for (const goal of GOALS) if (reached[goal] === undefined && distinctOwned(state) >= goal) reached[goal] = n;
    if (n % 50 === 0) {
      windows.push(windowWins / 50);
      windowWins = 0;
    }
  }
  return { reached, windows, distinct: distinctOwned(state) };
}
