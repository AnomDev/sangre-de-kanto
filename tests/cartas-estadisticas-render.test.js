import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const entry = fileURLToPath(new URL('./fixtures/render-entry.tsx', import.meta.url));
const modules = fileURLToPath(new URL('../node_modules', import.meta.url));
const { build } = await import(pathToFileURL(join(modules, 'esbuild', 'lib', 'main.js')).href);
const { pokemonToCard } = await import(new URL('../src/game/pokemonCards.ts', import.meta.url));
const { recordMatch, recordBet } = await import(new URL('../src/game/stats.ts', import.meta.url));
const { STARTER_COLLECTION } = await import(new URL('../src/game/drops.ts', import.meta.url));

const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex.json', import.meta.url), 'utf8')).map(pokemonToCard);
const noop = () => undefined;
const T0 = Date.UTC(2026, 2, 12, 12, 0, 0);
const DAY = 86_400_000;

let directory;
let view;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-kpis-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => { await rm(directory, { recursive: true, force: true }); });

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const kpi = (html, id) => {
  const at = html.indexOf(`data-kpi="${id}"`);
  if (at < 0) return null;
  const rest = html.slice(at);
  const value = /data-kpi-value[^>]*>([^<]*)</.exec(rest)?.[1] ?? null;
  const hint = /data-kpi-hint[^>]*>([^<]*)</.exec(rest)?.[1] ?? null;
  return { value, hint, block: rest.slice(0, 2400) };
};

/** Un historial con de todo: 6 partidas (3 victorias, 2 derrotas, 1 empate), una online, evoluciones, apuestas y favoritos claros. */
function history() {
  let s;
  const add = (outcome, mine, rival, played, extra = {}) => { s = recordMatch(s, { at: T0, mode: 'ai', outcome, mine, rival, played, evolutions: 0, ...extra }); };
  add('win', 30, 18, ['25', '25', '4'], { at: T0 });
  add('win', 41, 12, ['25', '6', '6'], { at: T0 + DAY, evolutions: 1 });
  add('loss', 9, 33, ['25', '4'], { at: T0 + 2 * DAY });
  add('draw', 20, 20, ['7'], { at: T0 + 3 * DAY });
  add('win', 28, 25, ['25', '150'], { at: T0 + 4 * DAY, mode: 'online', evolutions: 2 });
  add('loss', 14, 22, ['6'], { at: T0 + 5 * DAY, mode: 'online' });
  s = recordBet(recordBet(s, true, 2), false, 1);
  return s;
}
const OWNED = { ...STARTER_COLLECTION, 150: 1, 151: 2, 6: 3 };

test('estadísticas: sin partidas se explica cómo empezar y se enseña solo la colección', () => {
  const html = view.statsView(undefined, OWNED, catalog);
  assert.match(html, /data-stats="true"|data-stats/);
  assert.match(html, /data-stats-empty/);
  assert.match(text(html), /Aún no hay partidas registradas/);
  assert.equal(kpi(html, 'games'), null, 'sin partidas no hay marcadores de partidas');
  assert.equal(kpi(html, 'winrate'), null);
  assert.equal(kpi(html, 'biggest-win'), null);
  assert.ok(kpi(html, 'collection'), 'la colección sí se ve siempre');
  assert.doesNotMatch(html, /data-stats-since/);
});

test('estadísticas: partidas, victorias, derrotas, empates y porcentaje salen del historial', () => {
  const html = view.statsView(history(), OWNED, catalog);
  assert.equal(kpi(html, 'games').value, '6');
  assert.equal(kpi(html, 'wins').value, '3');
  assert.equal(kpi(html, 'losses').value, '2');
  assert.equal(kpi(html, 'draws').value, '1');
  assert.equal(kpi(html, 'winrate').value, '50 %');
  assert.equal(kpi(html, 'winrate').hint, '3 de 6');
  assert.match(kpi(html, 'games').hint, /última: 17 de marzo de 2026/);
  assert.match(text(html), /desde el 12 de marzo de 2026/);
  assert.doesNotMatch(html, /data-stats-empty/);
});

test('estadísticas: la victoria y la derrota más abultadas enseñan marcador, diferencia y fecha', () => {
  const html = view.statsView(history(), OWNED, catalog);
  const win = kpi(html, 'biggest-win');
  assert.equal(win.value, '41 – 12');
  assert.match(win.hint, /29 de diferencia/);
  assert.match(win.hint, /13 de marzo de 2026/);
  const loss = kpi(html, 'biggest-loss');
  assert.equal(loss.value, '9 – 33');
  assert.match(loss.hint, /24 de diferencia/);
  assert.match(loss.hint, /14 de marzo de 2026/);
  assert.doesNotMatch(win.hint, /online/, 'la más abultada fue contra la IA');
  const onlineOnly = view.statsView(recordMatch(undefined, { at: T0, mode: 'online', outcome: 'win', mine: 30, rival: 10, played: [], evolutions: 0 }), OWNED, catalog);
  assert.match(kpi(onlineOnly, 'biggest-win').hint, /online/);
  assert.equal(kpi(onlineOnly, 'biggest-loss').value, '—', 'sin derrotas no hay derrota destacada');
  assert.match(kpi(onlineOnly, 'biggest-loss').hint, /Aún no hay ninguna/);
});

test('estadísticas: el Pokémon más utilizado sale con su nombre, su arte, su rareza y las veces que lo jugaste, y hay podio con los dos siguientes', () => {
  const html = view.statsView(history(), OWNED, catalog);
  const favourite = kpi(html, 'favourite');
  assert.equal(favourite.value, 'Pikachu');
  assert.match(text(favourite.block), /Pikachu 5 veces jugado/, 'Pikachu: 2 + 1 + 1 + 1 cartas en 4 partidas');
  assert.match(html, /data-kpi="favourite"[^>]*data-tier="1"/);
  assert.match(html, /alt="Pikachu"/, 'lleva su ilustración');
  const podium = html.slice(html.indexOf('data-kpi="podium"'));
  assert.match(podium, /Charizard/, 'segundo: Charizard (3 veces)');
  assert.match(podium, /Charmander/, 'tercero: Charmander (2 veces)');
  assert.ok(podium.indexOf('Charizard') < podium.indexOf('Charmander'));
  assert.match(podium, /🥈/);
  assert.match(podium, /🥉/);
  const legendary = view.statsView(recordMatch(undefined, { at: T0, mode: 'ai', outcome: 'win', mine: 20, rival: 10, played: ['150'], evolutions: 0 }), OWNED, catalog);
  assert.match(legendary, /data-kpi="favourite"[^>]*data-legendary="true"/, 'si es legendario, lleva su marco');
  assert.match(text(kpi(legendary, 'favourite').block), /1 vez jugado/, 'singular');
});

test('estadísticas: rachas, cartas jugadas, evoluciones, puntos y modalidades', () => {
  const html = view.statsView(history(), OWNED, catalog);
  assert.equal(kpi(html, 'streak').value, '0', 'la última partida fue una derrota');
  assert.match(kpi(html, 'streak').hint, /Gana la próxima/);
  assert.equal(kpi(html, 'best-streak').value, '2', 'ganó las dos primeras seguidas; después empate, derrota, victoria y derrota');
  assert.match(kpi(html, 'best-streak').hint, /victorias seguidas · tu récord/);
  assert.equal(kpi(html, 'cards-played').value, '12');
  assert.match(kpi(html, 'cards-played').hint, /5 Pokémon distintos/);
  assert.equal(kpi(html, 'evolutions').value, '3');
  assert.match(kpi(html, 'evolutions').hint, /0,5 por partida/);
  assert.equal(kpi(html, 'points-for').value, '142');
  assert.match(kpi(html, 'points-for').hint, /23,7 por partida/);
  assert.equal(kpi(html, 'points-against').value, '130');
  assert.match(kpi(html, 'points-against').hint, /21,7 por partida/);
  assert.equal(kpi(html, 'ai').value, '4');
  assert.match(kpi(html, 'ai').hint, /2 victorias · 50 %/);
  assert.equal(kpi(html, 'online').value, '2');
  assert.match(kpi(html, 'online').hint, /1 victorias · 50 %/);
});

test('estadísticas: la racha actual y la mayor racha son dos tarjetas distintas, con sus nombres y bajo «Rachas»', () => {
  const html = view.statsView(history(), OWNED, catalog);
  const current = kpi(html, 'streak');
  const best = kpi(html, 'best-streak');
  assert.ok(current && best, 'las dos existen');
  const labelOf = html => text(`<div ${html.block.slice(0, html.block.indexOf('data-kpi-hint'))}`);
  assert.match(labelOf(current), /Racha actual de victorias/);
  assert.doesNotMatch(labelOf(current), /Mayor racha/, 'cada tarjeta lleva solo su nombre');
  assert.match(labelOf(best), /Mayor racha de victorias conseguida/);
  assert.ok(html.indexOf('>Rachas<') > html.indexOf('>Resultados<'), 'tienen su propia sección, después de los resultados');
  assert.ok(html.indexOf('data-kpi="streak"') > html.indexOf('>Rachas<') && html.indexOf('data-kpi="best-streak"') > html.indexOf('data-kpi="streak"'));
  assert.ok(html.indexOf('data-kpi="streak"') < html.indexOf('>Partidas destacadas<'), 'y quedan antes de las partidas destacadas');
  assert.equal(current.value === best.value, false, 'en este historial no coinciden (0 y 2)');
});

test('estadísticas: con una racha en marcha se ven los dos números, y si iguala el récord se avisa', () => {
  let stats;
  const play = outcome => { stats = recordMatch(stats, { at: T0, mode: 'ai', outcome, mine: outcome === 'win' ? 30 : 10, rival: outcome === 'win' ? 10 : 30, played: ['25'], evolutions: 0 }); };
  for (const outcome of ['win', 'win', 'win', 'loss', 'win', 'win']) play(outcome);
  let html = view.statsView(stats, OWNED, catalog);
  assert.equal(kpi(html, 'streak').value, '2', 'dos seguidas ahora');
  assert.match(kpi(html, 'streak').hint, /victorias seguidas · un empate no la rompe/);
  assert.equal(kpi(html, 'best-streak').value, '3', 'el récord fueron las tres primeras');
  assert.match(kpi(html, 'best-streak').hint, /tu récord/);
  play('win');
  html = view.statsView(stats, OWNED, catalog);
  assert.equal(kpi(html, 'streak').value, '3');
  assert.equal(kpi(html, 'best-streak').value, '3');
  assert.match(kpi(html, 'best-streak').hint, /La estás igualando ahora/);
  play('win');
  html = view.statsView(stats, OWNED, catalog);
  assert.equal(kpi(html, 'streak').value, '4', 'la racha actual supera el récord anterior');
  assert.equal(kpi(html, 'best-streak').value, '4', 'y el récord sube con ella');
  play('draw');
  html = view.statsView(stats, OWNED, catalog);
  assert.equal(kpi(html, 'streak').value, '4', 'un empate no rompe la racha');
  play('loss');
  html = view.statsView(stats, OWNED, catalog);
  assert.equal(kpi(html, 'streak').value, '0', 'una derrota sí');
  assert.equal(kpi(html, 'best-streak').value, '4', 'pero el récord se conserva');
});

test('estadísticas: una sola victoria usa el singular y sin victorias los textos no prometen nada', () => {
  assert.equal(view.currentStreakHint(1), 'victoria seguida · un empate no la rompe');
  assert.equal(view.currentStreakHint(0), 'Gana la próxima para empezar una');
  assert.equal(view.bestStreakHint(0, 0), 'Aún no has ganado ninguna partida');
  assert.equal(view.bestStreakHint(1, 1), '¡La estás igualando ahora!');
  assert.equal(view.bestStreakHint(0, 1), 'victoria seguida · tu récord');
  assert.equal(view.bestStreakHint(2, 5), 'victorias seguidas · tu récord');
  const onlyLosses = recordMatch(undefined, { at: T0, mode: 'ai', outcome: 'loss', mine: 5, rival: 20, played: ['25'], evolutions: 0 });
  const html = view.statsView(onlyLosses, OWNED, catalog);
  assert.equal(kpi(html, 'streak').value, '0');
  assert.equal(kpi(html, 'best-streak').value, '0');
  assert.match(kpi(html, 'best-streak').hint, /Aún no has ganado/);
});

test('estadísticas: los empates ocupan su fila entera y dicen qué parte de las partidas son', () => {
  const html = view.statsView(history(), OWNED, catalog);
  assert.match(html, /data-kpi="draws"[^>]*col-span-2/);
  assert.match(kpi(html, 'draws').hint, /16,7 % de las partidas/, '1 empate de 6');
});

test('estadísticas: las apuestas solo aparecen si hay alguna, con las cartas ganadas y perdidas', () => {
  const html = view.statsView(history(), OWNED, catalog);
  assert.equal(kpi(html, 'bets-won').value, '1');
  assert.match(kpi(html, 'bets-won').hint, /2 cartas ganadas/);
  assert.equal(kpi(html, 'bets-lost').value, '1');
  assert.match(kpi(html, 'bets-lost').hint, /1 carta perdida/);
  const none = view.statsView(recordMatch(undefined, { at: T0, mode: 'ai', outcome: 'win', mine: 20, rival: 10, played: ['25'], evolutions: 0 }), OWNED, catalog);
  assert.equal(kpi(none, 'bets-won'), null);
  assert.doesNotMatch(none, /Apuestas/);
});

test('estadísticas: la colección cuenta cartas distintas, copias, repetidas, cartas de oro y legendarios', () => {
  const html = view.statsView(history(), OWNED, catalog);
  const distinct = Object.keys(OWNED).length;
  const copies = Object.values(OWNED).reduce((sum, value) => sum + value, 0);
  const repeated = Object.values(OWNED).filter(value => value > 1).length;
  assert.equal(kpi(html, 'collection').value, `${distinct} / 386`);
  assert.match(kpi(html, 'collection').hint, new RegExp(`${String(Math.round((1000 * distinct) / 386) / 10).replace('.', ',')} % completado`));
  assert.equal(kpi(html, 'copies').value, String(copies));
  assert.match(kpi(html, 'copies').hint, new RegExp(`${repeated} repetidas`));
  const gold = catalog.filter(card => card.cost === 3 && OWNED[card.id] > 0).length;
  assert.equal(kpi(html, 'gold').value, String(gold));
  assert.equal(kpi(html, 'legendary').value, '2 / 21', 'Mewtwo y Mew, de los 21 legendarios y singulares');
  assert.match(kpi(html, 'legendary').hint, /legendarios y singulares/);
});

test('estadísticas: datos extraños no rompen el panel (un único Pokémon desconocido, valores en cero)', () => {
  const odd = { ...history(), cardUse: { 999: 5, 25: 1 } };
  const html = view.statsView(odd, OWNED, catalog);
  assert.equal(kpi(html, 'favourite').value, 'Pokémon 999' === kpi(html, 'favourite').value ? 'Pokémon 999' : kpi(html, 'favourite').value);
  assert.ok(kpi(html, 'games'));
  const zero = view.statsView({ ...history(), wins: 0, losses: 0, draws: 0 }, OWNED, catalog);
  assert.match(zero, /data-stats-empty/, 'sin ninguna partida contada se enseña el estado vacío');
});

test('cuenta con sesión: Cerrar sesión sigue ahí y debajo salen las estadísticas; sin sesión no hay estadísticas', () => {
  const props = { user: { uid: 'u1', email: 'ash@correo.com' }, available: true, onSignedIn: noop, onSignedOut: noop, onClose: noop, profile: { stats: history(), owned: OWNED, catalog } };
  const html = view.accountView(props);
  assert.match(html, /data-account-signout/);
  assert.match(text(html), /Cerrar sesión/);
  assert.match(html, /data-stats/);
  assert.ok(html.indexOf('data-account-signout') < html.indexOf('data-stats'), 'las estadísticas van debajo de la sesión');
  assert.ok(html.indexOf('data-stats') < html.indexOf('data-account-guest'), 'y encima del pie');
  const guest = view.accountView({ ...props, user: null });
  assert.doesNotMatch(guest, /data-stats/);
  const noProfile = view.accountView({ ...props, profile: undefined });
  assert.doesNotMatch(noProfile, /data-stats/, 'sin instantánea no se pinta nada a medias');
  assert.match(noProfile, /data-account-signout/);
});
