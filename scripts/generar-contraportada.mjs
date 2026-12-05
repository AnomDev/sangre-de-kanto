/*
 * Genera la contraportada de las cartas de los sobres: el logotipo (Porygon con las cartas) pasado a línea, solo trazos y sin relleno, como una figura geométrica.
 * Se saca del propio logo (src/assets/logo.png): contorno de la silueta, trazos oscuros del dibujo y bordes entre las facetas de color.
 * Salida: src/assets/card-back.png (transparente). Uso: node scripts/generar-contraportada.mjs
 */
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const root = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const SIZE = 1024;
const STROKE = [186, 230, 253];

const { data, info } = await sharp(root('src/assets/logo.png')).resize(SIZE, SIZE).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width;
const H = info.height;
const alpha = new Float32Array(W * H);
const lum = new Float32Array(W * H);
for (let index = 0; index < W * H; index++) {
  alpha[index] = data[index * 4 + 3] / 255;
  lum[index] = 0.3 * data[index * 4] + 0.59 * data[index * 4 + 1] + 0.11 * data[index * 4 + 2];
}
const channel = (x, y, c) => data[(y * W + x) * 4 + c];

/** Un píxel cuenta como trazo solo si es fino: si a su alrededor (radio `R`) casi todo es oscuro, es un relleno (el cuerpo de una carta) y no una línea. */
const R = 7;
const thin = (x, y) => {
  let dark = 0;
  let total = 0;
  for (let dy = -R; dy <= R; dy += 2) {
    for (let dx = -R; dx <= R; dx += 2) {
      const j = (y + dy) * W + (x + dx);
      total++;
      if (alpha[j] > 0.5 && lum[j] < 90) dark++;
    }
  }
  return dark / total < 0.55;
};

const out = Buffer.alloc(W * H * 4);
for (let y = R + 1; y < H - R - 1; y++) {
  for (let x = R + 1; x < W - R - 1; x++) {
    const i = y * W + x;
    let line = false;
    if (alpha[i] > 0.5 && lum[i] < 90 && thin(x, y)) line = true;
    if (Math.abs(alpha[i + 1] - alpha[i - 1]) + Math.abs(alpha[i + W] - alpha[i - W]) > 0.9) line = true;
    if (!line && alpha[i] > 0.9) {
      let gradient = 0;
      for (let c = 0; c < 3; c++) gradient += Math.hypot(channel(x + 2, y, c) - channel(x - 2, y, c), channel(x, y + 2, c) - channel(x, y - 2, c));
      if (gradient > 140) line = true;
    }
    if (line) {
      out[i * 4] = STROKE[0];
      out[i * 4 + 1] = STROKE[1];
      out[i * 4 + 2] = STROKE[2];
      out[i * 4 + 3] = 255;
    }
  }
}
await sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toFile(root('src/assets/card-back.png'));
console.log('Contraportada generada.');
