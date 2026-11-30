import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const elements = await import(new URL('../src/game/elements.ts', import.meta.url));
const preview = await import(new URL('../src/game/preview.ts', import.meta.url));
const ai = await import(new URL('../src/game/ai.ts', import.meta.url));
const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const { seededRng } = await import(new URL('../src/game/deck.ts', import.meta.url));

const { createGame, createMatch, playCard, pass, previewPlay, getLegalMoves, scoreBoard, effectivePower, cellPower } = engine;
const { TYPE_BEATS, TYPE_LABELS, beats, strongAgainst, weakAgainst, typeBreakdown, typeLabel, TYPE_ADVANTAGE_CAP, TYPE_AFFINITY_CAP } = elements;
const { getTacticalPreview } = preview;
const { chooseBestMove, evaluateMove } = ai;

const fixture = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8'));
const cards = fixture.map(pokemon.pokemonToCard);

const card = (id, type, power = 3, extra = {}) => ({ id, name: id, cost: 1, power, primaryType: type, influencePattern: [[0, 1]], ...extra });
const placed = (owner, c, bonus) => ({ owner, pawns: 0, card: c, ...(bonus === undefined ? {} : { bonus }) });
const pawns = (owner, n) => ({ owner, pawns: n, card: null });

function scenario(cells, hands = { P1: [], AI: [] }, firstPlayer = 'P1') {
  const state = createGame({ hands, firstPlayer });
  const board = state.board.map((row) => row.slice());
  for (const [row, col, cell] of cells) board[row][col] = cell;
  return { ...state, board };
}

test('la tabla de tipos cubre los 18 tipos y es coherente con los juegos', () => {
  const all = Object.keys(TYPE_BEATS);
  assert.equal(all.length, 18);
  assert.deepEqual([...all].sort(), Object.keys(TYPE_LABELS).sort(), 'todos los tipos tienen nombre en español');
  for (const [attacker, victims] of Object.entries(TYPE_BEATS)) for (const victim of victims) assert.ok(all.includes(victim), `${attacker} -> ${victim} es un tipo desconocido`);
  const pairs = [['water', 'fire'], ['fire', 'grass'], ['grass', 'water'], ['electric', 'water'], ['electric', 'flying'], ['ground', 'electric'], ['rock', 'flying'], ['rock', 'fire'], ['fighting', 'normal'], ['psychic', 'fighting'], ['psychic', 'poison'], ['bug', 'psychic'], ['ghost', 'psychic'], ['ice', 'dragon'], ['poison', 'grass'], ['fairy', 'dragon'], ['steel', 'ice'], ['steel', 'fairy'], ['steel', 'rock'], ['fire', 'steel'], ['ground', 'steel'], ['fighting', 'steel'], ['fighting', 'dark'], ['dark', 'psychic'], ['dark', 'ghost'], ['bug', 'dark'], ['fairy', 'dark']];
  for (const [a, d] of pairs) assert.equal(beats(a, d), true, `${a} debería ganar a ${d}`);
  for (const [a, d] of pairs) assert.equal(beats(d, a), false, `${d} no debería ganar a ${a} (la ventaja no es mutua)`);
  assert.deepEqual(strongAgainst('normal'), [], 'normal no gana a nadie');
  assert.ok(weakAgainst('normal').includes('fighting') && weakAgainst('normal').length === 1);
  assert.equal(beats('ghost', 'ghost'), false, 'fantasma contra fantasma se anula');
  assert.equal(beats('dragon', 'dragon'), false, 'dragón contra dragón se anula');
  assert.equal(beats('fire', 'fire'), false);
  assert.equal(beats(undefined, 'fire'), false);
  assert.equal(beats('fire', undefined), false);
  assert.equal(beats('fire', 'desconocido'), false);
  assert.deepEqual(strongAgainst('fire').sort(), ['bug', 'grass', 'ice', 'steel']);
  assert.deepEqual(strongAgainst('steel').sort(), ['fairy', 'ice', 'rock']);
  assert.deepEqual(strongAgainst('dark').sort(), ['ghost', 'psychic']);
  assert.deepEqual(weakAgainst('steel').sort(), ['fighting', 'fire', 'ground']);
  assert.deepEqual(weakAgainst('dark').sort(), ['bug', 'fairy', 'fighting']);
  assert.deepEqual(weakAgainst('fire').sort(), ['ground', 'rock', 'water']);
  assert.deepEqual([typeLabel('water'), typeLabel('fire'), typeLabel(undefined), typeLabel('x')], ['Agua', 'Fuego', '', 'x']);
  assert.deepEqual([typeLabel('steel'), typeLabel('dark')], ['Acero', 'Siniestro']);
});

test('los 386 Pokémon tienen un tipo que existe en la tabla y todos pueden ganar o perder frente a algo', () => {
  assert.ok(cards.every((c) => typeof c.primaryType === 'string' && c.primaryType in TYPE_BEATS), 'todos los tipos principales están en la tabla');
  const used = new Set(cards.map((c) => c.primaryType));
  assert.equal(used.size, 17, 'tipos principales distintos: ' + used.size);
  assert.equal(used.has('flying'), false, 'volador solo aparece como tipo secundario en estas tres generaciones');
  assert.ok(used.has('steel') && used.has('dark'), 'Acero y Siniestro sí son tipos principales');
  for (const type of used) assert.ok(strongAgainst(type).length > 0 || weakAgainst(type).length > 0, type + ' no interactúa con nadie');
});

test('ventaja de tipo: +1 por cada rival de la fila al que se gana y −1 por cada rival que gana, solo en la misma fila', () => {
  const board = scenario([
    [0, 1, placed('P1', card('agua', 'water'))], [0, 3, placed('AI', card('fuego', 'fire'))],
    [1, 1, placed('P1', card('agua2', 'water'))], [1, 3, placed('AI', card('planta', 'grass'))], [1, 4, placed('AI', card('electrico', 'electric'))],
    [2, 1, placed('P1', card('agua3', 'water'))], [0, 4, placed('AI', card('normal', 'normal'))],
  ]).board;
  const water = typeBreakdown(board, 0, 1);
  assert.deepEqual([water.advantage.length, water.disadvantage.length, water.allies.length, water.delta], [1, 0, 0, 1], 'agua gana a fuego y es neutra con normal');
  assert.deepEqual(water.advantage, [{ row: 0, col: 3 }]);
  const fire = typeBreakdown(board, 0, 3);
  assert.deepEqual([fire.advantage.length, fire.disadvantage.length, fire.delta], [0, 1, -1], 'fuego pierde contra agua');
  assert.equal(typeBreakdown(board, 0, 4).delta, 0, 'normal no gana ni pierde frente a agua o fuego');
  const water2 = typeBreakdown(board, 1, 1);
  assert.deepEqual([water2.advantage.length, water2.disadvantage.length, water2.delta], [0, 2, -2], 'agua pierde contra planta y contra eléctrico');
  assert.equal(typeBreakdown(board, 2, 1).delta, 0, 'sola en su fila: sin efecto, y las demás filas no la afectan');
  assert.deepEqual(typeBreakdown(board, 1, 0), { advantage: [], disadvantage: [], allies: [], delta: 0 }, 'casilla vacía');
});

test('electricidad gana a agua y planta gana a agua: el agua acumula desventajas hasta el máximo', () => {
  const board = scenario([
    [0, 1, placed('P1', card('agua', 'water'))],
    [0, 2, placed('AI', card('planta', 'grass'))], [0, 3, placed('AI', card('electrico', 'electric'))], [0, 4, placed('AI', card('otro-electrico', 'electric'))],
  ]).board;
  const water = typeBreakdown(board, 0, 1);
  assert.equal(water.disadvantage.length, 3);
  assert.equal(water.delta, -TYPE_ADVANTAGE_CAP, 'la desventaja se limita a −2');
  assert.equal(effectivePower(board, 0, 1), 1, '3 − 2');
});

test('afinidad: +1 por cada otra aliada del mismo tipo de la fila, hasta 2, y no cuenta a las rivales', () => {
  const board = scenario([
    [0, 0, placed('P1', card('f1', 'fire'))], [0, 1, placed('P1', card('f2', 'fire'))], [0, 2, placed('P1', card('f3', 'fire'))], [0, 3, placed('P1', card('f4', 'fire'))],
    [1, 0, placed('P1', card('g1', 'ground'))], [1, 1, placed('AI', card('g2', 'ground'))], [1, 2, placed('P1', card('g3', 'ground'))],
  ]).board;
  assert.equal(typeBreakdown(board, 0, 0).allies.length, 3);
  assert.equal(typeBreakdown(board, 0, 0).delta, TYPE_AFFINITY_CAP, 'máximo +2');
  assert.deepEqual([typeBreakdown(board, 1, 0).allies.length, typeBreakdown(board, 1, 0).delta], [1, 1], 'una rival del mismo tipo no es afinidad');
  assert.deepEqual([typeBreakdown(board, 1, 1).allies.length, typeBreakdown(board, 1, 1).delta], [0, 0], 'la rival está sola');
});

test('ventaja, desventaja y afinidad se suman; las cartas sin tipo y los empates mutuos no cuentan', () => {
  const board = scenario([
    [0, 0, placed('P1', card('fuego-a', 'fire'))], [0, 1, placed('P1', card('fuego-b', 'fire'))], [0, 2, placed('AI', card('planta', 'grass'))], [0, 3, placed('AI', card('hielo', 'ice'))], [0, 4, placed('AI', card('agua', 'water'))],
    [1, 0, placed('P1', card('fantasma-a', 'ghost'))], [1, 4, placed('AI', card('fantasma-b', 'ghost'))],
    [2, 0, placed('P1', { id: 'sin-tipo', name: 'sin-tipo', cost: 1, power: 3, influencePattern: [[0, 1]] })], [2, 1, placed('AI', card('fuego-c', 'fire'))],
  ]).board;
  const fire = typeBreakdown(board, 0, 0);
  assert.deepEqual([fire.advantage.length, fire.disadvantage.length, fire.allies.length], [2, 1, 1]);
  assert.equal(fire.delta, 2 - 1 + 1, 'gana a planta y hielo, pierde contra agua y tiene una aliada de fuego');
  assert.deepEqual([typeBreakdown(board, 1, 0).delta, typeBreakdown(board, 1, 4).delta], [0, 0], 'fantasma contra fantasma se anula');
  assert.equal(typeBreakdown(board, 2, 0).delta, 0, 'una carta sin tipo no cambia');
  assert.equal(typeBreakdown(board, 2, 1).delta, 0, 'y los rivales sin tipo contrario tampoco la cambian a ella');
});

test('el poder efectivo es base + habilidad + tipo y nunca baja de 0; los tipos no destruyen cartas', () => {
  const board = scenario([
    [0, 0, placed('P1', card('debil', 'water', 1))],
    [0, 1, placed('AI', card('e1', 'electric', 2))], [0, 2, placed('AI', card('e2', 'grass', 2))], [0, 3, placed('AI', card('e3', 'electric', 2))],
    [1, 0, placed('P1', card('buffeada', 'fire', 4), 2)], [1, 1, placed('AI', card('planta', 'grass', 3))],
  ]).board;
  assert.equal(effectivePower(board, 0, 0), 0, '1 − 2 = −1 se queda en 0');
  assert.equal(cellPower(board[0][0]), 1, 'cellPower (base + habilidad) no incluye los tipos');
  assert.equal(effectivePower(board, 1, 0), 4 + 2 + 1, 'fuego 4 + habilidad 2 + ventaja sobre planta 1');
  assert.equal(effectivePower(board, 1, 1), 3 - 1, 'planta pierde contra fuego');
  assert.equal(effectivePower(board, 2, 2), 0, 'casilla sin carta');
  const row0 = scoreBoard(board).rows[0];
  assert.deepEqual([row0.P1, row0.AI], [0, 4 + 3 + 4], 'eléctricas 2 +1 (ventaja sobre agua) +1 (afinidad entre ellas) = 4 cada una; planta 2 +1 (ventaja sobre agua) = 3');
});

test('scoreBoard puntúa con tipos: una fila se decide por el poder efectivo', () => {
  const board = scenario([[0, 0, placed('P1', card('agua', 'water', 3))], [0, 4, placed('AI', card('fuego', 'fire', 3))], [1, 0, placed('P1', card('normal-a', 'normal', 3))], [1, 4, placed('AI', card('normal-b', 'normal', 3))]]).board;
  const score = scoreBoard(board);
  assert.deepEqual([score.rows[0].P1, score.rows[0].AI, score.rows[0].winner, score.rows[0].points], [4, 2, 'P1', 4], '3 + 1 contra 3 − 1: gana el agua');
  assert.deepEqual([score.rows[1].P1, score.rows[1].AI, score.rows[1].winner], [3, 3, null], 'sin ventajas, el mismo empate de siempre');
  assert.deepEqual(score.totals, { P1: 4, AI: 0 });
  const withoutTypes = scenario([[0, 0, placed('P1', { ...card('a', 'water', 3), primaryType: undefined })], [0, 4, placed('AI', { ...card('b', 'fire', 3), primaryType: undefined })]]).board;
  assert.equal(scoreBoard(withoutTypes).rows[0].winner, null, 'sin tipo, el empate se mantiene');
});

test('el efecto de tipo desaparece si la carta que lo causaba se destruye o se retira', () => {
  const hand = [card('mago', 'psychic', 2, { cost: 1, influencePattern: [[0, 1]], ability: { type: 'DEBUFF_ENEMIES', value: 2 } })];
  const state = scenario([[0, 0, pawns('P1', 1)], [0, 1, placed('AI', card('fuego', 'fire', 2))], [0, 2, placed('P1', card('agua', 'water', 3))]], { P1: hand, AI: [] });
  assert.equal(typeBreakdown(state.board, 0, 2).delta, 1, 'el agua gana al fuego');
  const result = playCard(state, 'mago', 0, 0);
  assert.equal(result.ok, true);
  assert.equal(result.state.board[0][1].card, null, 'el fuego (poder 2) se destruye con el debuff de 2');
  assert.equal(typeBreakdown(result.state.board, 0, 2).delta, 0, 'sin el fuego, el agua ya no tiene ventaja');
  assert.equal(effectivePower(result.state.board, 0, 2), 3);
});

test('previewPlay y playCard coinciden con los tipos, y getTacticalPreview anuncia los cambios y la nota', () => {
  const hand = [card('agua', 'water', 3)];
  const state = scenario([[0, 0, pawns('P1', 1)], [0, 2, placed('P1', card('agua-aliada', 'water', 2))], [0, 3, placed('AI', card('fuego', 'fire', 3))], [0, 4, placed('AI', card('tierra', 'ground', 2))]], { P1: hand, AI: [] });
  assert.equal(typeBreakdown(state.board, 0, 2).delta, 2, 'antes: el agua aliada ya gana a fuego y a tierra');
  const p = getTacticalPreview(state, 'agua', 0, 0);
  const real = playCard(state, 'agua', 0, 0);
  assert.ok(p !== null && real.ok);
  assert.deepEqual(Object.fromEntries([...p.typeShifts].map(([key, shift]) => [key, [shift.before, shift.after, shift.name]])), {
    '0,0': [0, 3, 'agua'],
    '0,2': [2, 3, 'agua-aliada'],
    '0,3': [-1, -2, 'fuego'],
    '0,4': [-1, -2, 'tierra'],
  });
  for (const [key, shift] of p.typeShifts) {
    const [row, col] = key.split(',').map(Number);
    assert.equal(typeBreakdown(real.state.board, row, col).delta, shift.after, key);
  }
  assert.equal(p.typeNote, 'Tipo Agua: gana a fuego y tierra (+2), afinidad con agua-aliada (+1) → +3 de poder en esta fila.');
  assert.equal(previewPlay(state, 'agua', 0, 0).ok, true);
  const neutral = getTacticalPreview(scenario([[0, 0, pawns('P1', 1)], [0, 3, placed('AI', card('normal', 'normal'))]], { P1: [card('normal-propia', 'normal')], AI: [] }), 'normal-propia', 0, 0);
  assert.equal(neutral.typeNote, null, 'normal contra normal: no pasa nada con los tipos');
  assert.equal(neutral.typeShifts.size, 0);
  const sinTipo = getTacticalPreview(scenario([[0, 0, pawns('P1', 1)]], { P1: [{ ...card('x', 'water'), primaryType: undefined }], AI: [] }), 'x', 0, 0);
  assert.equal(sinTipo.typeNote, null);
  assert.equal(sinTipo.typeShifts.size, 0);
  assert.equal(getTacticalPreview(state, 'agua', 1, 4), null, 'jugada ilegal');
});

test('la IA elige la carta y la fila que aprovechan los tipos', () => {
  const water = card('agua', 'water', 3);
  const normal = card('normal', 'normal', 3);
  const state = scenario(
    [[0, 4, pawns('AI', 1)], [1, 4, pawns('AI', 1)], [2, 4, pawns('AI', 1)], [0, 3, placed('P1', card('fuego-rival', 'fire', 3))], [1, 3, placed('P1', card('normal-rival', 'normal', 3))], [2, 3, placed('P1', card('normal-rival-2', 'normal', 3))]],
    { P1: [], AI: [normal, water] },
    'AI',
  );
  const best = chooseBestMove(state);
  assert.deepEqual(best, { cardId: 'agua', row: 0, col: 4 }, 'agua en la fila del fuego rival: +1 para ella y −1 para él');
  const withWater = evaluateMove(state, { cardId: 'agua', row: 0, col: 4 });
  const withNormal = evaluateMove(state, { cardId: 'normal', row: 0, col: 4 });
  assert.ok(withWater.score > withNormal.score, `${withWater.score} frente a ${withNormal.score}`);
  assert.ok(withWater.breakdown.netPower >= withNormal.breakdown.netPower + 2, 'el poder neto incluye el doble efecto de tipo');
});

test('con mazos Pokémon reales las partidas se juegan enteras y el marcador siempre cuadra con el poder efectivo', () => {
  let typed = 0, played = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rng = seededRng(seed);
    let state = createMatch({ rng, decks: { P1: pokemon.buildPokemonDeck(cards, rng), AI: pokemon.buildPokemonDeck(cards, rng) } });
    let guard = 0;
    while (state.status === 'playing') {
      assert.ok(++guard < 90);
      const move = state.current === 'AI' ? chooseBestMove(state) : (() => { const m = getLegalMoves(state); return m.length && rng() > 0.1 ? m[Math.floor(rng() * m.length)] : null; })();
      const result = move ? playCard(state, move.cardId, move.row, move.col) : pass(state);
      assert.equal(result.ok, true);
      state = result.state;
      if (move) played++;
      const totals = { P1: 0, AI: 0 };
      state.board.forEach((cells, row) => {
        const rowPower = { P1: 0, AI: 0 };
        cells.forEach((cell, col) => {
          if (!cell.card) return;
          const power = effectivePower(state.board, row, col);
          assert.ok(power >= 0 && Number.isInteger(power));
          rowPower[cell.owner] += power;
          if (typeBreakdown(state.board, row, col).delta !== 0) typed++;
        });
        if (rowPower.P1 > rowPower.AI) totals.P1 += rowPower.P1; else if (rowPower.AI > rowPower.P1) totals.AI += rowPower.AI;
      });
      assert.deepEqual(scoreBoard(state.board).totals, totals);
    }
  }
  assert.ok(played > 60 * 6, 'se jugaron cartas: ' + played);
  assert.ok(typed > 100, 'los tipos aparecieron en las partidas: ' + typed);
});

test('con tipos la IA sigue ganando con claridad a un jugador aleatorio y enfrentada a sí misma queda equilibrada', () => {
  const run = (humanPolicy, games) => {
    const wins = { P1: 0, AI: 0, draw: 0 };
    for (let g = 0; g < games; g++) {
      const rng = seededRng(g + 900);
      let state = createMatch({ rng, firstPlayer: g % 2 ? 'AI' : 'P1', decks: { P1: pokemon.buildPokemonDeck(cards, rng), AI: pokemon.buildPokemonDeck(cards, rng) } });
      while (state.status === 'playing') {
        const move = state.current === 'AI' ? chooseBestMove(state) : humanPolicy(state, rng);
        state = (move ? playCard(state, move.cardId, move.row, move.col) : pass(state)).state;
      }
      const totals = scoreBoard(state.board).totals;
      wins[totals.P1 > totals.AI ? 'P1' : totals.AI > totals.P1 ? 'AI' : 'draw']++;
    }
    return wins;
  };
  const vsRandom = run((state, rng) => { const m = getLegalMoves(state); return m.length === 0 || rng() < 0.1 ? null : m[Math.floor(rng() * m.length)]; }, 250);
  assert.ok(vsRandom.AI / 250 >= 0.75, 'IA contra aleatorio: ' + JSON.stringify(vsRandom));
  const mirror = run((state) => chooseBestMove(state), 250);
  assert.ok(mirror.AI / 250 > 0.4 && mirror.AI / 250 < 0.6, 'espejo equilibrado: ' + JSON.stringify(mirror));
});
