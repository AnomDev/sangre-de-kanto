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
const { STARTER_COLLECTION } = await import(new URL('../src/game/drops.ts', import.meta.url));
const flow = await import(new URL('../src/online/betFlow.ts', import.meta.url));

const { betOutcome, betPhase, debtAction, CLAIM_AFTER_SECONDS } = flow;
const catalog = JSON.parse(await readFile(new URL('./fixtures/pokedex-gen1.json', import.meta.url), 'utf8')).map(pokemonToCard);
const ME = 'pabcdefabcdef1';
const RIVAL = 'pfedcbafedcba2';
const info = (extra = {}) => ({ name: 'Revancha', bet: 5, stakes: {}, settlement: null, forfeit: null, status: 'playing', ...extra });

let directory;
let view;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cartas-apuestas-'));
  const outfile = join(directory, 'render.cjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', nodePaths: [modules], logLevel: 'silent', define: { 'import.meta.env': '{}' } });
  view = createRequire(import.meta.url)(outfile);
});
after(async () => { await rm(directory, { recursive: true, force: true }); });

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const section = (html, marker) => html.split(marker)[1]?.split(/data-bet-pick=|data-bet-card=|data-open-room=/)[0] ?? '';
/** La etiqueta del botón de una apuesta del lobby. */
const betButton = (html, bet) => html.match(new RegExp(`<button[^>]*data-bet-option="${bet}"[^>]*>`))[0];

test('quién gana: el marcador manda, salvo un abandono, que siempre pierde quien se va', () => {
  const base = { bet: 5, playerId: ME, rivalId: RIVAL, gameWinner: null, info: info() };
  assert.equal(betOutcome(base), 'open');
  assert.equal(betOutcome({ ...base, gameWinner: 'P1' }), 'won');
  assert.equal(betOutcome({ ...base, gameWinner: 'AI' }), 'lost');
  assert.equal(betOutcome({ ...base, gameWinner: 'draw' }), 'draw');
  assert.equal(betOutcome({ ...base, info: info({ forfeit: ME }) }), 'lost', 'me fui: pierdo aunque fuera ganando');
  assert.equal(betOutcome({ ...base, gameWinner: 'AI', info: info({ forfeit: RIVAL }) }), 'won', 'el rival se fue: gano aunque fuera perdiendo');
  assert.equal(betOutcome({ ...base, info: info({ forfeit: 'ptercero000000' }) }), 'open', 'un abandono de alguien que no juega no cuenta');
  assert.equal(betOutcome({ ...base, rivalId: null, info: info({ forfeit: RIVAL }) }), 'open');
  assert.equal(betOutcome({ ...base, info: null, gameWinner: 'P1' }), 'won');
});

test('fases de la apuesta: sin apuesta nada, mientras se juega espera, y al acabar elige el ganador y espera el perdedor', () => {
  const base = { playerId: ME, rivalId: RIVAL, gameWinner: null, info: info() };
  assert.equal(betPhase({ ...base, bet: 0 }), 'none');
  assert.equal(betPhase({ ...base, bet: 0, gameWinner: 'P1' }), 'none', 'sin apuesta no hay nada que liquidar aunque haya ganador');
  assert.equal(betPhase({ ...base, bet: 5 }), 'undecided');
  assert.equal(betPhase({ ...base, bet: 5, gameWinner: 'draw' }), 'draw');
  assert.equal(betPhase({ ...base, bet: 5, gameWinner: 'P1' }), 'choose');
  assert.equal(betPhase({ ...base, bet: 5, gameWinner: 'AI' }), 'waiting');
  const picked = info({ settlement: { by: ME, picks: { 7: 1 } } });
  assert.equal(betPhase({ ...base, bet: 5, gameWinner: 'P1', info: picked }), 'done');
  assert.equal(betPhase({ ...base, bet: 5, gameWinner: 'AI', info: picked }), 'done');
  assert.equal(betPhase({ ...base, bet: 1, info: info({ forfeit: RIVAL }) }), 'choose', 'ganas por abandono sin que la partida haya terminado');
  assert.equal(betPhase({ ...base, bet: 1, info: info({ forfeit: ME }) }), 'waiting');
  assert.equal(betPhase({ ...base, bet: 5, gameWinner: 'draw', info: picked }), 'draw', 'un empate no se liquida aunque hubiera una elección');
});

test('deudas pendientes: se pagan si otro eligió, se olvidan si la sala desapareció o la elección es mía, y si no se espera', () => {
  assert.deepEqual(debtAction(null, ME), { kind: 'clear' });
  assert.deepEqual(debtAction(info(), ME), { kind: 'keep' });
  assert.deepEqual(debtAction(info({ settlement: { by: RIVAL, picks: { 7: 2 } } }), ME), { kind: 'pay', picks: { 7: 2 } });
  assert.deepEqual(debtAction(info({ settlement: { by: ME, picks: { 7: 2 } } }), ME), { kind: 'clear' }, 'yo gané: no debo nada');
  assert.ok(CLAIM_AFTER_SECONDS >= 30, 'no se puede reclamar la victoria por un simple recargo de página');
});

test('lobby: nombre de sala, tres apuestas, sala pública y la explicación de lo que se juega', () => {
  const html = view.lobby();
  const plain = text(html);
  assert.match(html, /data-room-name/);
  assert.match(html, /data-room-public/);
  assert.match(html, /checked=""/, 'por defecto la sala es pública');
  assert.equal((html.match(/data-bet-option="/g) ?? []).length, 3);
  assert.match(betButton(html, 0), /aria-checked="true"/, 'por defecto sin apuesta');
  assert.match(betButton(html, 1), /aria-checked="false"/);
  assert.match(betButton(html, 5), /aria-checked="false"/);
  assert.match(plain, /Sin apuesta/);
  assert.match(plain, /1 carta/);
  assert.match(plain, /5 cartas/);
  assert.match(plain, /Salas abiertas/);
  assert.match(plain, /Unirse con un código/);
  assert.match(plain, /Crear sala/);
  assert.match(plain, /Se juega solo por el premio de siempre/);
  assert.match(html, /data-no-rooms/);
  assert.doesNotMatch(html, /data-confirm-bet/);
});

test('lobby: con la colección inicial se pueden pagar las tres apuestas; con una justa, solo «sin apuesta»', () => {
  const rich = view.lobbyWith(catalog, STARTER_COLLECTION, false);
  for (const bet of [0, 1, 5]) assert.doesNotMatch(betButton(rich, bet), /disabled=""/, `apuesta ${bet}`);
  const minimal = {};
  for (const [cost, amount] of [[1, 7], [2, 5], [3, 3]]) catalog.filter(card => card.cost === cost).slice(0, amount).forEach(card => { minimal[card.id] = 1; });
  const poor = view.lobbyWith(catalog, minimal, false);
  assert.doesNotMatch(betButton(poor, 0), /disabled=""/, 'sin apuesta siempre se puede');
  assert.match(betButton(poor, 1), /disabled=""/, '1 carta no se puede pagar sin quedarse sin mazo');
  assert.match(betButton(poor, 5), /disabled=""/);
  assert.match(text(poor), /Con tu colección puedes perder como máximo 0/);
  const some = view.lobbyWith(catalog, STARTER_COLLECTION, false);
  assert.doesNotMatch(text(some), /Con tu colección puedes perder como máximo/, 'si puedes pagar las tres apuestas no hace falta avisar');
  const middle = view.lobbyWith(catalog, { ...minimal, 1: 3 }, false);
  assert.match(text(middle), /Con tu colección puedes perder como máximo 2/);
  assert.doesNotMatch(betButton(middle, 1), /disabled=""/, 'con 2 cartas que dar sí se puede apostar 1');
  assert.match(betButton(middle, 5), /disabled=""/, 'pero no 5');
});

test('lobby: enseña el aviso de arriba cuando lo hay', () => {
  assert.match(view.lobbyWith(catalog, STARTER_COLLECTION, true), /data-lobby-banner[^>]*>.*data-test-banner/);
  assert.doesNotMatch(view.lobbyWith(catalog, STARTER_COLLECTION, false), /data-lobby-banner/);
});

test('salas abiertas: cada una con su nombre, anfitrión y apuesta; entrar se desactiva si no puedes pagarla', () => {
  const rooms = [
    { code: 'KNT42', name: 'Revancha de Kanto', hostId: ME, hostName: 'Ash', bet: 5, at: 3 },
    { code: 'ABCDE', name: 'Partida amistosa', hostId: RIVAL, hostName: '', bet: 0, at: 2 },
    { code: 'FGHJK', name: 'Una carta', hostId: RIVAL, hostName: 'Misty', bet: 1, at: 1 },
  ];
  const html = view.openRoomsView(rooms, true, null, 5);
  assert.equal((html.match(/data-open-room="/g) ?? []).length, 3);
  const first = section(html, 'data-open-room="KNT42"');
  assert.match(text(first), /Revancha de Kanto/);
  assert.match(text(first), /de Ash/);
  assert.match(first, /data-bet-badge="5"/);
  assert.match(text(first), /5 cartas/);
  assert.match(text(section(html, 'data-open-room="ABCDE"')), /Entrenador anónimo/);
  assert.match(section(html, 'data-open-room="ABCDE"'), /data-bet-badge="0"/);
  assert.equal((html.match(/data-join-open="true" disabled=""/g) ?? []).length, 0, 'se puede entrar en todas');
  const capped = view.openRoomsView(rooms, true, null, 1);
  assert.match(section(capped, 'data-open-room="KNT42"'), /data-join-open="true" disabled="" title="No puedes pagar 5"/, 'con 1 sola carta que perder no se entra en una de 5');
  assert.doesNotMatch(section(capped, 'data-open-room="FGHJK"'), /disabled=""/);
  assert.match(view.openRoomsView(rooms, false, null, 5), /data-join-open="true" disabled=""/, 'sin Firebase no se puede entrar');
});

test('salas abiertas: sin salas lo explica y un fallo de lectura se avisa', () => {
  const empty = view.openRoomsView([], true, null, 5);
  assert.match(empty, /data-no-rooms/);
  assert.match(text(empty), /no hay ninguna sala abierta/);
  assert.match(text(view.openRoomsView([], false, null, 5)), /Sin conexión con Firebase/);
  const failed = view.openRoomsView([], true, 'No se pudo leer la lista de salas abiertas.', 5);
  assert.match(failed, /data-list-error/);
  assert.match(text(failed), /No se pudo leer la lista/);
});

const panel = (overrides = {}) => ({
  phase: 'choose', bet: 5, rivalName: 'Misty', catalog, pool: { 13: 3, 10: 1, 72: 4, ...STARTER_COLLECTION }, required: 5, picks: null, given: null,
  working: false, error: null, forfeit: null, iWon: true, onSubmit: async () => null, onClose: () => undefined, onLeave: () => undefined, ...overrides,
});

test('panel de apuesta, ganador: elige entre las cartas del perdedor con el contador de lo elegido', () => {
  const html = view.betPanelView(panel());
  const plain = text(html);
  assert.match(html, /data-bet-phase="choose"/);
  assert.match(html, /role="dialog"/);
  assert.match(text(html.match(/data-bet-title[^>]*>[^<]*/)[0]), /¡Ganas la apuesta!/);
  assert.match(plain, /Apuesta de 5 cartas/);
  assert.match(plain, /Elige 5 cartas de la colección de Misty/);
  assert.match(html, /data-bet-count[^>]*>0\/5 elegidas/);
  assert.match(html, /data-bet-best/);
  assert.match(html, /data-bet-confirm="true" disabled=""/, 'sin elegir no se puede confirmar');
  const ids = (html.match(/data-bet-pick="/g) ?? []).length;
  assert.equal(ids, Object.keys({ 13: 1, 10: 1, 72: 1, ...STARTER_COLLECTION }).length, 'una ficha por cada carta distinta del perdedor');
  assert.match(section(html, 'data-bet-pick="72"'), /×4/, 'se ve cuántas copias tiene');
  assert.doesNotMatch(html, /data-bet-pick="150"/, 'solo salen cartas que el perdedor tiene');
  const first = html.match(/data-bet-pick="(\d+)"/)[1];
  const values = [...html.matchAll(/data-bet-pick="(\d+)"/g)].map(match => match[1]);
  assert.equal(values[0], first);
  const cost = id => catalog.find(card => card.id === id).cost;
  assert.ok(cost(values[0]) >= cost(values.at(-1)), 'las más valiosas primero');
});

test('panel de apuesta, ganador: sin colección legible o sin nada que dar, no hay nada que cobrar', () => {
  const unreadable = view.betPanelView(panel({ pool: null, required: 0 }));
  assert.match(text(unreadable), /No se pudo leer la colección de Misty/);
  assert.doesNotMatch(unreadable, /data-bet-confirm/);
  assert.match(unreadable, /data-bet-close/);
  const nothing = view.betPanelView(panel({ required: 0 }));
  assert.match(text(nothing), /no tiene cartas que pueda entregar sin quedarse sin mazo/);
  const failed = view.betPanelView(panel({ error: 'No se pudo leer la apuesta de la sala.' }));
  assert.match(failed, /data-bet-error/);
});

test('panel de apuesta, perdedor: espera la elección, avisa de que se descontará y, si se fue, ofrece volver', () => {
  const waiting = view.betPanelView(panel({ phase: 'waiting', iWon: false, pool: null, required: 0 }));
  assert.match(waiting, /data-bet-phase="waiting"/);
  assert.match(text(waiting), /Pierdes la apuesta/);
  assert.match(text(waiting), /Misty está eligiendo 5 cartas de tu colección/);
  assert.match(text(waiting), /se te descontarán la próxima vez que abras el multijugador/);
  assert.doesNotMatch(waiting, /data-bet-leave/);
  const left = view.betPanelView(panel({ phase: 'waiting', iWon: false, forfeit: 'me' }));
  assert.match(left, /data-bet-forfeit/);
  assert.match(text(left), /Abandonaste la partida/);
  assert.match(left, /data-bet-leave/);
  assert.match(text(view.betPanelView(panel({ phase: 'waiting', bet: 1, iWon: false }))), /eligiendo 1 carta de tu colección/);
});

test('panel de apuesta, tras elegir: el ganador ve lo que se lleva y el perdedor lo que entregó', () => {
  const won = view.betPanelView(panel({ phase: 'done', picks: { 13: 2, 72: 1 }, iWon: true }));
  assert.match(text(won), /¡Te llevas las cartas!/);
  assert.equal((won.match(/data-bet-card="/g) ?? []).length, 2);
  assert.match(section(won, 'data-bet-card="13"'), /×2/);
  assert.match(text(won), /Weedle/);
  assert.doesNotMatch(won, /data-bet-pool/);
  const lost = view.betPanelView(panel({ phase: 'done', picks: { 13: 2, 72: 1 }, given: { 13: 2, 72: 1 }, iWon: false }));
  assert.match(text(lost), /Has entregado tus cartas/);
  assert.doesNotMatch(lost, /data-bet-partial/);
  const partial = view.betPanelView(panel({ phase: 'done', picks: { 13: 2, 72: 1 }, given: { 13: 1 }, iWon: false }));
  assert.match(text(partial), /Solo se pudieron entregar 1 carta de las 3 elegidas/);
  assert.equal((partial.match(/data-bet-card="/g) ?? []).length, 1, 'se enseña solo lo que de verdad se entregó');
  const none = view.betPanelView(panel({ phase: 'done', picks: { 13: 1 }, given: {}, iWon: false }));
  assert.equal((none.match(/data-bet-card="/g) ?? []).length, 1, 'sin dato de lo entregado se enseña lo que se eligió');
  const byForfeit = view.betPanelView(panel({ phase: 'done', picks: { 13: 1 }, iWon: true, forfeit: 'rival' }));
  assert.match(text(byForfeit), /Misty abandonó la partida/);
  assert.match(byForfeit, /data-bet-leave/);
});

test('panel de apuesta: el empate no cuesta nada', () => {
  const draw = view.betPanelView(panel({ phase: 'draw', iWon: false }));
  assert.match(text(draw), /Empate: nadie pierde cartas/);
  assert.match(text(draw), /ninguno de los dos entrega cartas/);
  assert.doesNotMatch(draw, /data-bet-confirm/);
});
