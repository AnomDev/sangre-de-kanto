import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BET_OPTIONS, OWES_MAX_AGE_MS, applyBetLoss, applyBetWin, canAffordBet, canPick, clearOwes, deckStake, expiredOwes, maxGiveable, pickCount, registerOwe, requiredPicks, validatePicks, whyNotPick } from '../src/game/bets.ts';
import type { Picks } from '../src/game/bets.ts';
import { initialCollection } from '../src/game/collection.ts';
import type { CollectionState } from '../src/game/collection.ts';
import { canFieldDeck } from '../src/game/deckbuilder.ts';
import { seededRng } from '../src/game/deck.ts';
import { STARTER_COLLECTION } from '../src/game/drops.ts';
import { buildPokemonDeck, pokedexId } from '../src/game/pokemonCards.ts';
import { catalog, randomOwned, totalCopies } from './_util.ts';

const stateOf = (owned: Record<string, number>): CollectionState => ({ ...initialCollection(), owned });

/** Elige cartas al azar mientras `canPick` lo permita. */
function greedyPicks(owned: Record<string, number>, bet: 1 | 5, rng: () => number): Picks {
  const picks: Record<string, number> = {};
  const order = [...catalog].sort(() => rng() - 0.5);
  for (let guard = 0; guard < 5000; guard++) {
    const next = order.find((card) => canPick(owned, catalog, picks, card.id, bet));
    if (next === undefined) break;
    picks[next.id] = (picks[next.id] ?? 0) + 1;
  }
  return picks;
}

test('las apuestas existen y son 0, 1 y 5', () => {
  assert.deepEqual([...BET_OPTIONS], [0, 1, 5]);
});

test('con la colección inicial se puede apostar y siempre queda un mazo posible', () => {
  assert.ok(canFieldDeck(STARTER_COLLECTION, catalog));
  const giveable = maxGiveable(STARTER_COLLECTION, catalog);
  assert.ok(giveable >= 1, `se pueden dar ${giveable}`);
  assert.equal(canAffordBet(STARTER_COLLECTION, catalog, 0), true);
  assert.equal(requiredPicks(STARTER_COLLECTION, catalog, 5), Math.min(5, giveable));
});

test('sin mazo posible no se puede entregar nada', () => {
  assert.equal(maxGiveable({ '1': 1 }, catalog), 0);
  assert.equal(canAffordBet({ '1': 1 }, catalog, 1), false);
});

test('canPick y whyNotPick dicen siempre lo mismo (300 colecciones al azar)', () => {
  const rng = seededRng(31);
  for (let index = 0; index < 300; index++) {
    const owned = randomOwned(rng, Math.floor(rng() * 120));
    const bet = rng() < 0.5 ? 1 : 5;
    const picks = greedyPicks(owned, bet, rng);
    const partial: Record<string, number> = {};
    for (const [id, count] of Object.entries(picks)) if (rng() < 0.6) partial[id] = count;
    for (const card of catalog) {
      const can = canPick(owned, catalog, partial, card.id, bet);
      const why = whyNotPick(owned, catalog, partial, card, bet);
      assert.equal(can, why === null, `carta ${card.id}: canPick=${can} whyNotPick=${why}`);
      if (why !== null) assert.ok(why.trim().length > 10 && !/\{\w+\}/.test(why), `motivo mal formado: ${why}`);
    }
  }
});

test('lo que elige el ganador siempre es válido y deja al perdedor con mazo (300 apuestas)', () => {
  const rng = seededRng(32);
  for (let index = 0; index < 300; index++) {
    const loser = randomOwned(rng, Math.floor(rng() * 150));
    const bet = rng() < 0.5 ? 1 : 5;
    const picks = greedyPicks(loser, bet, rng);
    assert.equal(pickCount(picks), requiredPicks(loser, catalog, bet), 'no elige las cartas que toca');
    assert.deepEqual(validatePicks(loser, catalog, picks, bet), { ok: true });
    const result = applyBetLoss(stateOf(loser), catalog, `L${index}`, picks);
    assert.deepEqual(result.given, picks, 'entregó otras cartas');
    assert.ok(canFieldDeck(result.state.owned, catalog), 'el perdedor se queda sin mazo');
    assert.equal(totalCopies(result.state.owned), totalCopies(loser) - pickCount(picks));
  }
});

test('conservación: lo que pierde uno lo gana el otro, sin crear ni destruir cartas', () => {
  const rng = seededRng(33);
  for (let index = 0; index < 200; index++) {
    const loser = randomOwned(rng, 40 + Math.floor(rng() * 80));
    const winner = randomOwned(rng, 40 + Math.floor(rng() * 80));
    const picks = greedyPicks(loser, 5, rng);
    const lost = applyBetLoss(stateOf(loser), catalog, `C${index}`, picks);
    const won = applyBetWin(stateOf(winner), catalog, `C${index}`, lost.given);
    assert.equal(totalCopies(lost.state.owned) + totalCopies(won.owned), totalCopies(loser) + totalCopies(winner), 'se han creado o perdido cartas');
    for (const count of Object.values(won.owned)) assert.ok(count <= 99);
  }
});

test('una sala solo se cobra una vez, ganando y perdiendo', () => {
  const rng = seededRng(34);
  const loser = randomOwned(rng, 80);
  const picks = greedyPicks(loser, 5, rng);
  const first = applyBetLoss(stateOf(loser), catalog, 'ABCDE', picks);
  const again = applyBetLoss(first.state, catalog, 'ABCDE', picks);
  assert.deepEqual(again.state.owned, first.state.owned);
  assert.deepEqual(again.given, {});
  const winner = stateOf(randomOwned(rng, 10));
  const w1 = applyBetWin(winner, catalog, 'ABCDE', picks);
  const w2 = applyBetWin(w1, catalog, 'ABCDE', picks);
  assert.equal(w2, w1);
});

test('el ganador no pasa de 99 copias y se ignoran las cartas que no existen', () => {
  const state = stateOf({ ...STARTER_COLLECTION, '25': 99 });
  const won = applyBetWin(state, catalog, 'ROOM1', { '25': 3, '9999': 4, '4': -2 });
  assert.equal(won.owned['25'], 99);
  assert.equal(won.owned['9999'], undefined);
  assert.equal(won.owned['4'], STARTER_COLLECTION['4']);
});

test('si el perdedor ya no tiene la carta o se quedaría sin mazo, no se la quitan', () => {
  const owned = { ...STARTER_COLLECTION };
  const result = applyBetLoss(stateOf(owned), catalog, 'ROOM2', { '150': 1, '386': 2 });
  assert.deepEqual(result.given, {});
  assert.deepEqual(result.state.owned, owned);
  const exact = applyBetLoss(stateOf(owned), catalog, 'ROOM3', Object.fromEntries(Object.keys(owned).map((id) => [id, owned[id]])));
  assert.ok(canFieldDeck(exact.state.owned, catalog), 'quedó sin mazo');
});

test('validatePicks rechaza elegir de más, de menos, cartas ajenas o inexistentes', () => {
  const rng = seededRng(35);
  const loser = randomOwned(rng, 100);
  const picks = greedyPicks(loser, 5, rng);
  const [first] = Object.keys(picks);
  assert.equal(validatePicks(loser, catalog, picks, 5).ok, true);
  assert.equal(validatePicks(loser, catalog, {}, 5).ok, false, 'sin elegir');
  assert.equal(validatePicks(loser, catalog, { ...picks, [first]: picks[first] + 9 }, 5).ok, false, 'de más');
  assert.equal(validatePicks(loser, catalog, { '9999': 1 }, 1).ok, false, 'inexistente');
  assert.equal(validatePicks(loser, catalog, { [first]: 0 }, 1).ok, false, 'cero copias');
  assert.equal(validatePicks(loser, catalog, { '386': 1 }, 1).ok, loser['386'] !== undefined, 'ajena');
});

test('las deudas se anotan una vez, se limpian y caducan a los 3 días', () => {
  const base = initialCollection();
  const a = registerOwe(base, 'AAAAA', 1000);
  assert.equal(registerOwe(a, 'AAAAA', 2000), a, 'no duplica');
  let state = a;
  for (let index = 0; index < 15; index++) state = registerOwe(state, `K${String(index).padStart(4, '0')}`, 1000 + index);
  assert.ok((state.owes ?? []).length <= 10, `${state.owes?.length} deudas guardadas`);
  assert.deepEqual(expiredOwes(a, 1000 + OWES_MAX_AGE_MS), []);
  assert.deepEqual(expiredOwes(a, 1001 + OWES_MAX_AGE_MS), ['AAAAA']);
  const cleared = clearOwes(a, ['AAAAA']);
  assert.equal(cleared.owes, undefined);
  assert.equal(clearOwes(cleared, ['ZZZZZ']), cleared);
  const lost = applyBetLoss(a, catalog, 'AAAAA', {});
  assert.equal(registerOwe(lost.state, 'AAAAA', 5), lost.state, 'una sala ya cobrada no vuelve a deberse');
});

test('solo se pone en juego el mazo con el que se juega, no el resto de la colección', () => {
  const rng = seededRng(36);
  for (let index = 0; index < 200; index++) {
    const owned = randomOwned(rng, 20 + Math.floor(rng() * 120));
    const deck = buildPokemonDeck(catalog.filter((card) => (owned[card.id] ?? 0) > 0), rng);
    const stake = deckStake(deck, owned, catalog);
    const inDeck: Record<string, number> = {};
    for (const card of deck) inDeck[String(pokedexId(card))] = (inDeck[String(pokedexId(card))] ?? 0) + 1;
    for (const [id, copies] of Object.entries(stake)) {
      assert.ok(copies >= 1 && copies <= (inDeck[id] ?? 0), 'carta fuera del mazo: ' + id);
      assert.ok(copies <= (owned[id] ?? 0), 'más copias de las que tiene');
    }
    assert.ok(canFieldDeck(Object.fromEntries(Object.entries(owned).map(([id, copies]) => [id, copies - (stake[id] ?? 0)])), catalog), 'entregándolo todo se queda sin mazo');
    for (const bet of [1, 5] as const) {
      assert.equal(requiredPicks(stake, catalog, bet, false), Math.min(bet, pickCount(stake)));
      const picks: Record<string, number> = {};
      for (let guard = 0; guard < 50; guard++) {
        const next = catalog.find((card) => canPick(stake, catalog, picks, card.id, bet, false));
        if (next === undefined) break;
        picks[next.id] = (picks[next.id] ?? 0) + 1;
      }
      assert.deepEqual(validatePicks(stake, catalog, picks, bet, false), { ok: true });
      for (const card of catalog) if ((stake[card.id] ?? 0) === 0) assert.equal(validatePicks(stake, catalog, { [card.id]: 1 }, 1, false).ok, false, 'se puede elegir una carta que no está en el mazo');
    }
  }
});

