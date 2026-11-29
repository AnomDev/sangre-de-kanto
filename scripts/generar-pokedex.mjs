/*
 * Genera src/game/pokedexData.ts: las 151 estadisticas base de la primera generacion, para que el juego arranque sin descargar nada de PokeAPI.
 *
 *   node scripts/generar-pokedex.mjs [fichero.json]
 *
 * Sin argumentos descarga los 151 Pokemon de PokeAPI (hace falta internet). Con un fichero JSON (un array con {id, name, stats, types}, como
 * tests/fixtures/pokedex-gen1.json) lo lee de ahi. Solo hay que volver a ejecutarlo si cambian los datos de origen.
 */
import { readFile, writeFile } from 'node:fs/promises';

const { summarizePokemon, POKEDEX_SIZE } = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));

const STATS = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'];
const source = process.argv[2];

async function load() {
  if (source !== undefined) return JSON.parse(await readFile(source, 'utf8'));
  const result = [];
  for (let id = 1; id <= POKEDEX_SIZE; id++) {
    const response = await fetch(`https://pokeapi.co/api/v2/pokemon/${id}`);
    if (!response.ok) throw new Error(`PokeAPI respondio ${response.status} para el Pokemon ${id}`);
    result.push(await response.json());
    if (id % 25 === 0) console.log(`  ${id}/${POKEDEX_SIZE}`);
  }
  return result;
}

const summaries = (await load()).map((raw) => summarizePokemon(raw)).sort((a, b) => a.id - b.id);
if (summaries.length !== POKEDEX_SIZE || summaries.some((entry, index) => entry.id !== index + 1)) throw new Error(`Se esperaban los Pokemon 1..${POKEDEX_SIZE} sin huecos`);

const rows = summaries.map((entry) => {
  const stat = (name) => entry.stats.find((item) => item.stat.name === name)?.base_stat;
  const values = STATS.map(stat);
  if (values.some((value) => !Number.isInteger(value) || value < 1)) throw new Error(`Estadisticas incompletas en ${entry.name}`);
  const types = [...entry.types].sort((a, b) => a.slot - b.slot).map((item) => item.type.name);
  return `  [${entry.id}, '${entry.name}', ${values.join(', ')}, ${types.map((type) => `'${type}'`).join(', ')}],`;
});

const text = `/*
 * GENERADO por scripts/generar-pokedex.mjs a partir de PokeAPI. No editar a mano.
 * Cada fila: [numero, nombre de la API, hp, ataque, defensa, ataque especial, defensa especial, velocidad, tipo principal, tipo secundario?].
 */
export type PokedexRow = readonly [number, string, number, number, number, number, number, number, string, string?];

export const POKEDEX_ROWS: readonly PokedexRow[] = [
${rows.join('\n')}
];
`;
await writeFile(new URL('../src/game/pokedexData.ts', import.meta.url), text);
console.log(`Escritas ${rows.length} filas en src/game/pokedexData.ts (${text.length} bytes)`);
