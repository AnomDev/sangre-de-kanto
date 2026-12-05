import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { installBrowser, loadModule, textOf } from './_ui.ts';
import { catalog } from './_util.ts';

const pick = (ids: readonly string[]) => ids.map((id, index) => ({ card: catalog.find((card) => card.id === id) as (typeof catalog)[number], isNew: index === 0, copies: 1, last: index === ids.length - 1 }));
const cards = pick(['25', '6', '150', '1', '4']);

async function render(seen: number): Promise<string> {
  const handle = installBrowser({ touch: true, width: 360, height: 640 });
  try {
    const module = await loadModule<{ SeenStrip: unknown }>('src/components/PackOpening.tsx');
    return renderToStaticMarkup(createElement(module.SeenStrip as never, { cards, seen } as never));
  } finally {
    handle.uninstall();
  }
}

const count = (html: string, pattern: RegExp): number => (html.match(pattern) ?? []).length;

test('SOBRE: la tira reserva un hueco por carta desde el principio (la carta grande no se mueve) y rellena los vistos', async () => {
  for (const seen of [0, 1, 3, 5]) {
    const html = await render(seen);
    assert.equal(count(html, /data-pack-slot=/g), 5, `${seen} vistos: siempre cinco huecos`);
    assert.equal(count(html, /data-pack-slot="full"/g), seen);
    assert.equal(count(html, /data-pack-slot="empty"/g), 5 - seen);
  }
});

test('SOBRE: cada carta vista de la tira enseña su nombre, su coste y su poder, y es bastante más grande que antes', async () => {
  const html = await render(3);
  const text = textOf(html);
  for (const card of cards.slice(0, 3)) {
    assert.ok(text.includes(card.card.name), `falta el nombre de ${card.card.name}`);
    assert.ok(html.includes(`data-pack-card="${card.card.id}"`));
  }
  assert.ok(!text.includes(cards[4].card.name), 'las que aún no se han visto no se enseñan');
  assert.equal(count(html, /data-pack-mini-power/g), 3);
  assert.equal(count(html, /data-pack-mini-name/g), 3);
  assert.equal(count(html, /data-cost="/g), 3, 'el coste de cada una');
  assert.ok(!html.includes('w-[2.15rem]') && !html.includes('h-12'), 'ya no es la miniatura de 34 × 48 px');
  assert.ok(html.includes('min(16vw, 5.5rem, 11vh)'), 'ancho que cabe cinco en un móvil estrecho');
  assert.ok(html.includes('aria-hidden="true"'), 'es decorativa para lectores de pantalla (la carta grande ya se lee)');
});

test('SOBRE: la carta nueva se marca también en la tira', async () => {
  const html = await render(2);
  assert.equal(count(html, /¡Nueva!/g), 1, 'solo la primera es nueva');
});

test('SOBRE: la tira de abajo espera a que acabe la animación de la carta de arriba (más tiempo si es poderosa)', async () => {
  const handle = installBrowser({ touch: false, width: 1280, height: 800 });
  try {
    const module = await loadModule<{ stripDelayMs: (entry: unknown) => number }>('src/components/PackOpening.tsx');
    const normal = pick(['25'])[0];
    const powerful = pick(['150'])[0];
    const legendary = pick(['144'])[0];
    const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
    const seconds = (pattern: RegExp): number => Number((css.match(pattern) ?? [])[1] ?? Number.NaN) * 1000;
    const flip = seconds(/\.pack-card-inner\s*\{[^}]*transition:\s*transform\s+([\d.]+)s/);
    const slowFlip = seconds(/\.pack-card-slow\s*\{\s*transition-duration:\s*([\d.]+)s/);
    const unveilRule = (css.match(/\.pack-unveil\s*\{[^}]*animation:\s*pack-unveil\s+([\d.]+)s\s+\S+\s+([\d.]+)s/) ?? []).slice(1).map((value) => Number(value) * 1000);
    const [unveil, unveilDelay] = unveilRule;
    assert.ok(flip > 0 && slowFlip > 0 && unveil > 0, 'se han leído las duraciones del CSS');
    assert.ok(module.stripDelayMs(normal) >= flip, 'una carta normal espera a que termine el giro');
    assert.ok(module.stripDelayMs(powerful) >= slowFlip && module.stripDelayMs(powerful) >= unveilDelay + unveil, 'una poderosa espera al giro lento y a la cortinilla');
    assert.equal(module.stripDelayMs(legendary), module.stripDelayMs(powerful), 'las legendarias también');
    assert.ok(module.stripDelayMs(powerful) > module.stripDelayMs(normal));
    assert.ok(module.stripDelayMs(powerful) < 3000, 'sigue siendo un retraso corto');
  } finally {
    handle.uninstall();
  }
});
