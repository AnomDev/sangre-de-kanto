/*
 * Descarga los sprites de 96 px de los Pokémon (los del repositorio de PokeAPI) a public/sprites/{id}.png, para que viajen dentro de la app y se vean sin conexión.
 * Solo baja los que faltan; con `--force` los vuelve a bajar todos. Uso: node scripts/descargar-sprites.mjs [total]  (por omisión, 493, el tamaño de la Pokédex)
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TOTAL = Number(process.argv.find((arg) => /^\d+$/.test(arg))) || 493;
const FORCE = process.argv.includes('--force');
const CONCURRENCY = 8;
const RETRIES = 3;
const SOURCE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';
const OUT = fileURLToPath(new URL('../public/sprites/', import.meta.url));
const PNG = [0x89, 0x50, 0x4e, 0x47];

mkdirSync(OUT, { recursive: true });

async function download(id) {
  const file = `${OUT}${id}.png`;
  if (!FORCE && existsSync(file)) return 'ya estaba';
  let lastError = 'desconocido';
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const response = await fetch(`${SOURCE}/${id}.png`, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length < 100 || !PNG.every((byte, index) => bytes[index] === byte)) throw new Error('no es un PNG');
      writeFileSync(file, bytes);
      return 'descargado';
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }
  }
  throw new Error(`#${id}: ${lastError}`);
}

const queue = Array.from({ length: TOTAL }, (_, index) => index + 1);
const summary = { descargado: 0, 'ya estaba': 0 };
const failures = [];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      try {
        summary[await download(id)]++;
      } catch (error) {
        failures.push(error.message);
      }
    }
  }),
);

console.log(`Sprites: ${summary.descargado} descargados, ${summary['ya estaba']} ya estaban, ${failures.length} con error.`);
if (failures.length > 0) {
  console.log(failures.sort().join('\n'));
  process.exitCode = 1;
}
