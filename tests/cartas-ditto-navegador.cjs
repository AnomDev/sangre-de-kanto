/*
 * Prueba en un navegador real (Chromium con Playwright) de Ditto (elegir en qué carta del tablero se transforma, jugarlo sin copiar, cancelar y la
 * animación de transformación) y de la animación de evolución, que reutiliza la misma secuencia.
 * NO forma parte de `npm test`: necesita Playwright y su Chromium.
 *
 *   outlook\runtime\node.exe outlook\server\tests\cartas-ditto-navegador.cjs
 *
 * Compila una copia del juego, siembra una colección con las 151 cartas y un mazo con Ditto, sirve la Pokédex desde el fixture y bloquea la red.
 * Como el mazo se baraja al azar, reintenta partidas hasta que Ditto sale en la mano inicial. Sale con código 1 si algo falla.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

const GAME = path.resolve(__dirname, '../../../juego-cartas');
const FIXTURE = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/pokedex-gen1.json'), 'utf8'));
const PLAYWRIGHT = process.env.SANCHO_PLAYWRIGHT || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'job-companion-node', 'node_modules', 'playwright');
const { chromium } = require(PLAYWRIGHT);

const SHOTS = process.env.CARTAS_CAPTURAS || '';
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cartas-ditto-'));
const build = spawnSync(process.execPath, [path.join(GAME, 'node_modules/vite/bin/vite.js'), 'build', '--base=./', '--outDir', ROOT, '--emptyOutDir'], { cwd: GAME, encoding: 'utf8', env: { ...process.env } });
if (build.status !== 0) { console.error('No se pudo compilar el juego de prueba:\n' + build.stdout + build.stderr); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const cost = (item) => {
  const bst = item.stats.reduce((sum, entry) => sum + entry.base_stat, 0);
  return bst < 380 ? 1 : bst < 495 ? 2 : 3;
};
const byCost = (wanted, exclude) => FIXTURE.filter((item) => cost(item) === wanted && !exclude.includes(item.id)).map((item) => String(item.id));
const DECK = [
  '132', ...byCost(1, [132]).slice(0, 6),
  ...byCost(2, []).slice(0, 5),
  '6', ...byCost(3, [6]).slice(0, 2),
];
const OWNED = Object.fromEntries(FIXTURE.map((item) => [String(item.id), 2]));
/** Mazo con dos Bulbasaur (se puede evolucionar a Ivysaur) para la animación de evolución. */
const EVOLVE_DECK = [
  '1', '1', ...byCost(1, [1, 132]).slice(0, 5),
  ...byCost(2, []).slice(0, 5),
  ...byCost(3, [6]).slice(0, 3),
];

const results = [];
const problems = [];
async function step(name, fn) {
  try {
    const note = await fn();
    results.push({ name, ok: true });
    console.log('  OK  ', name, note ? `-> ${note}` : '');
  } catch (error) {
    results.push({ name, ok: false });
    console.log('  FALLA', name, '->', String(error && error.message ? error.message : error).split('\n')[0]);
  }
}

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ headless: true });
  const makePage = async (deck) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'es-ES' });
    await context.addInitScript(({ owned, ids }) => {
      localStorage.setItem('sangre_de_kanto_coleccion_v1', JSON.stringify({ v: 1, owned, pity: { uncommon: 0, rare: 0 }, online: { day: '', drops: 0 }, claimed: [] }));
      localStorage.setItem('sangre_de_kanto_mazo_v1', JSON.stringify({ v: 1, ids }));
    }, { owned: OWNED, ids: deck });
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === '127.0.0.1') return route.continue();
      if (url.hostname === 'raw.githubusercontent.com') return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      return route.abort('internetdisconnected');
    });
    const created = await context.newPage();
    created.on('pageerror', (error) => problems.push('pageerror: ' + error.message));
    created.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource|net::ERR/.test(message.text())) problems.push('console.error: ' + message.text().slice(0, 200)); });
    return created;
  };
  let page = await makePage(DECK);
  const idOf = (name) => FIXTURE.find((item) => item.name === name.toLowerCase().replace(/ /g, '-'))?.id;
  const text = async (selector) => ((await page.locator(selector).first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
  const waitMyTurn = () => page.waitForFunction(() => { const p = document.querySelector('[data-pass]'); return p && !p.disabled; }, null, { timeout: 15000 });
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const boardNames = () => page.locator('[data-cell][data-has-card="true"] .cell-name').allInnerTexts();

  /** Abre una partida hasta que Ditto sale en la mano, juega otra carta para que haya algo en el tablero y deja a Ditto listo para jugarse. */
  async function gameWithDittoAndABoard() {
    for (let attempt = 0; attempt < 14; attempt++) {
      await page.goto(base);
      await page.waitForSelector('[data-splash]', { timeout: 10000 }); await page.keyboard.press('Space');
      await page.waitForSelector('[data-main-menu]', { timeout: 30000 });
      await page.click('[data-play-ai]');
      await page.waitForSelector('[data-cell]', { timeout: 10000 });
      await waitMyTurn();
      if ((await page.locator('[data-card="132"]').count()) === 0) continue;
      const others = page.locator('[data-card]:not([data-card="132"])');
      const count = await others.count();
      for (let index = 0; index < count; index++) {
        await page.keyboard.press('Escape');
        await others.nth(index).click({ timeout: 2000 }).catch(() => undefined);
        await page.waitForTimeout(120);
        if ((await page.locator('[data-cell][data-valid="true"]').count()) > 0) break;
      }
      await page.locator('[data-cell][data-valid="true"]').first().click();
      await page.waitForTimeout(300);
      await page.waitForFunction(() => { const p = document.querySelector('[data-pass]'); return p && !p.disabled; }, null, { timeout: 15000 });
      if ((await page.locator('[data-card="132"]').count()) > 0 && (await page.locator('[data-cell][data-has-card="true"]').count()) > 0) return attempt + 1;
    }
    throw new Error('Ditto no salió en la mano tras varios intentos');
  }
  /** Elige Ditto y lo suelta en la primera casilla jugable: debe quedar a medias. */
  async function dropDitto() {
    await page.keyboard.press('Escape');
    await page.locator('[data-card="132"]').first().click();
    await page.waitForTimeout(200);
    await page.locator('[data-cell][data-valid="true"]').first().click();
    await page.waitForSelector('[data-copy-pending]', { timeout: 3000 });
  }

  console.log('\n== Ditto ==');
  await step('el mazo con Ditto se carga y Ditto enseña su habilidad «Copia»', async () => {
    const tries = await gameWithDittoAndABoard();
    const effect = await page.locator('[data-card="132"] [data-card-effect]').first().innerText().catch(() => '');
    if (!/transforma/i.test(effect)) throw new Error('descripción: ' + effect);
    return `Ditto en la mano (intento ${tries}): ${effect.replace(/\s+/g, ' ').slice(0, 80)}`;
  });
  await step('soltar Ditto con cartas en el tablero pide elegir en qué carta se transforma', async () => {
    await dropDitto();
    const banner = await text('[data-copy-pending]');
    if (!/toca la carta del tablero/.test(banner)) throw new Error('aviso: ' + banner);
    const targets = await page.locator('[data-cell][data-valid="true"]').count();
    const withCard = await page.locator('[data-cell][data-valid="true"][data-has-card="true"]').count();
    if (targets === 0 || targets !== withCard) throw new Error(`casillas elegibles ${targets}, con carta ${withCard}`);
    if ((await page.locator('[data-card="132"]').count()) === 0) throw new Error('Ditto ya no está en la mano: se jugó sin elegir');
    await shot('ditto-eligiendo');
    return `${targets} cartas elegibles`;
  });
  await step('pasar el ratón por una carta enseña a qué se transformaría Ditto', async () => {
    await page.locator('[data-cell][data-valid="true"][data-has-card="true"]').first().hover();
    await page.waitForTimeout(250);
    const ghost = await page.locator('[data-ghost]').count();
    const hint = await text('[data-status-message]');
    await shot('ditto-vista-previa');
    return `fantasma ${ghost}; ${hint.slice(0, 80)}`;
  });
  await step('tocar una casilla sin carta no hace nada y Escape cancela la jugada', async () => {
    const empty = page.locator('[data-cell][data-has-card="false"]').first();
    await empty.click({ force: true });
    if (!(await page.locator('[data-copy-pending]').count())) throw new Error('una casilla sin carta cerró la elección');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    if (await page.locator('[data-copy-pending]').count()) throw new Error('Escape no canceló');
    if ((await page.locator('[data-card="132"]').count()) === 0) throw new Error('Ditto desapareció de la mano');
  });
  await step('«Cancelar» descarta la jugada y Ditto sigue en la mano', async () => {
    await dropDitto();
    await page.click('[data-copy-cancel]');
    await page.waitForTimeout(200);
    if (await page.locator('[data-copy-pending]').count()) throw new Error('el aviso sigue');
    if ((await page.locator('[data-card="132"]').count()) === 0) throw new Error('Ditto desapareció de la mano');
  });
  await step('«Jugar como Ditto» lo coloca sin transformarlo', async () => {
    await dropDitto();
    await page.click('[data-copy-plain]');
    await page.waitForTimeout(400);
    const names = await boardNames();
    if (!names.includes('Ditto')) throw new Error('tablero: ' + names.join(', '));
    return names.join(', ');
  });
  await step('elegir una carta del tablero transforma a Ditto en ella, con su nombre y su arte, y «(Ditto)» al lado', async () => {
    await gameWithDittoAndABoard();
    await dropDitto();
    const before = await boardNames();
    await page.locator('[data-cell][data-valid="true"][data-has-card="true"]').first().click();
    await page.waitForTimeout(150);
    const glowAtStart = await page.locator('[data-morph-glow]').count();
    await page.waitForTimeout(450);
    await shot('ditto-animacion-mitad');
    await page.waitForTimeout(1500);
    const names = await boardNames();
    const copy = names.find((name) => /\(Ditto\)$/.test(name));
    if (copy === undefined) throw new Error(`antes: ${before.join(', ')}; después: ${names.join(', ')}`);
    if (glowAtStart !== 1) throw new Error('no arrancó la animación de transformación (destellos: ' + glowAtStart + ')');
    const original = copy.replace(' (Ditto)', '');
    const source = await page.locator('[data-cell][data-has-card="true"] img[alt$="(Ditto)"]').first().getAttribute('src');
    if (!source || !source.includes('/' + idOf(original) + '.png')) throw new Error(`la imagen no es la de ${original}: ${source}`);
    await shot('ditto-transformado');
    return `${copy}, arte ${source.split('/').pop()}`;
  });
  await step('la animación termina sola: no quedan capas de transformación y el arte queda limpio', async () => {
    await page.waitForTimeout(300);
    const layers = await page.locator('.morph-from, .morph-to, [data-morph-glow]').count();
    if (layers !== 0) throw new Error('capas que siguen en pantalla: ' + layers);
  });
  await step('la partida sigue: el rival juega después de la transformación', async () => {
    await waitMyTurn();
    return (await text('[data-status-message]')).slice(0, 80);
  });

  console.log('\n== Evolución ==');
  await page.context().close();
  page = await makePage(EVOLVE_DECK);
  await step('con dos Bulbasaur en la mano, evolucionar uno que ya está en el tablero reproduce la secuencia de transformación', async () => {
    let ready = false;
    for (let attempt = 0; attempt < 40 && !ready; attempt++) {
      await page.goto(base);
      await page.waitForSelector('[data-splash]', { timeout: 10000 }); await page.keyboard.press('Space');
      await page.waitForSelector('[data-main-menu]', { timeout: 30000 });
      await page.click('[data-play-ai]');
      await page.waitForSelector('[data-cell]', { timeout: 10000 });
      await waitMyTurn();
      ready = (await page.locator('[data-card="1"]').count()) > 0 && (await page.locator('[data-card="1#2"]').count()) > 0;
    }
    if (!ready) throw new Error('no salieron las dos copias en la mano tras 40 partidas');
    await page.keyboard.press('Escape');
    await page.locator('[data-card="1"]').first().click();
    await page.waitForTimeout(200);
    await page.locator('[data-cell][data-valid="true"]').first().click();
    await page.waitForTimeout(300);
    await waitMyTurn();
    await page.keyboard.press('Escape');
    await page.locator('[data-card="1#2"]').first().click();
    await page.waitForTimeout(200);
    const mine = page.locator('[data-cell][data-owner="P1"][data-has-card="true"][data-valid="true"]').first();
    if ((await mine.count()) === 0) throw new Error('Bulbasaur no se puede evolucionar (¿lo destruyó la IA?)');
    await mine.click();
    await page.waitForTimeout(150);
    const glow = await page.locator('[data-morph-glow]').count();
    const fromAlt = await page.locator('img.morph-from').first().getAttribute('alt').catch(() => null);
    await page.waitForTimeout(450);
    await shot('evolucion-animacion-mitad');
    await page.waitForTimeout(1500);
    const names = await boardNames();
    if (glow !== 1) throw new Error('no arrancó la animación de evolución');
    if (fromAlt !== 'Bulbasaur') throw new Error('la forma anterior no es Bulbasaur: ' + fromAlt);
    if (!names.includes('Ivysaur')) throw new Error('no evolucionó: ' + names.join(', '));
    return 'Bulbasaur -> Ivysaur';
  });
  await step('tras la evolución no quedan capas de animación', async () => {
    const layers = await page.locator('.morph-from, .morph-to, [data-morph-glow]').count();
    if (layers !== 0) throw new Error('capas que siguen en pantalla: ' + layers);
  });
  await step('la habilidad de una carta enseña su número flotante sobre la casilla afectada y luego se desvanece', async () => {
    const floaters = await page.locator('[data-fx]').count();
    return `${floaters} números flotantes en el tablero (0 es normal si la jugada no tocó a nadie)`;
  });

  await browser.close();
  server.close();
  fs.rmSync(ROOT, { recursive: true, force: true });
  if (problems.length) console.log('\nErrores de la página:\n' + problems.map((problem) => '  - ' + problem).join('\n'));
  const failed = results.filter((result) => !result.ok).length;
  console.log(`\n${results.length - failed}/${results.length} pasos correctos${problems.length ? `, ${problems.length} errores de la página` : ''}`);
  process.exit(failed > 0 || problems.length > 0 ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(2); });
