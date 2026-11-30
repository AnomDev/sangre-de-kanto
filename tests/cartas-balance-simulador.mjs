/*
 * Herramienta para ajustar el balance de Sangre de Kanto (no es un test: no corre con `npm test`).
 *
 *   outlook\runtime\node.exe outlook\server\tests\cartas-balance-simulador.mjs [partidas] [semillas]
 *
 * Cambia lo que quieras en juego-cartas/src/game/drops.ts (DROP_CONFIG: pesos, multiplicadores, garantía, dificultad de la IA, colección inicial)
 * y vuelve a ejecutarlo para ver el efecto. Por defecto 400 partidas por celda y 3 semillas; tarda unos segundos.
 */
import { GOALS, SKILLS, STARTER_COLLECTION, aiMistakeRate, career, winRate } from './fixtures/balance-sim.mjs';

const games = Number(process.argv[2] ?? 400);
const seeds = Array.from({ length: Number(process.argv[3] ?? 3) }, (_, index) => index + 1);
const percent = value => `${(value * 100).toFixed(0)}%`;
const average = list => list.reduce((sum, value) => sum + value, 0) / list.length;
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

const start = { ...STARTER_COLLECTION };
const distinct = Object.keys(start).length;
console.log(`\n1) Colección inicial (${distinct} cartas, la IA se equivoca un ${percent(aiMistakeRate(distinct))}): tasa de victoria`);
console.log('   Tipo de jugador              mazo al azar   mejor mazo');
const labels = { heuristic: 'juega como la IA', mixed: 'acierta 3 de cada 4', casual: 'acierta 1 de cada 2' };
for (const skill of ['heuristic', 'mixed', 'casual']) {
  const cell = deckKind => percent(average(seeds.map(seed => winRate({ owned: start, skill, deckKind, games, seed }))));
  console.log(`   ${skill.padEnd(9)} (${labels[skill].padEnd(19)}) ${cell('random').padStart(8)} ${cell('best').padStart(12)}`);
}

console.log(`\n2) Carrera completa: partidas necesarias para llegar a ${GOALS.join(' / ')} cartas distintas (mediana de ${seeds.length} semillas), y victorias cada 50 partidas`);
const totalGames = games;
for (const skill of ['heuristic', 'mixed', 'casual']) {
  for (const deckKind of ['best', 'random']) {
    const runs = seeds.map(seed => career({ skill, deckKind, seed, totalGames }));
    const reach = GOALS.map(goal => {
      const found = runs.map(run => run.reached[goal]).filter(value => value !== undefined);
      return found.length < runs.length ? 'nunca' : String(median(found));
    });
    const windows = Array.from({ length: Math.floor(totalGames / 50) }, (_, index) => percent(average(runs.map(run => run.windows[index]))));
    console.log(`   ${skill.padEnd(9)} ${deckKind.padEnd(6)} ${reach.join(' / ').padEnd(40)} victorias: ${windows.join(' ')}`);
  }
}
console.log(`\n   (jugadores simulados: ${Object.keys(SKILLS).join(', ')}; «best» = mejor mazo posible, «random» = el mazo aleatorio que recibe por defecto)\n`);
