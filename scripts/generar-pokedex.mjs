/*
 * Genera src/game/pokedexData.ts: las estadisticas base de los 493 Pokemon de las cuatro primeras generaciones (Kanto, Johto, Hoenn y Sinnoh), sus lineas
 * evolutivas y cuales son bebes, legendarios o singulares, para que el juego arranque sin descargar nada de PokeAPI.
 *
 *   node scripts/generar-pokedex.mjs [fichero-con-los-datos.json] [--guardar tests/fixtures/pokedex.json]
 *
 * Sin fichero descarga de PokeAPI cada Pokemon (/pokemon) y cada especie (/pokemon-species): hace falta internet (unas 990 peticiones). Con un fichero
 * JSON (un array de {id, name, stats, types, species: {evolvesFrom, baby, legendary, mythical}}, como el que escribe `--guardar`) lo lee de ahi. Con
 * `--guardar` escribe ese fichero, que usan las pruebas. Solo hay que volver a ejecutarlo si cambian los datos de origen.
 *
 * Las evoluciones se deducen de `evolves_from_species` de cada especie: asi salen las ramas (Eevee, Tyrogue, Poliwhirl...) y los bebes (Pichu, Cleffa...) sin
 * tablas a mano. Se descartan las que llevan a un Pokemon fuera de los 493 (de generaciones posteriores).
 */
import { readFile, writeFile } from 'node:fs/promises';

const { summarizePokemon, POKEDEX_SIZE } = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));

const STATS = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'];
const args = process.argv.slice(2);
const saveIndex = args.indexOf('--guardar');
const saveTo = saveIndex >= 0 ? args[saveIndex + 1] : undefined;
const source = args.find((arg, index) => !arg.startsWith('--') && index !== (saveIndex >= 0 ? saveIndex + 1 : -1));

const speciesNumber = (url) => Number(/\/(\d+)\/?$/.exec(url ?? '')?.[1] ?? NaN);

async function fetchJson(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`PokeAPI respondio ${response.status} para ${url}`);
      return await response.json();
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }
  }
  return undefined;
}

async function download() {
  const ids = Array.from({ length: POKEDEX_SIZE }, (_, index) => index + 1);
  const result = new Array(ids.length);
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < ids.length) {
      const index = next++;
      const id = ids[index];
      const [pokemon, species] = await Promise.all([fetchJson(`https://pokeapi.co/api/v2/pokemon/${id}`), fetchJson(`https://pokeapi.co/api/v2/pokemon-species/${id}`)]);
      const summary = summarizePokemon(pokemon);
      result[index] = {
        ...summary,
        species: {
          evolvesFrom: species.evolves_from_species === null ? null : speciesNumber(species.evolves_from_species.url),
          baby: species.is_baby === true,
          legendary: species.is_legendary === true,
          mythical: species.is_mythical === true,
        },
      };
      if (++done % 50 === 0) console.log(`  ${done}/${ids.length}`);
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  return result;
}

const entries = (source === undefined ? await download() : JSON.parse(await readFile(source, 'utf8'))).sort((a, b) => a.id - b.id);
if (entries.length !== POKEDEX_SIZE || entries.some((entry, index) => entry.id !== index + 1)) throw new Error(`Se esperaban los Pokemon 1..${POKEDEX_SIZE} sin huecos`);
if (entries.some((entry) => entry.species === undefined)) throw new Error('Faltan los datos de especie (evoluciones, bebes, legendarios): vuelve a descargar sin fichero');

if (saveTo !== undefined) {
  await writeFile(saveTo, JSON.stringify(entries));
  console.log(`Guardado ${saveTo} (${entries.length} Pokemon)`);
}

const rows = entries.map((entry) => {
  const summary = summarizePokemon(entry);
  const stat = (name) => summary.stats.find((item) => item.stat.name === name)?.base_stat;
  const values = STATS.map(stat);
  if (values.some((value) => !Number.isInteger(value) || value < 1)) throw new Error(`Estadisticas incompletas en ${summary.name}`);
  const types = [...summary.types].sort((a, b) => a.slot - b.slot).map((item) => item.type.name);
  return `  [${summary.id}, '${summary.name}', ${values.join(', ')}, ${types.map((type) => `'${type}'`).join(', ')}],`;
});

const links = entries.filter((entry) => Number.isInteger(entry.species.evolvesFrom) && entry.species.evolvesFrom >= 1 && entry.species.evolvesFrom <= POKEDEX_SIZE).map((entry) => [entry.species.evolvesFrom, entry.id]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const numbers = (pick) => entries.filter((entry) => pick(entry.species)).map((entry) => entry.id);
const list = (items) => `[${items.join(', ')}]`;
const wrapped = links.map(([from, to]) => `[${from}, ${to}]`).reduce((lines, link) => {
  const last = lines[lines.length - 1];
  if (last !== undefined && last.length + link.length < 140) lines[lines.length - 1] = `${last} ${link},`;
  else lines.push(`${link},`);
  return lines;
}, []);

const text = `/*
 * GENERADO por scripts/generar-pokedex.mjs a partir de PokeAPI. No editar a mano.
 * Cada fila: [numero, nombre de la API, hp, ataque, defensa, ataque especial, defensa especial, velocidad, tipo principal, tipo secundario?].
 */
export type PokedexRow = readonly [number, string, number, number, number, number, number, number, string, string?];

export const POKEDEX_ROWS: readonly PokedexRow[] = [
${rows.join('\n')}
];

/** Lineas evolutivas dentro de estos Pokemon: [forma anterior, forma siguiente]. Un Pokemon puede aparecer varias veces como anterior (Eevee, Tyrogue...). */
export const EVOLUTION_LINKS: readonly (readonly [number, number])[] = [
  ${wrapped.join('\n  ')}
];

/** Bebes (Pichu, Cleffa...): evolucionan a un Pokemon de otra generacion. */
export const BABY_NUMBERS: readonly number[] = ${list(numbers((species) => species.baby))};

/** Legendarios (las aves, los perros, los golems, las tres bestias...). */
export const LEGENDARY_NUMBERS: readonly number[] = ${list(numbers((species) => species.legendary))};

/** Singulares (Mew, Celebi, Jirachi, Deoxys). */
export const MYTHICAL_NUMBERS: readonly number[] = ${list(numbers((species) => species.mythical))};
`;
await writeFile(new URL('../src/game/pokedexData.ts', import.meta.url), text);
console.log(`Escritas ${rows.length} filas, ${links.length} evoluciones, ${numbers((s) => s.baby).length} bebes y ${numbers((s) => s.legendary || s.mythical).length} legendarios en src/game/pokedexData.ts (${text.length} bytes)`);
