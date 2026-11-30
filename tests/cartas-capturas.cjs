/*
 * Capturas del juego con ilustraciones REALES para revisar el diseño. NO forma parte de `npm test`.
 *
 *   outlook\runtime\node.exe outlook\server\tests\cartas-capturas.cjs <carpeta-de-salida> [etiqueta]
 *
 * Compila una copia del juego, siembra una colección completa, sirve el arte desde la carpeta temporal `arte-cartas` (descargada de antemano; si falta una
 * imagen, la pide a internet y la guarda) y bloquea el resto de la red. Juega unas jugadas contra la IA y captura el menú, la partida, la mano, el constructor
 * de mazos, la tienda y el resumen final en escritorio, móvil vertical y móvil horizontal. Las capturas salen como `<etiqueta>-<pantalla>-<dispositivo>.png`.
 *
 * Filtros (variables de entorno, para iterar rápido): CARTAS_DISPOSITIVOS=escritorio,movil  y  CARTAS_PANTALLAS=01,09 (prefijos de número de pantalla).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

const OUT = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'capturas-cartas'));
const LABEL = process.argv[3] || 'actual';
fs.mkdirSync(OUT, { recursive: true });
const ART = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Temp', 'arte-cartas');
fs.mkdirSync(ART, { recursive: true });

const GAME = path.resolve(__dirname, '../../../juego-cartas');
const FIXTURE = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/pokedex-gen1.json'), 'utf8'));
const PLAYWRIGHT = process.env.SANCHO_PLAYWRIGHT || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'job-companion-node', 'node_modules', 'playwright');
const { chromium } = require(PLAYWRIGHT);

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cartas-capturas-'));
const build = spawnSync(process.execPath, [path.join(GAME, 'node_modules/vite/bin/vite.js'), 'build', '--base=./', '--outDir', ROOT, '--emptyOutDir'], { cwd: GAME, encoding: 'utf8', env: { ...process.env } });
if (build.status !== 0) { console.error('No se pudo compilar:\n' + build.stdout + build.stderr); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const cost = (item) => { const bst = item.stats.reduce((sum, entry) => sum + entry.base_stat, 0); return bst < 380 ? 1 : bst < 495 ? 2 : 3; };
const pick = (wanted, ids) => ids.filter((id) => cost(FIXTURE.find((item) => item.id === id)) === wanted);
/** Un mazo vistoso: de todo un poco, con tipos variados y varias cartas con habilidad. */
const DECK = [...pick(1, [25, 4, 7, 1, 133, 92, 63, 50]).slice(0, 7), ...pick(2, [37, 58, 95, 79, 74, 77, 104, 109, 111]).slice(0, 5), ...pick(3, [150, 145, 6, 94, 130, 143, 149]).slice(0, 3)];
const OWNED = Object.fromEntries(FIXTURE.map((item) => [String(item.id), 2]));

const ONLY_DEVICES = (process.env.CARTAS_DISPOSITIVOS || '').split(',').filter(Boolean);
const ONLY_SCREENS = (process.env.CARTAS_PANTALLAS || '').split(',').filter(Boolean);
const wants = (prefix) => ONLY_SCREENS.length === 0 || ONLY_SCREENS.some((item) => prefix.startsWith(item));
const wantsGame = ['02', '03', '04', '05', '06', '07'].some(wants);
const ALL_DEVICES = [
  { name: 'escritorio', viewport: { width: 1280, height: 800 }, mobile: false },
  { name: 'movil', viewport: { width: 390, height: 844 }, mobile: true },
  { name: 'movil-horizontal', viewport: { width: 844, height: 390 }, mobile: true },
];

const DEVICES = ALL_DEVICES.filter((device) => ONLY_DEVICES.length === 0 || ONLY_DEVICES.includes(device.name));

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ headless: true });
  const shots = [];
  for (const device of DEVICES) {
    const context = await browser.newContext({ viewport: device.viewport, deviceScaleFactor: device.mobile ? 2 : 1, hasTouch: device.mobile, isMobile: device.mobile, locale: 'es-ES' });
    await context.addInitScript(({ owned, ids }) => {
      localStorage.setItem('sangre_de_kanto_coleccion_v1', JSON.stringify({ v: 1, owned, pity: { uncommon: 0, rare: 0 }, online: { day: '', drops: 0 }, claimed: [] }));
      localStorage.setItem('sangre_de_kanto_mazo_v1', JSON.stringify({ v: 1, ids }));
    }, { owned: OWNED, ids: DECK.map(String) });
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === '127.0.0.1') return route.continue();
      if (url.hostname === 'raw.githubusercontent.com') {
        const match = /\/(official-artwork\/)?(\d+)\.png$/.exec(url.pathname);
        if (match) {
          const file = path.join(ART, `${match[1] ? 'art' : 'sprite'}-${match[2]}.png`);
          if (fs.existsSync(file)) return route.fulfill({ status: 200, contentType: 'image/png', body: fs.readFileSync(file) });
        }
        return route.abort('failed');
      }
      return route.abort('internetdisconnected');
    });
    const page = await context.newPage();
    const shot = async (name) => {
      if (!wants(name)) return;
      await page.mouse.move(0, 0).catch(() => undefined);
      await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); }).catch(() => undefined);
      await page.waitForTimeout(250);
      const file = path.join(OUT, `${LABEL}-${name}-${device.name}.png`);
      await page.screenshot({ path: file });
      shots.push(file);
    };
    /** Espera a tu turno; devuelve false si la partida ya terminó (el azar del mazo a veces la acaba antes de lo previsto). */
    const waitMyTurn = async () => {
      try {
        await page.waitForFunction(() => { const p = document.querySelector('[data-pass]'); return (p && !p.disabled) || document.querySelector('[data-end-summary]') || document.querySelector('[data-restart]'); }, null, { timeout: 15000 });
      } catch { return false; }
      return (await page.locator('[data-pass]:not([disabled])').count()) > 0;
    };
    const settle = (ms = 400) => page.waitForTimeout(ms);

    await page.goto(base);
    await page.waitForSelector('[data-splash]', { timeout: 10000 }); await page.keyboard.press('Space');
    await page.waitForSelector('[data-main-menu]', { timeout: 30000 });
    await settle(600);
    await shot('01-menu');

    if (wantsGame) {
    await page.click('[data-play-ai]');
    await page.waitForSelector('[data-cell]', { timeout: 10000 });
    await waitMyTurn();
    await settle(500);
    await shot('02-partida-inicio');

    /* Unas cuantas jugadas para que el tablero tenga cartas de los dos lados. */
    for (let turn = 0; turn < 4; turn++) {
      if (!(await waitMyTurn())) break;
      await page.keyboard.press('Escape');
      const cards = page.locator('[data-card]:visible');
      const count = await cards.count();
      let played = false;
      for (let index = 0; index < count && !played; index++) {
        await page.keyboard.press('Escape');
        await cards.nth(index).click({ timeout: 2000 }).catch(() => undefined);
        await page.waitForTimeout(120);
        const cell = page.locator('[data-cell][data-valid="true"]').last();
        if ((await cell.count()) > 0) { await cell.click(); played = true; }
      }
      if (!played) await page.click('[data-pass]').catch(() => undefined);
      await page.waitForTimeout(1300);
      if (turn === 1) await shot('03-partida-jugadas');
    }
    await waitMyTurn();
    await page.keyboard.press('Escape');
    await settle(300);
    await shot('04-partida-mano-cerrada');

    const toggle = page.locator('[data-hand-toggle]');
    if ((await toggle.count()) > 0 && (await toggle.isVisible())) { await toggle.click(); await settle(500); }
    await shot('05-mano-abierta');

    const hoverTarget = page.locator('[data-card]:visible').nth(2);
    if ((await hoverTarget.count()) > 0) {
      await hoverTarget.hover({ force: true }).catch(() => undefined);
      await page.waitForTimeout(450);
      if (wants('05b')) await page.screenshot({ path: path.join(OUT, `${LABEL}-05b-mano-hover-${device.name}.png`) });
      await page.mouse.move(0, 0);
    }

    const first = page.locator('[data-card]:visible').first();
    if ((await first.count()) > 0) {
      await first.click({ timeout: 2000 }).catch(() => undefined);
      await settle(300);
      const cell = page.locator('[data-cell][data-valid="true"]').first();
      if ((await cell.count()) > 0) { await cell.hover({ force: true }).catch(() => undefined); await settle(300); }
      await shot('06-carta-elegida-vista-previa');
      await page.keyboard.press('Escape');
    }

    /* Forzar el final: pasar hasta que acabe la partida. */
    for (let i = 0; i < 60; i++) {
      if ((await page.locator('[data-end-summary]').count()) > 0) break;
      await page.waitForFunction(() => { const p = document.querySelector('[data-pass]'); return !p || !p.disabled || document.querySelector('[data-end-summary]'); }, null, { timeout: 15000 }).catch(() => undefined);
      if ((await page.locator('[data-pass]').count()) > 0) await page.click('[data-pass]').catch(() => undefined);
      await page.waitForTimeout(900);
    }
    await page.waitForSelector('[data-end-summary]', { timeout: 15000 }).catch(() => undefined);
    await settle(1500);
    await shot('07-resumen-final');
    }

    await page.goto(base);
    await page.waitForSelector('[data-splash]', { timeout: 10000 }); await page.keyboard.press('Space');
    await page.waitForSelector('[data-main-menu]', { timeout: 30000 });
    await page.click('[data-menu-deck]');
    await page.waitForSelector('[data-deckbuilder]', { timeout: 5000 });
    await settle(700);
    await shot('08-constructor-mazos');

    if (wants('08b')) {
      await page.goto(base);
      await page.waitForSelector('[data-splash]', { timeout: 10000 }); await page.keyboard.press('Space');
      await page.waitForSelector('[data-main-menu]', { timeout: 30000 });
      await page.click('[data-menu-deck]');
      await page.waitForSelector('[data-deckbuilder]', { timeout: 5000 });
      await page.click('button:has-text("Coste 3")');
      await settle(700);
      await shot('08b-constructor-coste3');
    }

    if (wants('10')) {
      await page.goto(base);
      await page.waitForSelector('[data-splash]', { timeout: 10000 }); await page.keyboard.press('Space');
      await page.waitForSelector('[data-main-menu]', { timeout: 30000 });
      await page.evaluate(() => {
        const colors = ['#fbbf24', '#60a5fa', '#34d399', '#f472b6', '#f87171', '#fde68a'];
        const box = document.createElement('div');
        box.className = 'confetti';
        box.innerHTML = Array.from({ length: 36 }, (_, index) => '<i style="--x:' + ((index * 29 + 7) % 100) + '%;--d:' + (((index * 37) % 18) * 0.07) + 's;--dx:' + (((index * 53) % 41) - 20) + 'vw;--r:' + (360 + ((index * 71) % 540)) + 'deg;--c:' + colors[index % colors.length] + '"></i>').join('');
        document.body.appendChild(box);
      });
      await page.waitForTimeout(900);
      await shot('10-confeti');
    }

    await page.goto(base);
    await page.waitForSelector('[data-splash]', { timeout: 10000 }); await page.keyboard.press('Space');
    await page.waitForSelector('[data-main-menu]', { timeout: 30000 });
    await page.click('[data-menu-shop]');
    await page.waitForSelector('[data-shop]', { timeout: 5000 });
    await settle(700);
    await shot('09-tienda');
    await context.close();
  }
  await browser.close();
  server.close();
  fs.rmSync(ROOT, { recursive: true, force: true });
  console.log(shots.length + ' capturas en ' + OUT);
})().catch((error) => { console.error(error); process.exit(2); });
