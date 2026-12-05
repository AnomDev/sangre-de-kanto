import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { catalog } from './_util.ts';
import { hasEvolution } from '../src/game/evolution.ts';
import { describeAbility } from '../src/game/pokemonCards.ts';

/** Agrupa los resultados de `_sim-balance.ts` y escribe el informe. Uso: node --experimental-strip-types tests/_sim-balance-report.ts <carpeta con los json> <informe.md> */

interface Row {
  id: string; mode: 'single' | 'pair' | 'forced'; games: number; gain: number; winVar: number; winBase: number; marginGain: number; gainPlayed?: number; marginPlayed?: number; drawnGames: number; playedGames: number;
  plays: number; evolved: number; destroyedRival: number; destroyedOwn: number; buffs: number; debuffs: number; turnPlayed: number;
}

const [, , dir, outFile] = process.argv;
const rows: Row[] = readdirSync(dir).filter((file) => /^(single|pair|forced)-\d+\.json$/.test(file)).flatMap((file) => JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')) as Row[]);
const single = rows.filter((row) => row.mode === 'single');
const forced = rows.filter((row) => row.mode === 'forced');
const pair = rows.filter((row) => row.mode === 'pair');
const byId = new Map(catalog.map((item) => [item.id, item]));
const card = (id: string) => byId.get(id)!;

const mean = (list: readonly number[]): number => (list.length === 0 ? Number.NaN : list.reduce((sum, value) => sum + value, 0) / list.length);
const fmt = (value: number, digits = 1): string => (Number.isNaN(value) ? 'n/d' : value.toFixed(digits));
const sgn = (value: number, digits = 1): string => (Number.isNaN(value) ? 'n/d' : (value >= 0 ? '+' : '') + value.toFixed(digits));
const pctp = (value: number): string => (Number.isNaN(value) ? 'n/d' : `${(value * 100).toFixed(1)}%`);
const pts = (value: number): string => (Number.isNaN(value) ? 'n/d' : `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)} pp`);
const ability = (id: string): string => { const c = card(id); return c.ability === undefined ? '-' : `${c.ability.type} ${c.ability.value}`; };

/** Aporte medio de las filas (en puntos de % de victoria) con su error estándar entre cartas. */
function summarize(group: readonly Row[]) {
  const games = group.reduce((sum, row) => sum + row.games, 0);
  const gain = group.reduce((sum, row) => sum + row.gain, 0) / Math.max(1, games);
  const perCard = group.map((row) => row.gain / Math.max(1, row.games));
  const spread = perCard.length > 1 ? Math.sqrt(mean(perCard.map((value) => (value - mean(perCard)) ** 2))) : 0;
  const se = perCard.length > 0 ? spread / Math.sqrt(perCard.length) : Number.NaN;
  const plays = group.reduce((sum, row) => sum + row.playedGames, 0);
  const drawn = group.reduce((sum, row) => sum + row.drawnGames, 0);
  return {
    cards: group.length, games, gain, se,
    margin: group.reduce((sum, row) => sum + row.marginGain, 0) / Math.max(1, games),
    gainWhenPlayed: group.reduce((sum, row) => sum + (row.gainPlayed ?? 0), 0) / Math.max(1, plays),
    marginWhenPlayed: group.reduce((sum, row) => sum + (row.marginPlayed ?? 0), 0) / Math.max(1, plays),
    playRate: plays / Math.max(1, games), drawRate: drawn / Math.max(1, games), playGivenDrawn: plays / Math.max(1, drawn),
    turn: mean(group.filter((row) => row.turnPlayed >= 0).map((row) => row.turnPlayed)),
  };
}

const lines: string[] = [];
const out = (text = ''): void => void lines.push(text);

function table(title: string, groups: readonly (readonly [string, readonly Row[]])[]): void {
  out(`#### ${title}`);
  out();
  out('| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |');
  out('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const [name, group] of groups) {
    if (group.length === 0) continue;
    const s = summarize(group);
    out(`| ${name} | ${s.cards} | ${s.games} | ${pts(s.gain)} (±${fmt(s.se * 100, 1)}) | ${sgn(s.margin, 2)} | ${pctp(s.playGivenDrawn)} | ${pts(s.gainWhenPlayed)} | ${sgn(s.marginWhenPlayed, 2)} | ${fmt(s.turn, 1)} |`);
  }
  out();
}

const bucket = <T,>(items: readonly T[], key: (item: T) => string): Map<string, T[]> => {
  const map = new Map<string, T[]>();
  for (const item of items) map.set(key(item), [...(map.get(key(item)) ?? []), item]);
  return map;
};
const generation = (id: string): string => (Number(id) <= 151 ? 'Kanto (1-151)' : Number(id) <= 251 ? 'Johto (152-251)' : Number(id) <= 386 ? 'Hoenn (252-386)' : 'Sinnoh (387-493)');

/** Todas las tablas de grupos para un conjunto de filas (la IA juega como siempre, o la carta se juega en cuanto se puede). */
function groupTables(group: readonly Row[]): void {
  table('Por coste', [1, 2, 3].map((cost) => [`Coste ${cost}`, group.filter((row) => card(row.id).cost === cost)] as const));
  table('Por poder base (dentro de su coste)', [1, 2, 3].flatMap((cost) =>
    [...bucket(group.filter((row) => card(row.id).cost === cost), (row) => String(card(row.id).power)).entries()]
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([power, rowsOfPower]) => [`Coste ${cost}, poder ${power}`, rowsOfPower] as const)));
  const withAbility = group.filter((row) => card(row.id).ability !== undefined);
  table('Con y sin habilidad', [['Sin habilidad', group.filter((row) => card(row.id).ability === undefined)], ['Con habilidad', withAbility]]);
  table('Por tipo de habilidad', [...bucket(withAbility, (row) => card(row.id).ability!.type).entries()].sort((a, b) => b[1].length - a[1].length).map(([type, rowsOfType]) => [type, rowsOfType] as const));
  table('Por tipo de Pokémon', [...bucket(group, (row) => card(row.id).primaryType ?? '(sin tipo)').entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([type, rowsOfType]) => [type, rowsOfType] as const));
  table('Por tamaño del área de influencia', [...bucket(group, (row) => String(card(row.id).influencePattern.length)).entries()].sort((a, b) => Number(a[0]) - Number(b[0])).map(([size, rowsOfSize]) => [`${size} casillas`, rowsOfSize] as const));
  table('Por región', [...bucket(group, (row) => generation(row.id)).entries()].map(([name, rowsOfRegion]) => [name, rowsOfRegion] as const));
}

function leaders(group: readonly Row[], cost: number, count = 8): void {
  const items = group.filter((row) => card(row.id).cost === cost).map((row) => ({ row, gain: row.gain / row.games })).sort((a, b) => b.gain - a.gain);
  const show = (list: typeof items): void => {
    out('| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |');
    out('|---|---:|---|---:|---:|---:|---:|');
    for (const { row, gain } of list) {
      const c = card(row.id);
      out(`| ${c.name} (#${c.id}) | ${c.power} | ${ability(c.id)} | ${pts(gain)} | ${sgn(row.marginGain / row.games, 2)} | ${pctp(row.playedGames / Math.max(1, row.drawnGames))} | ${fmt(row.turnPlayed, 1)} |`);
    }
    out();
  };
  out(`##### Coste ${cost}: mejores ${count}`); out(); show(items.slice(0, count));
  out(`##### Coste ${cost}: peores ${count}`); out(); show(items.slice(-count).reverse());
}

const SPECIAL = ['BACKLASH', 'CLEAR_SKY', 'PHOENIX_PACT', 'RESET', 'BLESSING', 'TRANSFORM'];
function specials(group: readonly Row[]): void {
  out('| Carta | Poder | Habilidad | Aporte | Margen | Se juega (si la roba) | Turno | Destruye rivales | Destruye propias | Mejoras / debilitaciones por partida jugada |');
  out('|---|---:|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const row of group.filter((entry) => SPECIAL.includes(card(entry.id).ability?.type ?? '') || ['150', '250', '384', '493'].includes(entry.id))) {
    const c = card(row.id);
    const played = Math.max(1, row.playedGames);
    out(`| ${c.name} (#${c.id}) | ${c.power} | ${ability(c.id)} | ${pts(row.gain / row.games)} (±${fmt(Math.sqrt(0.5 / row.games) * 100, 1)}) | ${sgn(row.marginGain / row.games, 2)} | ${pctp(row.playedGames / Math.max(1, row.drawnGames))} | ${fmt(row.turnPlayed, 1)} | ${fmt(row.destroyedRival / played, 2)} | ${fmt(row.destroyedOwn / played, 2)} | ${fmt(row.buffs / played, 1)} / ${fmt(row.debuffs / played, 1)} |`);
  }
  out();
}

const cardSE = (row: Row): number => Math.sqrt(0.5 / Math.max(1, row.games)) * 100;
const total = summarize(single);
const totalForced = summarize(forced);

out('# Informe de balance: Sangre de Kanto');
out();
out('Partidas IA contra IA con las reglas y la IA reales del juego (`chooseBestMove` en ambos bandos). Para cada carta se juegan partidas **pareadas**: misma semilla, mismo rival y mismo primer jugador; una con el mazo base de P1 (control) y otra con la carta puesta en lugar de otra del mismo coste (en la misma posición del mazo, así que se roba en el mismo momento). El aporte es la diferencia de resultado entre las dos (victoria = 1, empate = 0,5, en puntos porcentuales, pp).');
out();
out('Dos formas de jugar la carta probada:');
out('- **IA normal**: la decide la IA como siempre (puede descartarla o llegar tarde con ella). Mide lo que la carta rinde en una partida real de la IA.');
out('- **Forzada**: P1 la juega en cuanto es legal. Mide su fuerza intrínseca y garantiza que se juegue (la IA normal casi nunca juega las de coste 3).');
out();

out('## 1. Cobertura');
out();
const tested = catalog.map((item) => ({ item, normal: single.find((row) => row.id === item.id), force: forced.find((row) => row.id === item.id) }));
const plays = (entry: (typeof tested)[number]): number => (entry.normal?.playedGames ?? 0) + (entry.force?.playedGames ?? 0);
const lowPlayed = tested.filter((entry) => plays(entry) < 2);
out(`- Cartas probadas: **${tested.filter((entry) => entry.normal !== undefined).length} de ${catalog.length}** con la IA normal (${total.games} pares = ${total.games * 2} partidas) y **${tested.filter((entry) => entry.force !== undefined).length} de ${catalog.length}** en modo forzado (${totalForced.games} pares = ${totalForced.games * 2} partidas).`);
out(`- Pares de partidas por carta: ${Math.min(...single.map((row) => row.games))} (IA normal) y ${forced.length > 0 ? Math.min(...forced.map((row) => row.games)) : 0} (forzado).`);
out(`- Veces que se ha jugado cada carta (suma de ambos modos): mínimo **${Math.min(...tested.map(plays))}**, mediana **${[...tested.map(plays)].sort((a, b) => a - b)[Math.floor(tested.length / 2)]}**.`);
out(`- Cartas jugadas **menos de 2 veces**: **${lowPlayed.length}**${lowPlayed.length > 0 ? ' (' + lowPlayed.map((entry) => `${entry.item.name} ${plays(entry)}`).join(', ') + ')' : ' (objetivo cumplido: todas se han jugado al menos 2 veces)'}.`);
out(`- Cartas con evolución probadas con pareja (2 copias): **${pair.length}**.`);
out();
out(`Margen de error: el aporte de una carta suelta tiene un error estándar de unos ±${fmt(Math.sqrt(0.5 / Math.max(1, Math.min(...single.map((row) => row.games)))) * 100, 1)} pp, así que la lectura fiable está en los **grupos** (decenas de cartas); las listas de cartas sueltas señalan candidatas a revisar, no sentencias.`);
out();

out('## 2. IA normal: qué aporta cada grupo de cartas');
out();
out('El aporte es respecto a una carta cualquiera del mismo coste, por lo que la media global es 0 por construcción: lo que importa es qué grupos quedan por encima o por debajo.');
out();
groupTables(single);

out('## 3. IA normal: cartas sueltas');
out();
for (const cost of [1, 2, 3]) leaders(single, cost);

out('## 4. IA normal: habilidades únicas y handicaps');
out();
specials(single);

if (forced.length > 0) {
  out('## 5. Forzada (la carta se juega en cuanto se puede): fuerza intrínseca');
  out();
  groupTables(forced);
  out('### Cartas sueltas (forzada)');
  out();
  for (const cost of [1, 2, 3]) leaders(forced, cost);
  out('### Habilidades únicas y handicaps (forzada)');
  out();
  specials(forced);
  const outliers = forced.filter((row) => Math.abs(row.gain / row.games) * 100 > 3 * cardSE(row));
  out(`### Valores atípicos (forzada)`);
  out();
  out(`${outliers.length} de ${forced.length} cartas se salen más de 3 errores estándar de la media (con 493 cartas se esperarían ~1 por puro azar).`);
  out();
  out('| Carta | Coste | Poder | Habilidad | Aporte | Error | Margen |');
  out('|---|---:|---:|---|---:|---:|---:|');
  for (const row of outliers.sort((a, b) => b.gain / b.games - a.gain / a.games)) out(`| ${card(row.id).name} (#${row.id}) | ${card(row.id).cost} | ${card(row.id).power} | ${ability(row.id)} | ${pts(row.gain / row.games)} | ±${fmt(cardSE(row), 1)} | ${sgn(row.marginGain / row.games, 2)} |`);
  out();
}

out('## 6. Evolución');
out();
out('Probadas con **dos copias** (id e id#2) en lugar de una carta del mismo coste, comparadas con el mazo base. La pareja ocupa 2 huecos del mazo; evolucionar es jugar la segunda copia sobre la primera en el tablero.');
out();
if (pair.length > 0) {
  const ps = summarize(pair);
  const evolutions = pair.reduce((sum, row) => sum + row.evolved, 0);
  const singleOfPair = single.filter((row) => pair.some((entry) => entry.id === row.id));
  const s1 = summarize(singleOfPair);
  out(`- Parejas probadas: **${pair.length}** cartas, ${ps.games} pares de partidas. Aporte medio de llevar la pareja: **${pts(ps.gain)}** (±${fmt(ps.se * 100, 1)}), margen ${sgn(ps.margin, 2)}.`);
  out(`- Las mismas cartas con **una sola copia**: ${pts(s1.gain)} (±${fmt(s1.se * 100, 1)}), margen ${sgn(s1.margin, 2)}.`);
  out(`- Evoluciones hechas en total: **${evolutions}** (una cada ${fmt(ps.games / Math.max(1, evolutions), 1)} partidas con pareja).`);
  out();
  const evoTable = (title: string, group: readonly Row[]): void => {
    if (group.length === 0) return;
    const s = summarize(group);
    const evo = group.reduce((sum, row) => sum + row.evolved, 0);
    out(`| ${title} | ${group.length} | ${pts(s.gain)} (±${fmt(s.se * 100, 1)}) | ${sgn(s.margin, 2)} | ${fmt(evo / s.games, 2)} | ${pctp(s.playGivenDrawn)} |`);
  };
  out('| Grupo | Cartas | Aporte de la pareja | Margen | Evoluciones por partida | Se juega (si la roba) |');
  out('|---|---:|---:|---:|---:|---:|');
  for (const cost of [1, 2, 3]) evoTable(`Coste ${cost}`, pair.filter((row) => card(row.id).cost === cost));
  evoTable('Líneas de 3 etapas (su forma final ya no evoluciona: la pareja solo llega a la etapa 2)', pair.filter((row) => !hasEvolution(Number(row.id))));
  out();
  const neverEvolved = pair.filter((row) => row.evolved === 0);
  out(`- Parejas en las que no llegó a producirse **ninguna** evolución: **${neverEvolved.length}**${neverEvolved.length > 0 ? ' (' + neverEvolved.slice(0, 12).map((row) => card(row.id).name).join(', ') + (neverEvolved.length > 12 ? '…' : '') + ')' : ''}.`);
  out();
  const sortedPairs = pair.map((row) => ({ row, gain: row.gain / row.games })).sort((a, b) => b.gain - a.gain);
  const pairTable = (list: typeof sortedPairs): void => {
    out('| Carta | Coste | Poder | Aporte pareja | Evoluciones por partida | Se juega |');
    out('|---|---:|---:|---:|---:|---:|');
    for (const { row, gain } of list) out(`| ${card(row.id).name} (#${row.id}) | ${card(row.id).cost} | ${card(row.id).power} | ${pts(gain)} | ${fmt(row.evolved / row.games, 2)} | ${pctp(row.playedGames / Math.max(1, row.drawnGames))} |`);
    out();
  };
  out('**Parejas que más aportan**'); out(); pairTable(sortedPairs.slice(0, 10));
  out('**Parejas que menos aportan**'); out(); pairTable(sortedPairs.slice(-10).reverse());
}

out('## 7. Cartas que la IA casi no juega');
out();
const rarely = single.filter((row) => row.drawnGames > 0 && row.playedGames / row.drawnGames < 0.25);
const rarelyByCost = [1, 2, 3].map((cost) => `coste ${cost}: ${rarely.filter((row) => card(row.id).cost === cost).length} de ${single.filter((row) => card(row.id).cost === cost).length}`);
out(`${rarely.length} cartas se juegan en menos de una de cada cuatro partidas en las que se roban (${rarelyByCost.join('; ')}).`);
out();

writeFileSync(outFile ?? `${dir}/informe.md`, lines.join('\n'));
process.stdout.write(`informe: ${lines.length} líneas\n`);
