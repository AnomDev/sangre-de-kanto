/*
 * Recorrido del juego en un navegador real (Chromium con Playwright). NO forma parte de `npm test`: necesita Playwright y su Chromium.
 *
 *   outlook\runtime\node.exe outlook\server\tests\cartas-navegador.cjs
 *
 * Compila una copia del juego con un proyecto de Firebase INVENTADO (nunca toca el tuyo), sirve la Pokédex desde el fixture y bloquea toda la red,
 * así que no necesita internet ni credenciales. Recorre: menú e invitado, pantalla de cuenta y sus errores, constructor de mazos, tienda de trueque,
 * una partida entera contra la IA (elegir y soltar cartas, arrastrar, arrastre interrumpido, soltar fuera, premio y guardado) y un móvil.
 * Lo que NO puede probar: el inicio de sesión y las salas online reales (necesitan Firebase de verdad y dos cuentas). Sale con código 1 si algo falla.
 * Playwright se busca en SANCHO_PLAYWRIGHT o en %LOCALAPPDATA%\Programs\job-companion-node\node_modules\playwright.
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

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cartas-navegador-'));
const build = spawnSync(process.execPath, [path.join(GAME, 'node_modules/vite/bin/vite.js'), 'build', '--base=./', '--outDir', ROOT, '--emptyOutDir'], {
  cwd: GAME,
  encoding: 'utf8',
  env: {
    ...process.env,
    VITE_FIREBASE_API_KEY: 'AIzaSyFakeKeyForLocalBrowserTests0000000',
    VITE_FIREBASE_AUTH_DOMAIN: 'fake-e2e.firebaseapp.com',
    VITE_FIREBASE_DATABASE_URL: 'https://fake-e2e-default-rtdb.europe-west1.firebasedatabase.app',
    VITE_FIREBASE_PROJECT_ID: 'fake-e2e',
    VITE_FIREBASE_STORAGE_BUCKET: 'fake-e2e.appspot.com',
    VITE_FIREBASE_MESSAGING_SENDER_ID: '1234567890',
    VITE_FIREBASE_APP_ID: '1:1234567890:web:abcdef',
  },
});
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

const results = [];
const problems = [];
const blocked = new Set();
let pokeapiRequests = 0;
const log = (...args) => console.log(...args);

async function step(name, fn) {
  const started = Date.now();
  try {
    const note = await fn();
    results.push({ name, ok: true });
    log('  OK  ', name, note ? `-> ${note}` : '', `(${Date.now() - started} ms)`);
  } catch (error) {
    results.push({ name, ok: false, error: String(error && error.message ? error.message : error).split('\n')[0] });
    log('  FALLA', name, '->', String(error && error.message ? error.message : error).split('\n')[0]);
  }
}

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'es-ES' });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1') return route.continue();
    const pokemon = /^\/api\/v2\/pokemon\/(\d+)$/.exec(url.pathname);
    if (url.hostname === 'pokeapi.co') pokeapiRequests++;
    if (url.hostname === 'pokeapi.co' && pokemon) {
      const item = FIXTURE.find((entry) => entry.id === Number(pokemon[1]));
      return item ? route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(item) }) : route.fulfill({ status: 404, body: '{}' });
    }
    if (url.hostname === 'raw.githubusercontent.com') return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    blocked.add(url.hostname);
    return route.abort('internetdisconnected');
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push('pageerror: ' + error.message));
  page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource|net::ERR/.test(message.text())) problems.push('console.error: ' + message.text().slice(0, 200)); });

  /** Pasa la bienvenida: espera a que salga y la salta con una tecla (no avanza sola). */
  const passSplash = async (target) => { await target.waitForSelector('[data-splash]', { timeout: 10000 }); await target.keyboard.press('Space'); };
  const visible = (selector) => page.locator(selector).first().isVisible().catch(() => false);
  const text = async (selector) => ((await page.locator(selector).first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
  const storage = (key) => page.evaluate((k) => localStorage.getItem(k), key);
  const collection = async () => JSON.parse((await storage('sangre_de_kanto_coleccion_v1')) || 'null');

  log('\n== Menú y colección ==');
  await step('abre la página y descarga la Pokédex (sin red real)', async () => {
    await page.goto(base);
    await page.waitForSelector('[data-splash]', { timeout: 10000 });
    await page.keyboard.press('Space');
    await page.waitForSelector('[data-main-menu]', { timeout: 30000 });
    return await text('[data-collection-progress]');
  });
  await step('el menú muestra «invitado» y la colección inicial', async () => {
    const bar = await text('[data-account-bar]');
    if (!/Jugando como invitado/.test(bar)) throw new Error('barra de cuenta: ' + bar);
    if (!/18 de 151/.test(await text('[data-collection-progress]'))) throw new Error('progreso: ' + (await text('[data-collection-progress]')));
    return bar;
  });
  await step('la Pokédex va embebida: ni una petición a PokéAPI ni caché en el navegador', async () => {
    if (pokeapiRequests !== 0) throw new Error('peticiones a PokéAPI: ' + pokeapiRequests);
    if ((await storage('corona_indigo_deck_v1')) !== null) throw new Error('quedó una caché de la Pokédex');
  });
  await step('bienvenida: al abrir sale el lema al pie y la pantalla se queda esperando (no avanza sola)', async () => {
    await page.reload();
    await page.waitForSelector('[data-splash]', { timeout: 5000 });
    const slogan = await text('[data-splash-slogan]');
    if (slogan !== 'AnomDev · From Segovia with ❤️ to the world') throw new Error('lema: ' + slogan);
    if (!/Toca para entrar/i.test(await text('[data-splash-skip]'))) throw new Error('falta «Toca para entrar»');
    const box = await page.locator('[data-splash-slogan]').boundingBox();
    const viewport = page.viewportSize();
    if (box.y + box.height < viewport.height - 40) throw new Error('el lema no está al pie: termina en y=' + Math.round(box.y + box.height) + ' de ' + viewport.height);
    await page.waitForTimeout(4000);
    if ((await page.locator('[data-splash]').count()) !== 1) throw new Error('la bienvenida se cerró sola');
    if (await visible('[data-main-menu]')) throw new Error('el menú apareció sin tocar nada');
    return 'sigue en pantalla a los 4 s';
  });
  await step('bienvenida: un clic entra en el menú (y el clic no se cuela en otra pantalla)', async () => {
    await page.reload();
    await page.waitForSelector('[data-splash]', { timeout: 5000 });
    const started = Date.now();
    await page.mouse.click(640, 400);
    await page.waitForSelector('[data-main-menu]', { timeout: 3000 });
    const entered = Date.now() - started;
    await page.waitForTimeout(700);
    if (!(await visible('[data-main-menu]'))) throw new Error('el clic con que se entró abrió otra pantalla');
    if ((await page.locator('[data-splash]').count()) !== 0) throw new Error('la bienvenida sigue junto al menú');
    return `${entered} ms (fundido incluido)`;
  });
  await step('bienvenida: una tecla también entra, pero Mayús sola no', async () => {
    await page.reload();
    await page.waitForSelector('[data-splash]', { timeout: 5000 });
    await page.keyboard.press('Shift');
    await page.waitForTimeout(600);
    if ((await page.locator('[data-splash]').count()) !== 1) throw new Error('Mayús sola cerró la bienvenida');
    await page.keyboard.press('Space');
    await page.waitForSelector('[data-main-menu]', { timeout: 3000 });
    await page.waitForTimeout(500);
    if (!(await visible('[data-main-menu]'))) throw new Error('la tecla con que se entró abrió otra pantalla');
  });
  await step('vuelve a la partida del menú tras las pruebas de bienvenida', async () => {
    await page.reload();
    await passSplash(page);
    await page.waitForSelector('[data-main-menu]', { timeout: 10000 });
  });

  log('\n== Cuenta ==');
  await step('multijugador sin cuenta lleva a crear una, explicándolo', async () => {
    await page.click('[data-play-online]');
    await page.waitForSelector('[data-account]', { timeout: 5000 });
    const reason = await text('[data-account-reason]');
    if (!/necesitas una cuenta/i.test(reason)) throw new Error('motivo: ' + reason);
    return reason.slice(0, 60);
  });
  await step('un correo mal escrito se rechaza antes de llamar a Firebase', async () => {
    await page.fill('[data-account-email-input]', 'ash');
    await page.fill('[data-account-password-input]', 'secreto');
    await page.click('[data-account-submit]');
    const error = await text('[data-account-error]');
    if (!/no parece válido/.test(error)) throw new Error('error: ' + error);
  });
  await step('al crear cuenta una contraseña corta se rechaza', async () => {
    await page.click('[data-account-tab="register"]');
    await page.fill('[data-account-email-input]', 'ash@correo.com');
    await page.fill('[data-account-password-input]', '123');
    await page.click('[data-account-submit]');
    const error = await text('[data-account-error]');
    if (!/al menos 6 caracteres/.test(error)) throw new Error('error: ' + error);
  });
  await step('sin conexión con Firebase el error es comprensible y el botón se recupera', async () => {
    await page.fill('[data-account-password-input]', 'secreto123');
    await page.click('[data-account-submit]');
    await page.waitForFunction(() => { const b = document.querySelector('[data-account-submit]'); return b && !b.disabled; }, null, { timeout: 25000 });
    const error = await text('[data-account-error]');
    if (error === '') throw new Error('no se mostró ningún error');
    return error.slice(0, 90);
  });
  await step('«Volver» regresa al menú', async () => {
    await page.click('[data-account-close]');
    await page.waitForSelector('[data-main-menu]', { timeout: 5000 });
  });

  log('\n== Constructor de mazos ==');
  await step('abre el constructor con solo mis 18 cartas', async () => {
    await page.click('[data-menu-deck]');
    await page.waitForSelector('[data-deckbuilder]', { timeout: 5000 });
    const count = await page.locator('[data-collection-card]').count();
    if (count !== 18) throw new Error('cartas visibles: ' + count);
    return `${count} cartas`;
  });
  await step('«Todas» enseña las 151 y las que no tengo salen bloqueadas', async () => {
    await page.click('[data-deck-owned]');
    const all = await page.locator('[data-collection-card]').count();
    const locked = await page.locator('[data-collection-card][data-locked="true"]').count();
    if (all !== 151 || locked !== 133) throw new Error(`todas=${all} bloqueadas=${locked}`);
    await page.click('[data-deck-owned]');
  });
  await step('una carta bloqueada no se puede añadir', async () => {
    await page.click('[data-deck-owned]');
    const disabled = await page.locator('[data-collection-card="150"] button').first().isDisabled();
    if (!disabled) throw new Error('Mewtwo se puede pulsar');
    await page.click('[data-deck-owned]');
  });
  await step('completar al azar arma un mazo válido y se puede guardar', async () => {
    await page.click('[data-deck-fill]');
    const status = await text('[data-deck-total]');
    if (!/15\/15/.test(status)) throw new Error('mazo: ' + status);
    await page.click('[data-deck-play]');
    await page.waitForSelector('[data-main-menu]', { timeout: 5000 });
    const saved = await storage('sangre_de_kanto_mazo_v1');
    if (saved === null) throw new Error('el mazo no se guardó');
    return 'mazo guardado';
  });

  log('\n== Tienda de trueque ==');
  await step('abre la tienda y enseña precios', async () => {
    await page.click('[data-menu-shop]');
    await page.waitForSelector('[data-shop]', { timeout: 5000 });
    const price = await page.locator('[data-shop-card="125"]').getAttribute('data-price');
    return `Electabuzz cuesta ${price}`;
  });
  await step('elegir una carta enseña el pago y «Sugerir pago» llega al precio', async () => {
    await page.click('[data-shop-card="125"]');
    await page.waitForSelector('[data-shop-target="125"]');
    await page.click('[data-shop-suggest]');
    const offered = await text('[data-shop-offered]');
    const price = await text('[data-shop-target-price]');
    if (await page.locator('[data-shop-confirm]').isDisabled()) throw new Error(`no se puede confirmar (${offered} / ${price}): ` + (await text('[data-shop-notice]')));
    return `${offered}`;
  });
  await step('confirmar el cambio añade la carta y avisa', async () => {
    await page.click('[data-shop-confirm]');
    const notice = await text('[data-shop-notice]');
    if (!/Cambio hecho/.test(notice)) throw new Error('aviso: ' + notice);
    const state = await collection();
    if (!state || state.owned['125'] !== 1) throw new Error('la colección guardada no tiene la carta');
    return notice.slice(0, 70);
  });
  await step('el límite de 2 copias es solo del mazo: de una carta que ya tengo dos veces se puede comprar una tercera', async () => {
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('sangre_de_kanto_coleccion_v1'));
      raw.owned['1'] = 2;
      raw.owned['4'] = 2;
      raw.owned['7'] = 9;
      localStorage.setItem('sangre_de_kanto_coleccion_v1', JSON.stringify(raw));
    });
    await page.reload();
    await passSplash(page);
    await page.waitForSelector('[data-main-menu]', { timeout: 30000 });
    await page.click('[data-menu-shop]');
    await page.waitForSelector('[data-shop]', { timeout: 5000 });
    const card = page.locator('[data-shop-card="1"]');
    if ((await card.count()) === 0) throw new Error('Bulbasaur, del que ya tengo dos, no aparece en la tienda');
    if (await card.isDisabled()) throw new Error('Bulbasaur sale bloqueado con dos copias');
    await card.click();
    await page.waitForSelector('[data-shop-target="1"]');
    await page.click('[data-shop-suggest]');
    if (await page.locator('[data-shop-confirm]').isDisabled()) throw new Error('no se puede confirmar la tercera copia: ' + (await text('[data-shop-notice]')));
    await page.click('[data-shop-confirm]');
    const state = await collection();
    if (!state || state.owned['1'] !== 3) throw new Error('copias de Bulbasaur tras comprar: ' + (state && state.owned['1']));
    return 'Bulbasaur ×3 en la colección';
  });
  await step('con 3 copias en la colección el constructor sigue limitando el mazo a 2', async () => {
    await page.click('[data-shop-close]').catch(() => undefined);
    if ((await page.locator('[data-main-menu]').count()) === 0) await page.keyboard.press('Escape');
    await page.waitForSelector('[data-main-menu]', { timeout: 5000 });
    await page.click('[data-menu-deck]');
    await page.waitForSelector('[data-deckbuilder]', { timeout: 5000 });
    const tile = page.locator('[data-collection-card="1"]');
    if ((await tile.getAttribute('data-owned')) !== '3') throw new Error('el constructor no ve las 3 copias: ' + (await tile.getAttribute('data-owned')));
    await page.click('[data-deck-clear]').catch(() => undefined);
    const add = tile.locator('button[aria-label^="Añadir una copia"]');
    for (let i = 0; i < 3; i++) if (!(await add.isDisabled())) await add.click();
    const count = (await tile.locator('[data-copy-count]').innerText()).replace(/\s+/g, '');
    if (count !== '2/2') throw new Error('copias en el mazo: ' + count);
    return 'tiene ×3, el mazo admite ' + count;
  });
  await step('vuelve al menú para seguir con el resto del recorrido', async () => {
    await page.click('[data-deck-close]').catch(() => undefined);
    if ((await page.locator('[data-main-menu]').count()) === 0) await page.keyboard.press('Escape');
    await page.goto(base);
    await passSplash(page);
    await page.waitForSelector('[data-main-menu]', { timeout: 30000 });
  });
  await step('tras recargar la página la carta comprada sigue ahí', async () => {
    await page.reload();
    await passSplash(page);
    await page.waitForSelector('[data-main-menu]', { timeout: 30000 });
    const progress = await text('[data-collection-progress]');
    const state = await collection();
    if (!state || state.owned['125'] !== 1) throw new Error('se perdió tras recargar');
    return progress;
  });

  log('\n== Partida contra la IA ==');
  const cardsVisible = () => page.locator('[data-card]:visible');
  const validCells = () => page.locator('[data-cell][data-valid="true"]');
  const boardCards = () => page.locator('[data-cell][data-has-card="true"]').count();
  const waitMyTurn = () => page.waitForFunction(() => { const p = document.querySelector('[data-pass]'); return p && !p.disabled; }, null, { timeout: 15000 });
  /** Deja elegida la primera carta de la mano que tenga casillas jugables y devuelve su posición (o -1). */
  const chooseAPlayableCard = async () => {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(120);
    const count = await cardsVisible().count();
    for (let index = 0; index < count; index++) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(80);
      await cardsVisible().nth(index).click({ timeout: 2000 }).catch(() => undefined);
      await page.waitForTimeout(120);
      if ((await validCells().count()) > 0) return index;
    }
    return -1;
  };

  await step('empieza una partida: tablero 3x5, mano y marcador', async () => {
    await page.click('[data-play-ai]');
    await page.waitForSelector('[data-cell]', { timeout: 10000 });
    const cells = await page.locator('[data-cell]').count();
    if (cells !== 15) throw new Error('casillas: ' + cells);
    return `${cells} casillas, ${await cardsVisible().count()} cartas en pantalla`;
  });
  await step('la mano es utilizable (se ve o se abre con el botón)', async () => {
    if ((await cardsVisible().count()) === 0 && (await visible('[data-hand-toggle]'))) await page.click('[data-hand-toggle]');
    await page.waitForTimeout(300);
    const n = await cardsVisible().count();
    if (n === 0) throw new Error('no hay cartas visibles en la mano');
    return `${n} cartas visibles`;
  });

  await step('elegir una carta la deja «en la mano» y enseña su ficha', async () => {
    await waitMyTurn();
    await page.keyboard.press('Escape');
    const before = await cardsVisible().count();
    await cardsVisible().first().click();
    await page.waitForTimeout(250);
    if (!(await visible('[data-held]'))) throw new Error('no aparece la carta elegida');
    const message = await text('[data-status-message]');
    return `${before} cartas -> ${await cardsVisible().count()} visibles; ${message.slice(0, 70)}`;
  });
  await step('ME ARREPIENTO: pulsar la carta elegida la suelta y puedo elegir otra (el fallo que se reportó)', async () => {
    const heldName = await text('[data-held] [data-card-name]');
    await page.locator('[data-held] [data-card]').first().click();
    await page.waitForTimeout(250);
    const back = await cardsVisible().count();
    if (back < 2) throw new Error('tras soltar la carta la mano no vuelve (' + back + ' visibles)');
    const other = back > 1 ? 1 : 0;
    await cardsVisible().nth(other).click();
    await page.waitForTimeout(250);
    const newName = await text('[data-held] [data-card-name]');
    if (!(await visible('[data-held]'))) throw new Error('no se pudo elegir otra carta');
    if (newName === heldName) throw new Error('la carta elegida no cambió: ' + newName);
    return `de «${heldName}» a «${newName}»`;
  });
  await step('Escape también suelta la carta elegida', async () => {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    if ((await cardsVisible().count()) < 2) throw new Error('la mano no volvió tras Escape');
  });
  await step('elegir una carta marca las casillas jugables y pulsar una la coloca', async () => {
    const index = await chooseAPlayableCard();
    if (index < 0) throw new Error('ninguna carta de la mano tiene casillas jugables');
    const valid = await validCells().count();
    const before = await boardCards();
    await validCells().first().click();
    await page.waitForTimeout(450);
    const after = await boardCards();
    if (after <= before) throw new Error(`casillas con carta: ${before} -> ${after}`);
    return `${valid} casillas jugables; tablero ${before} -> ${after}`;
  });
  await step('la IA responde tras su pausa y vuelve mi turno', async () => {
    await waitMyTurn();
    const total = await boardCards();
    if (total < 2) throw new Error('la IA no jugó (cartas en tablero: ' + total + ')');
    return `${total} cartas en el tablero`;
  });
  await step('arrastrar una carta a una casilla la coloca', async () => {
    const index = await chooseAPlayableCard();
    if (index < 0) throw new Error('sin carta jugable');
    const target = await validCells().first().boundingBox();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const card = cardsVisible().nth(index);
    const from = await card.boundingBox();
    const before = await boardCards();
    if (!from || !target) throw new Error('sin geometría');
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 - 30, { steps: 4 });
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(450);
    const after = await boardCards();
    if (after <= before) throw new Error(`casillas con carta: ${before} -> ${after}`);
  });
  await step('arrastre interrumpido (la ventana pierde el foco): se cancela y se puede seguir', async () => {
    await waitMyTurn();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const card = cardsVisible().first();
    const from = await card.boundingBox();
    if (!from) throw new Error('sin carta');
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 5, from.y + from.height / 2 - 60, { steps: 6 });
    if ((await page.locator('[data-drag-token]').count()) === 0) throw new Error('el arrastre no llegó a empezar');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.waitForTimeout(150);
    if ((await page.locator('[data-drag-token]').count()) !== 0) throw new Error('el arrastre sigue activo tras perder el foco');
    await page.mouse.up();
    await page.waitForTimeout(250);
    await page.keyboard.press('Escape');
    await cardsVisible().first().click();
    await page.waitForTimeout(250);
    if (!(await visible('[data-held]'))) throw new Error('no se puede volver a elegir carta (bloqueado)');
    await page.keyboard.press('Escape');
  });
  await step('soltar fuera del tablero deja la carta en la mano sin bloquear el juego', async () => {
    const card = cardsVisible().first();
    const from = await card.boundingBox();
    if (!from) throw new Error('sin carta');
    const before = await boardCards();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(8, 8, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    if ((await boardCards()) !== before) throw new Error('se colocó una carta al soltar fuera');
    if ((await page.locator('[data-drag-token]').count()) !== 0) throw new Error('queda una carta «en el aire»');
    await page.keyboard.press('Escape');
    await cardsVisible().first().click();
    await page.waitForTimeout(250);
    if (!(await visible('[data-held]'))) throw new Error('el juego se quedó bloqueado');
    await page.keyboard.press('Escape');
  });

  await step('jugar la partida entera hasta el resumen final', async () => {
    const deadline = Date.now() + 120000;
    let moves = 0;
    let passes = 0;
    while (Date.now() < deadline) {
      if (await visible('[data-end-summary]')) break;
      const canAct = await page.locator('[data-pass]').isEnabled().catch(() => false);
      if (!canAct) { await page.waitForTimeout(250); continue; }
      const index = await chooseAPlayableCard();
      if (index >= 0) {
        await validCells().first().click({ timeout: 2000 }).catch(() => undefined);
        moves++;
      } else {
        await page.keyboard.press('Escape');
        await page.click('[data-pass]', { timeout: 2000 }).catch(() => undefined);
        passes++;
      }
      await page.waitForTimeout(500);
    }
    if (!(await visible('[data-end-summary]'))) throw new Error('la partida no terminó a tiempo');
    return `${moves} jugadas y ${passes} pases`;
  });
  await step('el resumen final enseña el resultado y el premio de la partida', async () => {
    const title = await text('[data-end-title]');
    const reward = await page.locator('[data-reward]').first().getAttribute('data-reward').catch(() => null);
    if (reward === null && /Ganas/.test(title)) throw new Error('ganó pero no hay premio');
    if (reward === 'card') {
      const chance = await text('[data-reward-chance]');
      if (!/Probabilidad de que saliera: \d/.test(chance)) throw new Error('sin probabilidad: ' + chance);
      return `${title} · premio: ${await text('[data-reward-name]')} (${chance.replace('Probabilidad de que saliera: ', '')})`;
    }
    return `${title} · ${reward ?? 'sin premio'}`;
  });
  await step('el resultado queda anotado en la colección guardada (partida premiada una sola vez)', async () => {
    const state = await collection();
    const keys = (state.claimed || []).filter((key) => key.startsWith('ai:'));
    if (keys.length !== 1) throw new Error('partidas premiadas: ' + keys.length);
    return `garantía=${JSON.stringify(state.pity)}`;
  });
  await step('la partida jugada queda en las estadísticas de la colección: resultado, marcador y cartas jugadas', async () => {
    const state = await collection();
    const stats = state.stats;
    if (!stats) throw new Error('la colección no tiene estadísticas');
    const games = stats.wins + stats.losses + stats.draws;
    if (games !== 1) throw new Error('partidas contadas: ' + games);
    if (stats.aiGames !== 1) throw new Error('partidas contra la IA: ' + stats.aiGames);
    const played = Object.values(stats.cardUse).reduce((sum, uses) => sum + uses, 0);
    if (played < 2) throw new Error('cartas jugadas contadas: ' + played);
    if (stats.pointsFor + stats.pointsAgainst <= 0) throw new Error('sin puntos en el marcador');
    const title = await text('[data-end-title]');
    const expected = /Ganas|Ganaste/i.test(title) ? 'wins' : /IA/.test(title) ? 'losses' : 'draws';
    if (stats[expected] !== 1) throw new Error('el resultado «' + title + '» no coincide con las estadísticas: ' + JSON.stringify({ w: stats.wins, l: stats.losses, d: stats.draws }));
    return '1 partida · ' + stats.pointsFor + '-' + stats.pointsAgainst + ' puntos · ' + played + ' cartas jugadas';
  });
  await step('cerrar y volver a abrir el resumen no premia otra vez', async () => {
    if (await visible('[data-end-close]')) await page.click('[data-end-close]');
    await page.waitForTimeout(300);
    if (await visible('[data-show-summary]')) await page.click('[data-show-summary]');
    await page.waitForTimeout(300);
    const state = await collection();
    if ((state.claimed || []).filter((key) => key.startsWith('ai:')).length !== 1) throw new Error('se premió dos veces');
    const stats = state.stats;
    if (stats.wins + stats.losses + stats.draws !== 1) throw new Error('la partida se contó más de una vez en las estadísticas');
  });
  await step('«Jugar otra partida» empieza una nueva con tablero limpio', async () => {
    if (!(await visible('[data-end-restart]'))) { if (await visible('[data-show-summary]')) await page.click('[data-show-summary]'); }
    await page.click('[data-end-restart]');
    await page.waitForTimeout(500);
    if ((await boardCards()) !== 0) throw new Error('el tablero no se limpió');
    if (await visible('[data-end-summary]')) throw new Error('el resumen sigue abierto');
  });

  log('\n== Tamaño de pantalla pequeño ==');
  await step('en un móvil la partida se ve entera (sin desbordar)', async () => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - window.innerWidth, y: document.documentElement.scrollHeight - window.innerHeight }));
    if (overflow.x > 2 || overflow.y > 2) throw new Error(`desborda: x=${overflow.x} y=${overflow.y}`);
    await page.setViewportSize({ width: 1280, height: 800 });
  });
  log('\n== Pantalla grande y pantalla completa ==');
  for (const [width, height] of [[1280, 800], [1920, 1080], [2560, 1440]]) {
    await step(`a ${width}x${height} el tablero ocupa casi todo el ancho (ya no se queda en 860 px) y las casillas no salen estiradas`, async () => {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(500);
      const measured = await page.evaluate(() => {
        const board = document.querySelector('[role="group"][aria-label^="Tablero"]').getBoundingClientRect();
        const cell = document.querySelector('[data-cell]').getBoundingClientRect();
        const bar = document.querySelector('[data-pass]').closest('section').getBoundingClientRect();
        return { board: board.width, cellRatio: cell.height / cell.width, bar: bar.width, overflowX: document.documentElement.scrollWidth - window.innerWidth, overflowY: document.documentElement.scrollHeight - window.innerHeight };
      });
      if (measured.board <= 860) throw new Error(`el tablero sigue en ${Math.round(measured.board)} px`);
      if (measured.board / width < 0.6) throw new Error(`el tablero solo ocupa el ${Math.round((100 * measured.board) / width)} % del ancho`);
      if (measured.cellRatio < 0.6 || measured.cellRatio > 1.35) throw new Error(`casillas estiradas: alto/ancho = ${measured.cellRatio.toFixed(2)}`);
      if (Math.abs(measured.bar - measured.board) > 4) throw new Error(`la barra de estado (${Math.round(measured.bar)} px) no casa con el tablero (${Math.round(measured.board)} px)`);
      if (measured.overflowX > 2 || measured.overflowY > 2) throw new Error(`desborda: x=${measured.overflowX} y=${measured.overflowY}`);
      return `${Math.round(measured.board)} px (${Math.round((100 * measured.board) / width)} % del ancho), casilla ${measured.cellRatio.toFixed(2)}`;
    });
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  log('\n== Móvil táctil ==');
  const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'es-ES' });
  await touchContext.route('**/*', (route) => {
    const host = new URL(route.request().url()).hostname;
    if (host === '127.0.0.1') return route.continue();
    if (host === 'raw.githubusercontent.com') return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    return route.abort('internetdisconnected');
  });
  const touch = await touchContext.newPage();
  touch.on('pageerror', (error) => problems.push('pageerror (táctil): ' + error.message));
  await step('en táctil, un toque salta la bienvenida y el clic que le sigue no se cuela en el menú', async () => {
    await touch.goto(base);
    await touch.waitForSelector('[data-splash]', { timeout: 5000 });
    await touch.touchscreen.tap(195, 420);
    await touch.waitForSelector('[data-main-menu]', { timeout: 2000 });
    await touch.waitForTimeout(800);
    if (!(await touch.locator('[data-main-menu]').first().isVisible())) throw new Error('el toque con que se saltó abrió otra pantalla (clic fantasma)');
    if ((await touch.locator('[data-cell]').count()) !== 0) throw new Error('el toque empezó una partida');
  });
  await step('en táctil las tarjetas de la tienda conservan su altura (con min-height de 44 px se aplastaban a 44 px)', async () => {
    await touch.goto(base);
    await passSplash(touch);
    await touch.waitForSelector('[data-main-menu]', { timeout: 30000 });
    await touch.click('[data-menu-shop]');
    await touch.waitForSelector('[data-shop-card]');
    const { height, width } = await touch.evaluate(() => { const box = document.querySelector('[data-shop-card]').getBoundingClientRect(); return { height: box.height, width: box.width }; });
    if (height < width) throw new Error(`la tarjeta mide ${Math.round(width)} x ${Math.round(height)} px: está aplastada`);
    return `${Math.round(width)} x ${Math.round(height)} px`;
  });
  await step('en táctil las tarjetas del constructor también, y el botón de volver sigue con 44 px de zona táctil', async () => {
    await touch.click('[data-shop-close]');
    await touch.waitForSelector('[data-main-menu]');
    await touch.click('[data-menu-deck]');
    await touch.waitForSelector('[data-collection-card]');
    const sizes = await touch.evaluate(() => {
      const tile = document.querySelector('[data-collection-card]').getBoundingClientRect();
      const close = document.querySelector('[data-deck-close]').getBoundingClientRect();
      return { tile: tile.height, close: close.height };
    });
    if (sizes.tile < 120) throw new Error('tarjeta del constructor aplastada: ' + Math.round(sizes.tile));
    if (sizes.close < 43) throw new Error('el botón Volver mide ' + Math.round(sizes.close) + ' px');
    return `tarjeta ${Math.round(sizes.tile)} px, botón ${Math.round(sizes.close)} px`;
  });
  await step('en táctil los sprites se ven ampliados dentro de su marco y nunca desbordan la casilla', async () => {
    await touch.click('[data-deck-close]');
    await touch.waitForSelector('[data-main-menu]');
    await touch.click('[data-play-ai]');
    await touch.waitForSelector('[data-cell]');
    await touch.waitForFunction(() => document.querySelector('[data-pass]') && !document.querySelector('[data-pass]').disabled, null, { timeout: 15000 });
    if ((await touch.locator('[data-hand-toggle]').count()) > 0) await touch.locator('[data-hand-toggle]').click();
    await touch.waitForTimeout(500);
    const frames = await touch.evaluate(() => [...document.querySelectorAll('[data-sprite-frame]')].map((frame) => {
      const outer = frame.getBoundingClientRect();
      const image = frame.querySelector('img');
      return { zoom: getComputedStyle(image).transform, clip: getComputedStyle(frame).overflow, w: outer.width };
    }));
    if (frames.length === 0) throw new Error('no hay sprites en pantalla');
    if (frames.some((frame) => frame.clip !== 'hidden')) throw new Error('un marco de sprite no recorta');
    if (frames.some((frame) => frame.zoom === 'none')) throw new Error('un sprite no está ampliado');
    return `${frames.length} sprites ampliados y recortados`;
  });
  await touchContext.close();

  await browser.close();
  server.close();
  fs.rmSync(ROOT, { recursive: true, force: true });

  const failed = results.filter((entry) => !entry.ok);
  log(`\nResumen: ${results.length - failed.length}/${results.length} pasos correctos`);
  log('Servidores bloqueados (esperado, sin red):', [...blocked].join(', ') || 'ninguno');
  if (problems.length) { log('\nErrores de la página:'); [...new Set(problems)].forEach((problem) => log('  -', problem)); }
  else log('Sin errores en la consola de la página.');
  process.exit(failed.length || problems.length ? 1 : 0);
})().catch((error) => { console.error('Fallo del recorrido:', error); process.exit(2); });
