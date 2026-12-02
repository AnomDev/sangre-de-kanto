import assert from 'node:assert/strict';
import { test } from 'node:test';
import { embeddedPokedex } from '../src/game/embeddedPokedex.ts';
import { EVOLUTIONS, evolutionBonus, evolveCard, setEvolutionCatalog } from '../src/game/evolution.ts';
import { cellPower, createGame, playCard } from '../src/game/gameEngine.ts';
import { PATTERN_LIBRARY, PATTERN_OVERRIDES } from '../src/game/patterns.ts';
import { BABY_NUMBERS, LEGENDARY_NUMBERS, MYTHICAL_NUMBERS } from '../src/game/pokedexData.ts';
import { POKEDEX_SIZE, SIGNATURE_ABILITIES } from '../src/game/pokemonCards.ts';
import type { Card, GameState } from '../src/game/types.ts';

const catalog = embeddedPokedex();
setEvolutionCatalog(catalog);
const byId = (id: number): Card => catalog[id - 1];

/** Una partida con `card` ya colocada (con `bonus` de habilidad si se indica) en la casilla (1,0) y `hand` como mano del jugador 1. */
function withBoardCard(card: Card, hand: readonly Card[], bonus?: number): GameState {
  const game = createGame({ hands: { P1: hand, AI: [] }, firstPlayer: 'P1' });
  const board = game.board.map((cells) => cells.slice());
  board[1][0] = { owner: 'P1', pawns: 0, card, ...(bonus === undefined ? {} : { bonus }) };
  return { ...game, board };
}

/** Una partida con una casilla vacía propia con tres peones en (1,0), para jugar una carta de coste 3 directamente. */
function withThreePawns(hand: readonly Card[]): GameState {
  const game = createGame({ hands: { P1: hand, AI: [] }, firstPlayer: 'P1' });
  const board = game.board.map((cells) => cells.slice());
  board[1][0] = { owner: 'P1', pawns: 3, card: null };
  return { ...game, board };
}

function evolve(state: GameState, card: Card): GameState {
  const result = playCard({ ...state, current: 'P1', hands: { ...state.hands, P1: [card] } }, card.id, 1, 0);
  assert.ok(result.ok, `no se pudo evolucionar con ${card.name}`);
  return result.state;
}

test('EVOLUCIÓN: cada evolución hecha en el tablero suma +1 de poder a la forma final', () => {
  const charmander = byId(4);
  const charmeleon = byId(5);
  const charizard = byId(6);
  assert.deepEqual([charmander.power, charmeleon.power, charizard.power], [3, 4, 5]);

  const first = evolve(withBoardCard(charmander, [charmander]), charmander);
  const afterFirst = first.board[1][0].card as Card;
  assert.equal(afterFirst.name, 'Charmeleon');
  assert.equal(afterFirst.power, charmeleon.power + 1);
  assert.equal(evolutionBonus(afterFirst), 1);

  const second = evolve(first, charmeleon);
  const afterSecond = second.board[1][0].card as Card;
  assert.equal(afterSecond.name, 'Charizard');
  assert.equal(afterSecond.power, charizard.power + 2, 'la línea completa da +2');
  assert.equal(evolutionBonus(afterSecond), 2);
});

test('EVOLUCIÓN: sacar la forma final directamente no da bonus, y evolucionar la intermedia colocada de primeras da solo +1', () => {
  const charizard = byId(6);
  const direct = playCard(withThreePawns([charizard]), charizard.id, 1, 0);
  assert.ok(direct.ok);
  assert.equal(direct.state.board[1][0].card?.power, charizard.power);
  assert.equal(evolutionBonus(direct.state.board[1][0].card as Card), 0);

  const shortcut = evolve(withBoardCard(byId(5), [byId(5)]), byId(5));
  assert.equal(shortcut.board[1][0].card?.name, 'Charizard');
  assert.equal(shortcut.board[1][0].card?.power, charizard.power + 1, 'una sola evolución hecha: +1');
});

test('EVOLUCIÓN: el bonus de evolución y el de habilidad son independientes y se suman en el tablero', () => {
  const state = evolve(withBoardCard(byId(5), [byId(5)], 2), byId(5));
  const cell = state.board[1][0];
  assert.equal(cell.bonus, 2, 'el bonus de habilidad se conserva');
  assert.equal(cell.card?.power, byId(6).power + 1);
  assert.equal(cellPower(cell), byId(6).power + 1 + 2);
});

test('EVOLUCIÓN: el bonus nunca se arrastra a una copia de Ditto ni a una carta sin evolucionar', () => {
  assert.equal(evolutionBonus({ id: '6', power: 9, copyOf: 'Charizard' }), 0);
  for (const card of catalog) assert.equal(evolutionBonus(card), 0, `${card.name} del catálogo`);
  assert.equal(evolveCard({ id: '6', power: 5 }), null, 'Charizard no evoluciona');
});

test('EVOLUCIÓN: evolucionar nunca deja el poder igual ni peor, en las 493 cartas', () => {
  for (const [from, forms] of Object.entries(EVOLUTIONS)) {
    for (const to of forms) {
      const evolved = evolveCard({ id: from, power: byId(Number(from)).power }, String(to));
      assert.ok(evolved !== null, `${from} -> ${to}`);
      assert.ok(evolved.power >= byId(Number(from)).power + 1, `${byId(Number(from)).name} -> ${evolved.name}`);
    }
  }
});

/* ---------- Cuarta generación (Sinnoh) ---------- */

test('SINNOH: el catálogo llega a 493 cartas, con ids 1..493 y los nombres especiales de la API arreglados', () => {
  assert.equal(POKEDEX_SIZE, 493);
  assert.equal(catalog.length, 493);
  assert.equal(byId(387).name, 'Turtwig');
  assert.equal(byId(413).name, 'Wormadam');
  assert.equal(byId(439).name, 'Mime Jr.');
  assert.equal(byId(474).name, 'Porygon-Z');
  assert.equal(byId(487).name, 'Giratina');
  assert.equal(byId(492).name, 'Shaymin');
  assert.equal(byId(493).name, 'Arceus');
});

test('SINNOH: las evoluciones nuevas de Pokémon antiguos y las ramas de Eevee existen', () => {
  const links: readonly (readonly [number, number])[] = [[82, 462], [108, 463], [112, 464], [114, 465], [125, 466], [126, 467], [176, 468], [193, 469], [207, 472], [215, 461], [221, 473], [233, 474], [281, 475], [315, 407], [356, 477], [406, 315], [446, 143], [447, 448]];
  for (const [from, to] of links) assert.ok(EVOLUTIONS[from]?.includes(to), `${byId(from).name} -> ${byId(to).name}`);
  assert.deepEqual(EVOLUTIONS[133], [134, 135, 136, 196, 197, 470, 471], 'Eevee tiene siete formas');
});

test('SINNOH: todos los bebés cuestan 1 (también Munchlax, que por estadísticas sería de coste 2)', () => {
  for (const id of BABY_NUMBERS) assert.equal(byId(id).cost, 1, byId(id).name);
  assert.ok(BABY_NUMBERS.includes(446));
});

test('SINNOH: las evoluciones finales de las líneas de tres etapas llevan una habilidad a medida avanzada, en cualquier generación', () => {
  const baby = new Set(BABY_NUMBERS);
  const parentOf = new Map(Object.entries(EVOLUTIONS).flatMap(([from, list]) => list.map((to): [number, number] => [to, Number(from)])));
  const stage = (id: number): number => {
    let steps = 0;
    for (let current = parentOf.get(id); current !== undefined; current = parentOf.get(current)) if (!baby.has(current)) steps++;
    return steps;
  };
  const advanced = new Set(['ROW_BLAST', 'GLOBAL_BUFF', 'GLOBAL_DEBUFF', 'SMITE', 'DRAIN', 'SELF_SURGE', 'ROW_COMMANDER']);
  const finals = catalog.map((card) => Number(card.id)).filter((id) => stage(id) >= 2 && EVOLUTIONS[id] === undefined);
  assert.ok(finals.length >= 50, `finales de tres etapas: ${finals.length}`);
  for (const id of finals) {
    const ability = byId(id).ability;
    assert.ok(ability !== undefined && advanced.has(ability.type), `${byId(id).name} tiene una habilidad a medida avanzada`);
    assert.deepEqual(ability, SIGNATURE_ABILITIES[id], byId(id).name);
  }
  for (const id of [389, 392, 395, 405, 445, 462, 464, 473, 474, 475, 477]) assert.ok(finals.includes(id), byId(id).name);
});

test('SINNOH: los 14 legendarios y singulares nuevos llevan habilidad potente, un área propia y única', () => {
  const all = [...LEGENDARY_NUMBERS, ...MYTHICAL_NUMBERS].filter((id) => id > 386).sort((a, b) => a - b);
  assert.deepEqual(all, [480, 481, 482, 483, 484, 485, 486, 487, 488, 489, 490, 491, 492, 493]);
  const library = new Set(Object.values(PATTERN_LIBRARY).flatMap((tiers) => Object.values(tiers).flat()).map((shape) => JSON.stringify([...shape].map((cell) => cell.join()).sort())));
  const seen = new Set<string>();
  for (const id of all) {
    const card = byId(id);
    assert.ok(card.ability !== undefined && card.ability.type !== 'BUFF_ALLIES' && card.ability.type !== 'DEBUFF_ENEMIES', `${card.name} habilidad potente`);
    assert.ok(PATTERN_OVERRIDES[id] !== undefined, `${card.name} tiene un área a medida`);
    const key = JSON.stringify([...card.influencePattern].map((cell) => cell.join()).sort());
    assert.ok(!library.has(key), `${card.name} no repite una forma de la biblioteca`);
    assert.ok(!seen.has(key), `${card.name} no repite el área de otro legendario`);
    seen.add(key);
  }
});

test('SINNOH: cada área a medida cabe en el tablero y respeta el tamaño de su coste', () => {
  for (const [id, shape] of Object.entries(PATTERN_OVERRIDES)) {
    const card = byId(Number(id));
    assert.equal(new Set(shape.map((cell) => cell.join())).size, shape.length, `${card.name}: casillas repetidas`);
    assert.ok(shape.every(([dRow, dCol]) => Math.abs(dRow) <= 2 && Math.abs(dCol) <= 2 && !(dRow === 0 && dCol === 0)), `${card.name}: alcance`);
    if (Number(id) > 386) assert.ok(shape.length >= (card.cost >= 3 ? 4 : 3) && shape.length <= (card.cost >= 3 ? 5 : 4), `${card.name}: ${shape.length} casillas con coste ${card.cost}`);
    assert.ok(shape.every(([dRow, dCol]) => card.influencePattern.some(([row, col]) => row === dRow && col === dCol)), `${card.name} lleva su área a medida`);
  }
});
