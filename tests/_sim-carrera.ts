/*
 * Simulador de CARRERA: un jugador juega partidas contra la IA (con la dificultad que escala con su colecci\u00f3n), cobra cartas y dinero con `claimReward` real, y se mide
 * cu\u00e1ntas partidas hacen falta para tener cierta cantidad de dinero, cu\u00e1ntas cartas distintas lleva y cu\u00e1nto valen en euros las cartas que le han tocado.
 * Uso: node tests/_sim-carrera.ts <acierto> <carreras> <partidas> <semilla> [salida.json]
 *   acierto: 0.5 (casual: la mitad de sus jugadas son al azar), 0.75 (normal) o 1 (juega como la IA)
 */
import { writeFileSync } from 'node:fs';
import { chooseMoveWithMistakes } from '../src/game/ai.ts';
import { claimReward, initialCollection, ownedCards } from '../src/game/collection.ts';
import { seededRng } from '../src/game/deck.ts';
import { aiMistakeRate, aiPool } from '../src/game/drops.ts';
import { createMatch, getWinner, pass, playCard, scoreBoard } from '../src/game/gameEngine.ts';
import { DECK_COMPOSITION, buildPokemonDeck } from '../src/game/pokemonCards.ts';
import { buyPrice } from '../src/game/trade.ts';
import type { Card, GameState } from '../src/game/types.ts';
import { catalog } from './_util.ts';

const accuracy = Number(process.argv[2] ?? 0.75);
const careers = Number(process.argv[3] ?? 12);
const games = Number(process.argv[4] ?? 200);
const seed = Number(process.argv[5] ?? 1);
const output = process.argv[6];
const CHECKPOINTS = [10, 25, 50, 100, 150, 200, 300, 400].filter((point) => point <= games);
const MONEY_GOALS = [30, 100, 220, 400];

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? Number.NaN : sorted[Math.floor((sorted.length - 1) / 2)];
};

function playGame(p1: readonly Card[], ai: readonly Card[], aiMistake: number, rng: () => number): { outcome: 'win' | 'loss' | 'draw'; mine: number; rival: number; turns: number } {
  let state: GameState = createMatch({ decks: { P1: [...p1], AI: [...ai] }, rng, firstPlayer: rng() < 0.5 ? 'P1' : 'AI' });
  for (let step = 0; step < 300 && state.status === 'playing'; step++) {
    const move = chooseMoveWithMistakes(state, state.current === 'P1' ? 1 - accuracy : aiMistake, rng);
    const result = move === null ? pass(state) : playCard(state, move.cardId, move.row, move.col, move.copy, move.into);
    if (!result.ok) {
      const fallback = pass(state);
      if (!fallback.ok) break;
      state = fallback.state;
    } else {
      state = result.state;
    }
  }
  const totals = scoreBoard(state.board).totals;
  const winner = getWinner(state);
  return { outcome: winner === 'P1' ? 'win' : winner === 'AI' ? 'loss' : 'draw', mine: totals.P1, rival: totals.AI, turns: state.turn };
}

interface Snapshot {
  readonly wins: number;
  readonly coins: number;
  readonly distinct: number;
  readonly dropValue: number;
  readonly drops: number;
}

const rows: Snapshot[][] = [];
type Tuple = { outcome: 'win' | 'loss' | 'draw'; mine: number; rival: number; turns: number };
const history: Tuple[][] = [];
const reached: Record<number, number[]> = Object.fromEntries(MONEY_GOALS.map((goal) => [goal, [] as number[]]));
const perGame = { win: { n: 0, coins: 0, paid: 0 }, loss: { n: 0, coins: 0, paid: 0 }, draw: { n: 0, coins: 0, paid: 0 } };

for (let career = 0; career < careers; career++) {
  const rng = seededRng(seed * 1000 + career);
  let state = initialCollection();
  let wins = 0;
  let coins = 0;
  let dropValue = 0;
  let drops = 0;
  const snaps: Snapshot[] = [];
  const tuples: Tuple[] = [];
  history.push(tuples);
  const goals = new Set(MONEY_GOALS);
  for (let game = 1; game <= games; game++) {
    const distinct = Object.keys(state.owned).length;
    const result = playGame(buildPokemonDeck(ownedCards(catalog, state), rng), buildPokemonDeck(aiPool(catalog, distinct, DECK_COMPOSITION), rng), aiMistakeRate(distinct), rng);
    const claimed = claimReward(state, catalog, { key: `c${career}g${game}`, mode: 'ai', outcome: result.outcome, match: { mine: result.mine, rival: result.rival, played: [], evolutions: 0, turns: result.turns } }, { today: '2026-01-01', now: 1_800_000_000_000 + game, rng });
    state = claimed.state;
    tuples.push({ outcome: result.outcome, mine: result.mine, rival: result.rival, turns: result.turns });
    const reward = claimed.reward;
    const earned = reward !== null && reward.kind !== 'online' ? (reward.coins ?? 0) : 0;
    coins += earned;
    perGame[result.outcome].n++;
    perGame[result.outcome].coins += earned;
    if (earned > 0) perGame[result.outcome].paid++;
    if (result.outcome === 'win') wins++;
    if (reward !== null && reward.kind === 'card') {
      drops++;
      dropValue += buyPrice(reward.drop.card);
    }
    for (const goal of goals) {
      if (coins >= goal) {
        reached[goal].push(game);
        goals.delete(goal);
      }
    }
    if (CHECKPOINTS.includes(game)) snaps.push({ wins, coins, distinct: Object.keys(state.owned).length, dropValue, drops });
  }
  for (const goal of goals) reached[goal].push(Number.POSITIVE_INFINITY);
  rows.push(snaps);
}

const lines: string[] = [];
lines.push(`acierto ${accuracy} | ${careers} carreras x ${games} partidas`);
lines.push('partidas | % victorias | cartas distintas | \u20ac de dinero (acum.) | \u20ac en cartas ganadas (acum.) | \u20ac/partida en dinero');
CHECKPOINTS.forEach((point, index) => {
  const at = rows.map((snaps) => snaps[index]);
  const w = median(at.map((snap) => snap.wins)) / point;
  const c = median(at.map((snap) => snap.coins));
  lines.push(`${String(point).padStart(7)} | ${(w * 100).toFixed(0).padStart(5)} % | ${String(median(at.map((snap) => snap.distinct))).padStart(8)} | ${String(c).padStart(8)} | ${String(median(at.map((snap) => snap.dropValue))).padStart(9)} | ${(c / point).toFixed(2)}`);
});
lines.push('partidas (mediana) hasta juntar: ' + MONEY_GOALS.map((goal) => `${goal} \u20ac -> ${median(reached[goal])}`).join(' | '));
lines.push('por resultado: ' + (['win', 'draw', 'loss'] as const).map((key) => `${key} n=${perGame[key].n} da dinero ${((perGame[key].paid / Math.max(1, perGame[key].n)) * 100).toFixed(0)} % y ${(perGame[key].coins / Math.max(1, perGame[key].n)).toFixed(2)} \u20ac/partida`).join(' | '));
console.log(lines.join('\n'));

/** Lo mismo que `rollPayout` de `wallet.ts`, pero con la configuración que se le pase (para probar otras sin repetir las partidas: el dinero no cambia cómo se juega). */
interface Config {
  readonly name: string;
  readonly chance: Record<'win' | 'draw' | 'loss', number>;
  readonly base: number;
  readonly perMove: number;
  readonly perPoint: number;
  readonly jackpot: number;
}
function payout(config: Config, tuple: Tuple, rng: () => number): number {
  if (rng() >= config.chance[tuple.outcome]) return 0;
  const moves = Math.min(40, Math.max(0, tuple.turns));
  const margin = tuple.outcome === 'win' ? Math.min(60, Math.max(0, tuple.mine - tuple.rival)) : 0;
  const raw = config.base + config.perMove * moves + config.perPoint * margin;
  let amount = (tuple.outcome === 'win' ? raw : raw * 0.5) * (0.6 + rng() * 0.8);
  if (rng() < config.jackpot) amount *= 3;
  return Math.min(60, Math.max(1, Math.round(amount)));
}
const CHANCE = { win: 0.8, draw: 0.5, loss: 0.4 };
const LOW = { win: 0.6, draw: 0.35, loss: 0.25 };
const CONFIGS: Config[] = [
  { name: 'ACTUAL', chance: CHANCE, base: 0.5, perMove: 0.25, perPoint: 0.3, jackpot: 0.05 },
  { name: 'x0,5', chance: CHANCE, base: 0.25, perMove: 0.125, perPoint: 0.15, jackpot: 0.05 },
  { name: 'x0,3', chance: CHANCE, base: 0.15, perMove: 0.075, perPoint: 0.09, jackpot: 0.05 },
  { name: 'x0,3 y menos azar', chance: LOW, base: 0.15, perMove: 0.075, perPoint: 0.09, jackpot: 0.05 },
  { name: 'x0,2', chance: CHANCE, base: 0.1, perMove: 0.05, perPoint: 0.06, jackpot: 0.05 },
  { name: 'x0,2 y menos azar', chance: LOW, base: 0.1, perMove: 0.05, perPoint: 0.06, jackpot: 0.05 },
];
const fmt = (value: number): string => (Number.isFinite(value) ? String(Math.round(value)) : '>' + games);
lines.length = 0;
lines.push('--- otras configuraciones del dinero (mismas partidas) ---');
lines.push('config | €/partida | partidas hasta 30 € / 100 € / 220 € / 400 € | € a las 100 / 300 partidas');
CONFIGS.forEach((config, index) => {
  const perCareer = history.map((tuples, career) => {
    const rng = seededRng(900 + career + index * 50);
    let total = 0;
    const first: Record<number, number> = {};
    const at: Record<number, number> = {};
    tuples.forEach((tuple, game) => {
      total += payout(config, tuple, rng);
      for (const goal of MONEY_GOALS) if (first[goal] === undefined && total >= goal) first[goal] = game + 1;
      if (game + 1 === 100 || game + 1 === 300) at[game + 1] = total;
    });
    return { first, at, total };
  });
  const perGame = median(perCareer.map((item) => item.total)) / games;
  const goalsText = MONEY_GOALS.map((goal) => fmt(median(perCareer.map((item) => item.first[goal] ?? Number.POSITIVE_INFINITY)))).join(' / ');
  lines.push(`${config.name.padEnd(20)} | ${perGame.toFixed(2).padStart(5)} | ${goalsText.padEnd(18)} | ${fmt(median(perCareer.map((item) => item.at[100] ?? 0)))} / ${fmt(median(perCareer.map((item) => item.at[300] ?? 0)))}`);
});
console.log(lines.join('\n'));
if (output !== undefined) writeFileSync(output, lines.join('\n') + '\n');
