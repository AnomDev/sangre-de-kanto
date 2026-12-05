/*
 * Genera el logotipo: el sprite oficial de Porygon (assets/porygon-137.png) sujetando un abanico de cartas.
 * Salida: src/assets/logo.png (transparente), los iconos de la web y los originales de assets/ para `capacitor-assets`.
 * Uso: node scripts/generar-logo.mjs
 */
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const root = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const SIZE = 512;
const OUTLINE = '#141414';

function card(angle, face, accent) {
  return `
  <g transform="rotate(${angle} 262 400) translate(0 24)">
    <rect x="212" y="215" width="100" height="150" rx="12" fill="#f8fafc" stroke="${OUTLINE}" stroke-width="5"/>
    <rect x="222" y="225" width="80" height="130" rx="7" fill="${face}"/>
    <rect x="222" y="225" width="80" height="26" rx="7" fill="${accent}"/>
    <circle cx="262" cy="297" r="21" fill="#f8fafc" fill-opacity="0.9"/>
    <path d="M262 281 l5 11 12 1 -9 8 3 12 -11 -6 -11 6 3 -12 -9 -8 12 -1z" fill="${accent}"/>
  </g>`;
}

const cards = `
  ${card(-26, '#7f1d1d', '#f87171')}
  ${card(0, '#78350f', '#fbbf24')}
  ${card(26, '#1e3a8a', '#60a5fa')}
  <g stroke="${OUTLINE}" stroke-width="5" stroke-linejoin="round">
    <polygon points="222,386 302,386 316,372 236,372" fill="#cdeef1"/>
    <polygon points="222,386 302,386 296,424 228,424" fill="#8fd0d8"/>
    <polygon points="302,386 316,372 310,410 296,424" fill="#4f9aa6"/>
  </g>`;

const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">${cards}</svg>`);

const porygon = await sharp(root('assets/porygon-137.png')).resize(430, 430).toBuffer();

const logo = await sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([
    { input: porygon, left: 8, top: 14 },
    { input: overlay, left: 0, top: 0 },
  ])
  .png()
  .toBuffer();

async function withBackground(size, scale) {
  const inner = Math.round(size * scale);
  const mark = await sharp(logo).resize(inner, inner).toBuffer();
  const background = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><radialGradient id="g" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#1b2f55"/><stop offset="1" stop-color="#050b18"/></radialGradient></defs><rect width="${size}" height="${size}" fill="url(#g)"/></svg>`,
  );
  const offset = Math.round((size - inner) / 2);
  return sharp(background).composite([{ input: mark, left: offset, top: offset }]).png().toBuffer();
}

const write = async (path, buffer) => sharp(buffer).toFile(root(path));

await write('src/assets/logo.png', logo);
await write('public/icon-512.png', await withBackground(512, 0.86));
await write('public/icon-192.png', await withBackground(192, 0.86));
await write('public/apple-touch-icon.png', await withBackground(180, 0.86));
await write('assets/icon-only.png', await withBackground(1024, 0.86));
await write('assets/icon-foreground.png', await sharp(logo).resize(680, 680).extend({ top: 172, bottom: 172, left: 172, right: 172, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer());
console.log('Logotipo generado.');
