import { test } from 'node:test';
import assert from 'node:assert/strict';

const sim = await import('./fixtures/balance-sim.mjs');
const { createMatch, getLegalMoves, playCard } = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const { chooseBestMove, chooseMoveWithMistakes } = await import(new URL('../src/game/ai.ts', import.meta.url));
const { DROP_CONFIG, STARTER_COLLECTION, aiMistakeRate, catalog, seededRng, winRate, career } = sim;

/*
 * Estas pruebas fijan el «tacto» del juego: que al empezar se pueda ganar sin ser trivial y que la progresión no tenga paredes. Usan partidas
 * simuladas con semillas fijas (el resultado es siempre el mismo) y márgenes amplios. Si ajustas DROP_CONFIG y alguna falla, no es un error: es el
 * aviso de que has cambiado la dificultad. Mira los números con `cartas-balance-simulador.mjs` y mueve el margen si el cambio es deliberado.
 */

const START = Object.keys(STARTER_COLLECTION).length;
const everything = Object.fromEntries(catalog.map(card => [card.id, 2]));
const rate = options => winRate({ games: 250, seed: 1, ...options });

test('el error de la IA empieza en su valor máximo con la colección inicial, baja en línea recta y llega a 0', () => {
  const { mistakeStart, mistakeFadeCards } = DROP_CONFIG.ai;
  assert.equal(aiMistakeRate(START), mistakeStart);
  assert.equal(aiMistakeRate(0), mistakeStart, 'con menos cartas que las iniciales no se pasa del máximo');
  assert.ok(Math.abs(aiMistakeRate(START + mistakeFadeCards / 2) - mistakeStart / 2) < 1e-12);
  assert.equal(aiMistakeRate(START + mistakeFadeCards), 0);
  assert.equal(aiMistakeRate(386), 0);
  assert.equal(aiMistakeRate(100000), 0);
  let before = Infinity;
  for (let cards = 0; cards <= 160; cards++) {
    const value = aiMistakeRate(cards);
    assert.ok(value >= 0 && value <= mistakeStart, `${cards} cartas`);
    assert.ok(value <= before + 1e-12, 'nunca sube al conseguir cartas');
    before = value;
  }
});

test('la IA que se equivoca: con 0 es la mejor jugada de siempre, con 1 juega siempre algo legal y variado', () => {
  const rng = seededRng(5);
  let different = 0;
  let states = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const state = createMatch({ rng: seededRng(seed) });
    assert.deepEqual(chooseMoveWithMistakes(state, 0, seededRng(seed)), chooseBestMove(state));
    const random = chooseMoveWithMistakes(state, 1, rng);
    const legal = getLegalMoves(state);
    if (legal.length === 0) {
      assert.equal(random, null, 'sin jugadas legales pasa');
      continue;
    }
    states++;
    assert.ok(legal.some(move => move.cardId === random.cardId && move.row === random.row && move.col === random.col), 'la jugada al azar siempre es legal');
    assert.equal(playCard(state, random.cardId, random.row, random.col).ok, true);
    const best = chooseBestMove(state);
    if (best === null || best.cardId !== random.cardId || best.row !== random.row || best.col !== random.col) different++;
  }
  assert.ok(different > states * 0.5, `la jugada al azar suele ser distinta de la mejor (${different}/${states})`);
});

test('la tasa de error se aplica con la frecuencia pedida', () => {
  let mistakes = 0;
  const total = 2000;
  const rng = seededRng(77);
  const state = createMatch({ rng: seededRng(3) });
  const best = chooseBestMove(state);
  const noise = new Set();
  for (let index = 0; index < total; index++) {
    const move = chooseMoveWithMistakes(state, 0.3, rng);
    if (move === null || best === null || move.cardId !== best.cardId || move.row !== best.row || move.col !== best.col) mistakes++;
    noise.add(move === null ? 'pass' : `${move.cardId}@${move.row},${move.col}`);
  }
  assert.ok(noise.size > 5, 'las jugadas al azar son variadas');
  assert.ok(mistakes / total > 0.2 && mistakes / total < 0.32, `jugadas distintas de la mejor: ${(mistakes / total * 100).toFixed(1)} %`);
});

test('al empezar, con la colección inicial, se puede ganar sin ser trivial (jugador normal y casual)', () => {
  const normal = rate({ owned: STARTER_COLLECTION, skill: 'mixed', deckKind: 'random' });
  const casual = rate({ owned: STARTER_COLLECTION, skill: 'casual', deckKind: 'random' });
  const expert = rate({ owned: STARTER_COLLECTION, skill: 'heuristic', deckKind: 'best' });
  assert.ok(normal > 0.3 && normal < 0.62, `jugador normal: ${normal}`);
  assert.ok(casual > 0.2 && casual < 0.5, `jugador casual: ${casual}`);
  assert.ok(expert > 0.5 && expert < 0.85, `jugador experto con su mejor mazo: ${expert}`);
  assert.ok(normal > casual, 'jugar mejor se nota');
  assert.ok(expert > normal, 'y armar el mazo también');
});

test('sin el error de la IA, el arranque sería demasiado duro: por eso existe', () => {
  const withMistakes = rate({ owned: STARTER_COLLECTION, skill: 'mixed', deckKind: 'random' });
  const without = rate({ owned: STARTER_COLLECTION, skill: 'mixed', deckKind: 'random', aiMistake: 0 });
  assert.ok(without < 0.35, `sin error gana solo ${without}`);
  assert.ok(withMistakes - without > 0.08, `con error ${withMistakes} frente a sin error ${without}`);
});

test('con toda la colección y su mejor mazo, el jugador experto sigue ganando casi siempre pero no siempre', () => {
  const value = rate({ owned: everything, skill: 'heuristic', deckKind: 'best' });
  assert.ok(value > 0.55 && value < 0.95, `con las 386 cartas: ${value}`);
  const casual = rate({ owned: everything, skill: 'casual', deckKind: 'random' });
  assert.ok(casual > 0.1 && casual < 0.6, `jugador casual con mazo aleatorio de las 386: ${casual}`);
});

test('progresión: no hay paredes, cada partida da una carta con frecuencia razonable y la victoria no se hunde', () => {
  const run = career({ skill: 'mixed', deckKind: 'best', seed: 1, totalGames: 150 });
  assert.ok(run.reached[30] !== undefined && run.reached[30] <= 60, `partidas hasta 30 cartas: ${run.reached[30]}`);
  assert.ok(run.reached[50] !== undefined && run.reached[50] <= 130, `partidas hasta 50 cartas: ${run.reached[50]}`);
  assert.ok(run.distinct >= 60, `cartas distintas tras 150 partidas: ${run.distinct}`);
  assert.equal(run.windows.length, 3);
  for (const window of run.windows) assert.ok(window > 0.3 && window < 0.92, `victorias en 50 partidas: ${window}`);
  const casual = career({ skill: 'casual', deckKind: 'random', seed: 2, totalGames: 150 });
  assert.ok(casual.reached[30] !== undefined && casual.reached[30] <= 80, `jugador casual, partidas hasta 30 cartas: ${casual.reached[30]}`);
  for (const window of casual.windows) assert.ok(window > 0.2, `jugador casual, victorias en 50 partidas: ${window}`);
});
