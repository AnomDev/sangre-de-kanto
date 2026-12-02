import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const engine = await import(new URL('../src/game/gameEngine.ts', import.meta.url));
const pokemon = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const { EVOLUTIONS } = await import(new URL('../src/game/evolution.ts', import.meta.url));
const { PATTERN_OVERRIDES } = await import(new URL('../src/game/patterns.ts', import.meta.url));
const { validateCard } = await import(new URL('../src/game/cards.ts', import.meta.url));
const { evaluateMoves, chooseBestMove } = await import(new URL('../src/game/ai.ts', import.meta.url));
const { getTacticalPreview } = await import(new URL('../src/game/preview.ts', import.meta.url));
const { encodeCard, decodeCard } = await import(new URL('../src/online/syncCodec.ts', import.meta.url));
const { needsCopyChoice } = await import(new URL('../src/hooks/useCopyPicker.ts', import.meta.url));
const { ABILITY_TYPES } = await import(new URL('../src/game/types.ts', import.meta.url));
const text = await import(new URL('../src/components/abilityText.ts', import.meta.url));

const { createGame, playCard, previewPlay, cellPower, getLegalMoves, getPlacementError, getCopyTargets } = engine;

const fixture = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8'));
const cards = fixture.map(pokemon.pokemonToCard);
const byId = id => cards[id - 1];

const card = (id, cost, power, influencePattern, ability, extra = {}) => ({ id, name: id, cost, power, influencePattern, ...(ability ? { ability } : {}), ...extra });
const placed = (owner, c, bonus) => ({ owner, pawns: 0, card: c, ...(bonus === undefined ? {} : { bonus }) });
const plain = (id, power) => card(id, 1, power, [[0, 1]]);

function scenario({ hand, cells = [], player = 'P1' }) {
  const state = createGame({ hands: { P1: player === 'P1' ? hand : [], AI: player === 'AI' ? hand : [] }, firstPlayer: player });
  const board = state.board.map(row => row.slice());
  for (const [row, col, cell] of cells) board[row][col] = cell;
  return { ...state, board };
}

test('ROW_BLAST resta poder a todas las cartas rivales de su fila, esté donde esté, y no toca a las aliadas ni a otras filas', () => {
  const lanzallamas = card('llamas', 1, 4, [[0, 1]], { type: 'ROW_BLAST', value: 2 });
  const state = scenario({
    hand: [lanzallamas],
    cells: [[1, 2, placed('AI', plain('cerca', 5))], [1, 4, placed('AI', plain('lejos', 2))], [1, 3, placed('P1', plain('aliada', 3))], [0, 2, placed('AI', plain('otra-fila', 5))]],
  });
  const result = playCard(state, 'llamas', 1, 0);
  assert.equal(result.ok, true);
  const board = result.state.board;
  assert.equal(cellPower(board[1][2]), 3);
  assert.deepEqual(board[1][4], { owner: 'AI', pawns: 1, card: null }, 'la de poder 2 llega a 0 y se destruye');
  assert.equal(cellPower(board[1][3]), 3, 'la aliada no cambia');
  assert.equal(cellPower(board[0][2]), 5, 'otra fila no cambia');
  assert.deepEqual(result.powerChanges.map(change => [change.kind, change.col]), [['debuff', 2], ['destroy', 4]]);
});

test('GLOBAL_BUFF sube a todas tus demás cartas del tablero y GLOBAL_DEBUFF baja a todas las rivales, de cualquier fila', () => {
  const himno = card('himno', 1, 2, [[0, 1]], { type: 'GLOBAL_BUFF', value: 2 });
  const buffed = playCard(scenario({ hand: [himno], cells: [[0, 1, placed('P1', plain('a', 3))], [2, 3, placed('P1', plain('b', 1))], [1, 3, placed('AI', plain('rival', 4))]] }), 'himno', 1, 0);
  assert.deepEqual([buffed.state.board[0][1], buffed.state.board[2][3], buffed.state.board[1][3]].map(cellPower), [5, 3, 4], 'las dos aliadas suben 2 y la rival no');
  assert.equal(cellPower(buffed.state.board[1][0]), 2, 'ella misma no');
  assert.equal(buffed.powerChanges.every(change => change.kind === 'buff' && change.owner === 'P1'), true);
  assert.equal(buffed.powerChanges.length, 2, 'ni ella misma ni la rival');

  const calamidad = card('calamidad', 1, 2, [[0, 1]], { type: 'GLOBAL_DEBUFF', value: 2 });
  const cursed = playCard(scenario({ hand: [calamidad], cells: [[0, 4, placed('AI', plain('x', 5))], [2, 4, placed('AI', plain('y', 2))], [1, 2, placed('P1', plain('amiga', 3))]] }), 'calamidad', 1, 0);
  assert.equal(cellPower(cursed.state.board[0][4]), 3);
  assert.deepEqual(cursed.state.board[2][4], { owner: 'AI', pawns: 1, card: null }, 'la de poder 2 se destruye');
  assert.equal(cellPower(cursed.state.board[1][2]), 3, 'la aliada no cambia');
});

test('SMITE cae sobre la carta rival más fuerte de todo el tablero (si empatan, la de su fila) y destruye si la deja a 0', () => {
  const rayo = card('rayo', 1, 4, [[0, 1]], { type: 'SMITE', value: 3 });
  const hit = playCard(scenario({ hand: [rayo], cells: [[0, 4, placed('AI', plain('fuerte', 5))], [2, 4, placed('AI', plain('media', 4))], [1, 3, placed('P1', plain('aliada', 8))]] }), 'rayo', 1, 0);
  assert.deepEqual(hit.powerChanges.map(change => [change.row, change.col, change.kind, change.after]), [[0, 4, 'debuff', 2]], 'no toca a la aliada aunque sea más fuerte');

  const tie = playCard(scenario({ hand: [rayo], cells: [[0, 4, placed('AI', plain('arriba', 5))], [1, 4, placed('AI', plain('misma-fila', 5))], [2, 4, placed('AI', plain('abajo', 5))]] }), 'rayo', 1, 0);
  assert.deepEqual(tie.powerChanges.map(change => [change.row, change.col]), [[1, 4]], 'en un empate elige la de su fila');

  const kill = playCard(scenario({ hand: [rayo], cells: [[2, 4, placed('AI', plain('debil', 3))]] }), 'rayo', 1, 0);
  assert.equal(kill.powerChanges[0].kind, 'destroy');
  assert.deepEqual(kill.state.board[2][4], { owner: 'AI', pawns: 1, card: null });

  const none = playCard(scenario({ hand: [rayo] }), 'rayo', 1, 0);
  assert.deepEqual(none.powerChanges, [], 'sin rivales no hace nada');
});

test('DRAIN quita poder a la rival más fuerte y se lo suma a sí misma; sin rivales no gana nada', () => {
  const drenaje = card('drenaje', 1, 3, [[0, 1]], { type: 'DRAIN', value: 2 });
  const result = playCard(scenario({ hand: [drenaje], cells: [[0, 3, placed('AI', plain('victima', 6))]] }), 'drenaje', 1, 0);
  assert.equal(cellPower(result.state.board[0][3]), 4);
  assert.equal(cellPower(result.state.board[1][0]), 5);
  assert.deepEqual(result.powerChanges.map(change => [change.kind, change.row, change.col, change.delta]), [['debuff', 0, 3, -2], ['buff', 1, 0, 2]]);
  const none = playCard(scenario({ hand: [drenaje] }), 'drenaje', 1, 0);
  assert.equal(cellPower(none.state.board[1][0]), 3);
  const kill = playCard(scenario({ hand: [drenaje], cells: [[0, 3, placed('AI', plain('debil', 2))]] }), 'drenaje', 1, 0);
  assert.equal(kill.powerChanges[0].kind, 'destroy');
  assert.equal(cellPower(kill.state.board[1][0]), 5, 'drena aunque la mate');
});

test('SELF_SURGE gana poder por cada otra carta propia en el tablero y no cuenta las rivales', () => {
  const furia = card('furia', 1, 2, [[0, 1]], { type: 'SELF_SURGE', value: 2 });
  const state = scenario({ hand: [furia], cells: [[0, 1, placed('P1', plain('a', 1))], [2, 1, placed('P1', plain('b', 1))], [0, 4, placed('AI', plain('c', 1))]] });
  const result = playCard(state, 'furia', 1, 0);
  assert.equal(cellPower(result.state.board[1][0]), 6, '2 + 2 aliadas x 2');
  assert.equal(cellPower(result.state.board[0][1]), 1, 'las demás no cambian');
  const alone = playCard(scenario({ hand: [furia] }), 'furia', 1, 0);
  assert.deepEqual(alone.powerChanges, []);
});

test('las habilidades nuevas también funcionan para la IA (el patrón se espeja, la fila y el tablero no)', () => {
  const lanzallamas = card('llamas', 1, 4, [[0, 1]], { type: 'ROW_BLAST', value: 2 });
  const state = scenario({ hand: [lanzallamas], player: 'AI', cells: [[1, 0, placed('P1', plain('rival', 5))], [1, 3, placed('AI', plain('amiga', 3))]] });
  const result = playCard(state, 'llamas', 1, 4);
  assert.equal(cellPower(result.state.board[1][0]), 3);
  assert.equal(cellPower(result.state.board[1][3]), 3);
});

test('Ditto se transforma en la carta elegida del tablero (propia o rival): nombre «Original (Ditto)», tipo, área y habilidad del original, con 1 menos de poder', () => {
  const ditto = byId(132);
  assert.deepEqual(ditto.ability, { type: 'TRANSFORM', value: 1 });
  const rival = card('rival', 3, 6, [[0, 1], [1, 1]], { type: 'ROW_COMMANDER', value: 2 }, { primaryType: 'fire' });
  const state = scenario({ hand: [ditto], cells: [[0, 4, placed('AI', rival)], [2, 3, placed('P1', plain('aliada', 3))]] });
  const result = playCard(state, '132', 0, 0, { row: 0, col: 4 });
  assert.equal(result.ok, true);
  const copy = result.state.board[0][0].card;
  assert.equal(copy.id, '132');
  assert.equal(copy.name, 'rival (Ditto)');
  assert.equal(copy.copyOf, 'rival');
  assert.equal(copy.primaryType, 'fire');
  assert.equal(copy.cost, ditto.cost);
  assert.equal(copy.power, 5);
  assert.deepEqual(copy.influencePattern, rival.influencePattern);
  assert.deepEqual(copy.ability, rival.ability);
  assert.equal(copy.imageUrl, undefined, 'una carta de prueba sin número de Pokédex no tiene ilustración que copiar');
  assert.equal(copy.copyId, undefined);
  assert.equal(result.state.board[0][4].card, rival, 'la carta original no cambia');
  assert.equal(result.state.board[1][1].owner, 'P1', 'expande con el área copiada');
  assert.equal(result.state.hands.P1.length, 0);
  assert.deepEqual(validateCard(copy), []);
});

test('la copia de Ditto muestra la ilustración y el número del Pokémon original, y conserva la identidad de Ditto', () => {
  const ditto = byId(132);
  const victreebel = byId(71);
  const result = playCard(scenario({ hand: [ditto], cells: [[0, 4, placed('AI', victreebel)]] }), '132', 1, 0, { row: 0, col: 4 });
  const copy = result.state.board[1][0].card;
  assert.equal(copy.name, 'Victreebel (Ditto)');
  assert.equal(copy.id, '132', 'sigue siendo Ditto para el motor');
  assert.equal(copy.copyOf, 'Victreebel');
  assert.equal(copy.copyId, '71');
  assert.equal(copy.imageUrl, victreebel.imageUrl, 'se pinta con el arte de Victreebel');
  assert.match(copy.imageUrl, /\/71\.png$/);
  assert.equal(copy.cost, ditto.cost, 'conserva el coste de Ditto');
  assert.deepEqual(validateCard(copy), []);
});

test('Ditto copia también la habilidad al jugarse: una copia de un ROW_BLAST golpea a la fila rival', () => {
  const ditto = byId(132);
  const charizard = byId(6);
  const state = scenario({ hand: [ditto], cells: [[1, 4, placed('AI', plain('rival', 5))], [2, 4, placed('AI', charizard)]] });
  const result = playCard(state, '132', 1, 0, { row: 2, col: 4 });
  assert.equal(cellPower(result.state.board[1][4]), 3);
  assert.equal(result.state.board[1][0].card.name, 'Charizard (Ditto)');
  assert.equal(result.state.board[1][0].card.power, charizard.power - 1);
});

test('Ditto sin carta elegida se juega como Ditto, y copiar una copia conserva el nombre del original', () => {
  const ditto = byId(132);
  const plainPlay = playCard(scenario({ hand: [ditto], cells: [[0, 4, placed('AI', plain('rival', 5))]] }), '132', 1, 0);
  assert.equal(plainPlay.state.board[1][0].card.name, 'Ditto');
  assert.equal(plainPlay.state.board[1][0].card.copyOf, undefined);
  const first = playCard(scenario({ hand: [ditto], cells: [[0, 4, placed('AI', byId(25))]] }), '132', 1, 0, { row: 0, col: 4 });
  const second = playCard(
    scenario({ hand: [{ ...ditto, id: '132#2' }], cells: [[1, 0, first.state.board[1][0]]] }),
    '132#2', 2, 0, { row: 1, col: 0 },
  );
  assert.equal(second.state.board[2][0].card.copyOf, 'Pikachu');
  assert.equal(second.state.board[2][0].card.name, 'Pikachu (Ditto)');
  assert.equal(second.state.board[2][0].card.copyId, '25', 'copiar una copia sigue enseñando el arte del Pokémon original');
});

test('la copia de Ditto es una jugada legal solo si apunta a una carta del tablero y solo con Ditto', () => {
  const ditto = byId(132);
  const other = card('otra', 1, 2, [[0, 1]]);
  const state = scenario({ hand: [ditto, other], cells: [[0, 4, placed('AI', plain('rival', 5))]] });
  assert.equal(getPlacementError(state, '132', 1, 0, { row: 0, col: 4 }), null);
  assert.equal(getPlacementError(state, '132', 1, 0, { row: 1, col: 4 }), 'INVALID_COPY', 'casilla sin carta');
  assert.equal(getPlacementError(state, '132', 1, 0, { row: 9, col: 9 }), 'INVALID_COPY', 'fuera del tablero');
  assert.equal(getPlacementError(state, 'otra', 1, 0, { row: 0, col: 4 }), 'INVALID_COPY', 'solo Ditto copia');
  assert.equal(playCard(state, '132', 1, 0, { row: 1, col: 4 }).ok, false);
  assert.equal(previewPlay(state, '132', 1, 0, { row: 1, col: 4 }).ok, false);
  assert.deepEqual(getCopyTargets(state.board), [{ row: 0, col: 4 }]);
});

test('getLegalMoves ofrece cada jugada de Ditto sin copia y con cada carta del tablero; la IA puede elegirlas', () => {
  const ditto = byId(132);
  const state = scenario({ hand: [ditto], cells: [[0, 4, placed('AI', byId(150))], [2, 4, placed('AI', plain('x', 1))]] });
  const moves = getLegalMoves(state).filter(move => move.row === 1 && move.col === 0);
  assert.equal(moves.length, 3);
  assert.deepEqual(moves.map(move => move.copy ?? null), [null, { row: 0, col: 4 }, { row: 2, col: 4 }]);
  const evaluations = evaluateMoves(state);
  assert.ok(evaluations.some(evaluation => evaluation.move.copy !== undefined));
  const best = chooseBestMove({ ...state, current: 'P1' });
  assert.ok(best !== null);
  assert.equal(playCard(state, best.cardId, best.row, best.col, best.copy).ok, true);
});

test('con el tablero vacío Ditto solo tiene la jugada normal, y needsCopyChoice avisa cuando hay que elegir', () => {
  const ditto = byId(132);
  const empty = scenario({ hand: [ditto] });
  assert.equal(getLegalMoves(empty).every(move => move.copy === undefined), true);
  assert.equal(needsCopyChoice(empty, '132', 1, 0), false);
  const busy = scenario({ hand: [ditto, plain('x', 1)], cells: [[0, 4, placed('AI', plain('rival', 3))]] });
  assert.equal(needsCopyChoice(busy, '132', 1, 0), true);
  assert.equal(needsCopyChoice(busy, 'x', 1, 0), false, 'solo Ditto');
  assert.equal(needsCopyChoice(busy, '132', 0, 4), false, 'casilla ocupada: la jugada no es legal');
});

test('la vista previa de Ditto muestra la carta en la que se transforma y sus efectos', () => {
  const ditto = byId(132);
  const lanzallamas = card('llamas', 3, 4, [[0, 1]], { type: 'ROW_BLAST', value: 2 }, { primaryType: 'fire' });
  const state = scenario({ hand: [ditto], cells: [[1, 4, placed('AI', plain('rival', 5))], [0, 4, placed('AI', lanzallamas)]] });
  const preview = getTacticalPreview(state, '132', 1, 0, { row: 0, col: 4 });
  assert.equal(preview.placed.name, 'llamas (Ditto)');
  assert.equal(preview.effects.get('1,4').kind, 'debuff');
  assert.equal(getTacticalPreview(state, '132', 1, 0).placed.name, 'Ditto');
});

test('cada evolución final de una línea de tres etapas (sin contar al bebé) tiene una habilidad a medida, (las de siempre quedan para el resto)', async () => {
  const { BABY_NUMBERS } = await import(new URL('../src/game/pokedexData.ts', import.meta.url));
  const baby = new Set(BABY_NUMBERS);
  const parentOf = new Map(Object.entries(EVOLUTIONS).flatMap(([from, list]) => list.map(to => [to, Number(from)])));
  const stage = id => { let steps = 0; for (let current = parentOf.get(id); current !== undefined; current = parentOf.get(current)) if (!baby.has(current)) steps++; return steps; };
  const finals = Array.from({ length: 386 }, (_, index) => index + 1).filter(id => stage(id) >= 2 && EVOLUTIONS[id] === undefined);
  assert.deepEqual([...finals].sort((a, b) => a - b), [3, 6, 9, 12, 15, 18, 31, 34, 45, 62, 65, 68, 71, 76, 94, 149, 154, 157, 160, 169, 181, 182, 186, 189, 230, 248, 254, 257, 260, 267, 269, 272, 275, 282, 289, 295, 306, 330, 365, 373, 376]);
  for (const id of [26, 36, 40, 184]) assert.equal(pokemon.SIGNATURE_ABILITIES[id], undefined, `${byId(id).name} es la segunda etapa sin contar al bebé: no lleva habilidad a medida`);
  const advanced = new Set(['ROW_BLAST', 'GLOBAL_BUFF', 'GLOBAL_DEBUFF', 'SMITE', 'DRAIN', 'SELF_SURGE', 'ROW_COMMANDER']);
  for (const id of finals) {
    const ability = byId(id).ability;
    assert.ok(ability !== undefined && advanced.has(ability.type), `${byId(id).name} tiene una habilidad a medida`);
    assert.deepEqual(ability, pokemon.SIGNATURE_ABILITIES[id], byId(id).name);
  }
  assert.equal(byId(6).name, 'Charizard');
  assert.equal(byId(149).name, 'Dragonite');
  assert.equal(byId(68).name, 'Machamp');
});

test('las tres aves legendarias, Mewtwo y Mew tienen las habilidades más potentes, y Ditto transforma', () => {
  for (const id of [144, 145, 146, 150, 151]) {
    const ability = byId(id).ability;
    assert.ok(ability !== undefined && ability.type !== 'BUFF_ALLIES' && ability.type !== 'DEBUFF_ENEMIES', byId(id).name);
    assert.ok(ability.value >= 2, `${byId(id).name} valor ${ability.value}`);
    assert.equal(byId(id).cost, 3, byId(id).name);
  }
  assert.deepEqual([144, 145, 146, 150, 151].map(id => byId(id).name), ['Articuno', 'Zapdos', 'Moltres', 'Mewtwo', 'Mew']);
  assert.equal(byId(132).name, 'Ditto');
  assert.equal(byId(132).ability.type, 'TRANSFORM');
});

test('abilityFor sin número de Pokédex sigue usando las reglas de siempre, y con él gana la habilidad a medida', () => {
  assert.deepEqual(pokemon.abilityFor('fire', 3, 78), undefined);
  assert.deepEqual(pokemon.abilityFor('fire', 3, 78, 6), { type: 'ROW_BLAST', value: 2 });
  assert.deepEqual(pokemon.abilityFor('normal', 2, 95, 137), { type: 'BUFF_ALLIES', value: 2 }, 'Porygon no tiene habilidad a medida');
});

test('Porygon solo conquista las dos casillas de delante, para el jugador y espejadas para la IA', () => {
  const porygon = byId(137);
  assert.deepEqual(porygon.influencePattern, [[0, 1], [0, 2]]);
  assert.deepEqual(PATTERN_OVERRIDES[137], [[0, 1], [0, 2]]);
  const mine = playCard(scenario({ hand: [porygon], cells: [[1, 0, { owner: 'P1', pawns: 3, card: null }]] }), '137', 1, 0);
  assert.deepEqual(mine.changes.map(change => [change.row, change.col]), [[1, 1], [1, 2]]);
  const theirs = playCard(scenario({ hand: [porygon], player: 'AI', cells: [[1, 4, { owner: 'AI', pawns: 3, card: null }]] }), '137', 1, 4);
  assert.deepEqual(theirs.changes.map(change => [change.row, change.col]), [[1, 3], [1, 2]]);
  assert.notDeepEqual(byId(138).influencePattern, porygon.influencePattern);
});

test('la tarjeta de Ditto transformado viaja por Firebase con el nombre del original y se valida', () => {
  const ditto = byId(132);
  const state = playCard(scenario({ hand: [ditto], cells: [[0, 4, placed('AI', byId(6))]] }), '132', 1, 0, { row: 0, col: 4 });
  const copy = state.state.board[1][0].card;
  const wire = encodeCard(copy);
  assert.equal(wire.cp, 'Charizard');
  const back = decodeCard(JSON.parse(JSON.stringify(wire)));
  assert.deepEqual(back, copy);
  assert.equal(wire.ci, '6', 'viaja el número de Pokédex para pintar el arte del original');
  assert.equal(back.imageUrl, byId(6).imageUrl, 'al otro lado se reconstruye el arte del original');
  assert.equal(encodeCard(byId(6)).cp, undefined);
  assert.equal(encodeCard(byId(6)).ci, undefined);
  assert.equal(decodeCard({ ...wire, ci: 'x' }), null);
  assert.equal(decodeCard({ ...wire, ci: '1234' }), null);
  assert.equal(decodeCard({ ...wire, cp: 5 }), null);
  assert.equal(decodeCard({ ...wire, cp: '' }), null);
  assert.equal(decodeCard({ ...wire, cp: 'x'.repeat(41) }), null);
  for (const id of [3, 94, 132, 144, 145, 146, 150, 151]) assert.deepEqual(decodeCard(JSON.parse(JSON.stringify(encodeCard(byId(id))))), byId(id), byId(id).name);
});

test('toda habilidad tiene insignia, nombre y descripción, y las restas llevan signo menos', () => {
  for (const type of ABILITY_TYPES) {
    assert.ok(text.ABILITY_BADGE[type] && text.ABILITY_NAME[type] && text.ABILITY_REACH[type], type);
    assert.match(pokemon.describeAbility({ type, value: 2 }), /^Al jugarla: /, type);
  }
  assert.equal(text.abilityBadge({ type: 'ROW_BLAST', value: 2 }), 'Ráfaga -2');
  assert.equal(text.abilityBadge({ type: 'GLOBAL_BUFF', value: 1 }), 'Todos+ +1');
  assert.equal(text.abilityBadge({ type: 'SMITE', value: 4 }), 'Golpe -4');
  assert.equal(text.abilityBadge({ type: 'DRAIN', value: 3 }), 'Drenar +3');
  assert.equal(text.abilityBadge({ type: 'TRANSFORM', value: 1 }), 'Copia');
  assert.match(pokemon.describeAbility({ type: 'GLOBAL_DEBUFF', value: 2 }), /-2.*todas las cartas rivales del tablero/);
  assert.match(pokemon.describeAbility({ type: 'TRANSFORM', value: 1 }), /transforma/);
});

test('los legendarios y singulares de Johto y Hoenn tienen habilidades potentes, como los de Kanto', async () => {
  const { LEGENDARY_NUMBERS, MYTHICAL_NUMBERS } = await import(new URL('../src/game/pokedexData.ts', import.meta.url));
  const all = [...LEGENDARY_NUMBERS, ...MYTHICAL_NUMBERS];
  assert.equal(all.length, 21, 'cuatro de Kanto, seis de Johto y once de Hoenn (con Mew, Celebi, Jirachi y Deoxys)');
  for (const id of [243, 244, 245, 249, 250, 251, 377, 378, 379, 380, 381, 382, 383, 384, 385, 386]) assert.ok(all.includes(id), byId(id).name);
  for (const id of all) {
    const ability = byId(id).ability;
    assert.ok(ability !== undefined && ability.type !== 'BUFF_ALLIES' && ability.type !== 'DEBUFF_ENEMIES', byId(id).name);
    assert.ok(ability.value >= 2, `${byId(id).name} valor ${ability.value}`);
    assert.equal(byId(id).cost, 3, byId(id).name);
    assert.deepEqual(ability, pokemon.SIGNATURE_ABILITIES[id], byId(id).name);
  }
});

test('las habilidades a medida solo usan los diez tipos de habilidad que existen, con valores de 1 a 4', () => {
  const valid = new Set(['BUFF_ALLIES', 'DEBUFF_ENEMIES', 'ROW_COMMANDER', 'ROW_BLAST', 'GLOBAL_BUFF', 'GLOBAL_DEBUFF', 'SMITE', 'DRAIN', 'SELF_SURGE', 'TRANSFORM']);
  const entries = Object.entries(pokemon.SIGNATURE_ABILITIES);
  assert.equal(entries.length, 103, 'las 63 anteriores (22 de Kanto, evoluciones finales y legendarios) más 40 de Johto y Hoenn: cartas gordas de coste 3 y finales fuertes de coste 2');
  for (const [id, ability] of entries) {
    assert.ok(valid.has(ability.type), `${id}: ${ability.type}`);
    assert.ok(Number.isInteger(ability.value) && ability.value >= 1 && ability.value <= 4, `${id}: valor ${ability.value}`);
    assert.ok(Number(id) >= 1 && Number(id) <= 386);
  }
});
