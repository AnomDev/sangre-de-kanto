import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { createGame } from '../src/game/gameEngine.ts';
import type { Card, Cell, GameState, PlayerId } from '../src/game/types.ts';
import { installBrowser, loadModule } from './_ui.ts';
import type { BrowserHandle, Mounted } from './_ui.ts';
import { catalog } from './_util.ts';

interface DuelView {
  readonly game: GameState;
  readonly hint: string | null;
  readonly selectedId: string | null;
  readonly validCells: ReadonlySet<string>;
  readonly copyPending: { readonly cardId: string; readonly cardName: string } | null;
  readonly evolutionPending: { readonly cardName: string; readonly forms: readonly Card[]; readonly restricted: boolean } | null;
  readonly summary: { readonly played: readonly string[]; readonly evolutions: number };
  selectCard(id: string): void;
  playAt(row: number, col: number): void;
  playCardAt(id: string, row: number, col: number): void;
  chooseEvolution(formId: string): void;
  playPlain(): void;
  cancelCopy(): void;
}

interface DuelModule {
  useDuel: (makeGame: () => GameState, mistakes?: number) => DuelView;
  useRejection: (key: string) => { message: string | null; show(text: string): void; clear(): void };
  setEvolutionCatalog: (cards: readonly Card[]) => void;
  ERROR_MESSAGES: Record<string, string>;
}

let browser: BrowserHandle;
let mounted: Mounted<DuelView> | null = null;
let module: Awaited<ReturnType<typeof loadModule<DuelModule>>>;

beforeEach(async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  browser = installBrowser({ touch: true, width: 390 });
  module = await loadModule<DuelModule>('tests/_entry-duel.ts', { hooks: true });
  module.setEvolutionCatalog(catalog);
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  browser.uninstall();
  mock.timers.reset();
});

const card = (id: string): Card => catalog.find((item) => item.id === id) as Card;
const eevee = card('133');
const second: Card = { ...eevee, id: '133#2' };
const ditto = card('132');
const ofType = (id: string, primaryType: string, power = 2): Card => ({ id, name: id, cost: 1, power, influencePattern: [[0, 1]], primaryType });
const held = (owner: PlayerId, item: Card): Cell => ({ owner, pawns: 0, card: item });

function start(hand: readonly Card[], cells: readonly [number, number, Cell][], pawns = 2): DuelView {
  const state = createGame({ hands: { P1: [...hand], AI: [] }, firstPlayer: 'P1' });
  const board = state.board.map((row) => row.slice());
  board[1][0] = { owner: 'P1', pawns, card: null };
  for (const [row, col, cell] of cells) board[row][col] = cell;
  const game: GameState = { ...state, board };
  mounted = module.__mount(() => module.useDuel(() => game, 0), {}) as unknown as Mounted<DuelView>;
  return mounted.result;
}
const duel = (): DuelView => (mounted as Mounted<DuelView>).result;
const act = (action: (view: DuelView) => void): void => (mounted as Mounted<DuelView>).act(() => action(duel()));
const eeveeOnBoard = (): [number, number, Cell] => [1, 0, held('P1', eevee)];
const at = (row: number, col: number): Card | null => duel().game.board[row][col].card;

// ---------------------------------------------------------------------------------------------------------------- Eevee en la partida

test('EEVEE (partida): sin ningún tipo en su fila, tocar la casilla avisa y no pierde ni la carta ni el turno', () => {
  start([second], [eeveeOnBoard(), [0, 2, held('AI', ofType('arriba', 'water'))]]);
  act((view) => view.selectCard(second.id));
  assert.equal(duel().selectedId, second.id);
  act((view) => view.playAt(1, 0));
  assert.equal(duel().hint, module.ERROR_MESSAGES.EVOLUTION_BLOCKED, 'el aviso sale en la barra de estado (con el dedo no hay hover)');
  assert.ok(duel().hint?.startsWith('No puede evolucionar'));
  assert.equal(at(1, 0)?.id, '133', 'el Eevee del tablero sigue igual');
  assert.ok(duel().game.hands.P1.some((item) => item.id === second.id), 'el segundo Eevee sigue en la mano');
  assert.equal(duel().game.current, 'P1', 'no se ha gastado el turno');
  assert.equal(duel().evolutionPending, null);
  assert.equal(duel().summary.evolutions, 0);
});

test('EEVEE (partida): el aviso se quita solo a los 4 segundos y también al elegir otra carta', () => {
  start([second, ofType('otra', 'fire')], [eeveeOnBoard()]);
  act((view) => view.selectCard(second.id));
  act((view) => view.playAt(1, 0));
  assert.ok(duel().hint !== null);
  mock.timers.tick(3999);
  assert.ok(duel().hint !== null, 'a los 3,999 s sigue');
  mock.timers.tick(1);
  assert.equal(duel().hint, null, 'a los 4 s desaparece');
  act((view) => view.playAt(1, 0));
  assert.ok(duel().hint !== null);
  act((view) => view.selectCard('otra'));
  assert.equal(duel().hint, null, 'al elegir otra carta el aviso ya no tiene sentido');
});

test('EEVEE (partida): arrastrar y soltar la carta en la casilla bloqueada da el mismo aviso', () => {
  start([second], [eeveeOnBoard()]);
  act((view) => view.playCardAt(second.id, 1, 0));
  assert.equal(duel().hint, module.ERROR_MESSAGES.EVOLUTION_BLOCKED);
  assert.equal(at(1, 0)?.id, '133');
  assert.ok(duel().game.hands.P1.some((item) => item.id === second.id));
});

test('EEVEE (partida): con un solo tipo disponible evoluciona a esa forma sin preguntar', () => {
  for (const [type, formId] of [['water', '134'], ['electric', '135'], ['fire', '136'], ['psychic', '196'], ['dark', '197'], ['grass', '470'], ['ice', '471']] as const) {
    mounted?.unmount();
    start([second], [eeveeOnBoard(), [1, 3, held('AI', ofType('t', type))]]);
    act((view) => view.selectCard(second.id));
    act((view) => view.playAt(1, 0));
    assert.equal(duel().evolutionPending, null, `${type}: no pregunta`);
    assert.equal(at(1, 0)?.id, formId, `${type}: evoluciona a ${formId}`);
    assert.equal(duel().summary.evolutions, 1);
    assert.equal(duel().hint, null);
  }
});

test('EEVEE (partida): con varios tipos disponibles ofrece solo esas formas y lo explica; una no permitida se ignora', () => {
  start([second], [eeveeOnBoard(), [1, 3, held('AI', ofType('a', 'water'))], [1, 4, held('P1', ofType('b', 'fire'))]]);
  act((view) => view.selectCard(second.id));
  act((view) => view.playAt(1, 0));
  const pending = duel().evolutionPending;
  assert.ok(pending !== null);
  assert.deepEqual(pending.forms.map((form) => form.id), ['134', '136'], 'solo Vaporeon y Flareon');
  assert.equal(pending.restricted, true, 'el panel avisa de que está filtrado');
  assert.equal(duel().hint, 'Elige la forma a la que evoluciona Eevee.');
  act((view) => view.chooseEvolution('135'));
  assert.ok(duel().evolutionPending !== null && at(1, 0)?.id === '133', 'Jolteon no está permitido: se ignora');
  act((view) => view.chooseEvolution('136'));
  assert.equal(duel().evolutionPending, null);
  assert.equal(at(1, 0)?.id, '136', 'Flareon');
  assert.equal(at(1, 0)?.power, card('136').power + 1, 'con el +1 de evolucionar');
});

test('EEVEE (partida): cancelar la elección de forma no gasta nada', () => {
  start([second], [eeveeOnBoard(), [1, 3, held('AI', ofType('a', 'water'))], [1, 4, held('P1', ofType('b', 'fire'))]]);
  act((view) => view.selectCard(second.id));
  act((view) => view.playAt(1, 0));
  assert.ok(duel().evolutionPending !== null);
  act((view) => view.cancelCopy());
  assert.equal(duel().evolutionPending, null);
  assert.equal(at(1, 0)?.id, '133');
  assert.ok(duel().game.hands.P1.some((item) => item.id === second.id));
});

test('EEVEE (partida): otros Pokémon con ramas (Tyrogue) siguen preguntando sin condiciones y sin avisar de filtros', () => {
  const tyrogue = card('236');
  start([{ ...tyrogue, id: '236#2' }], [[1, 0, held('P1', tyrogue)]]);
  act((view) => view.selectCard('236#2'));
  act((view) => view.playAt(1, 0));
  const pending = duel().evolutionPending;
  assert.ok(pending !== null && pending.forms.length === 3 && pending.restricted === false);
});

// ---------------------------------------------------------------------------------------------------------------- Ditto en la partida

const rowCards = (): [number, number, Cell][] => [[1, 3, held('AI', ofType('rival-fila', 'normal', 5))], [1, 4, held('P1', ofType('propia-fila', 'normal', 3))], [0, 2, held('AI', ofType('arriba', 'normal', 7))], [2, 2, held('P1', ofType('abajo', 'normal', 6))]];

test('DITTO (partida): solo deja elegir cartas de su fila; tocar otra fila no hace nada y tocar una de su fila copia', () => {
  start([ditto], rowCards());
  act((view) => view.selectCard(ditto.id));
  act((view) => view.playAt(1, 0));
  assert.ok(duel().copyPending !== null, 'queda a medias esperando el objetivo');
  assert.equal(duel().hint, 'Elige la carta de su fila en la que se transforma Ditto.');
  assert.deepEqual([...duel().validCells].sort(), ['1,3', '1,4'], 'solo las dos de su fila');
  act((view) => view.playAt(0, 2));
  act((view) => view.playAt(2, 2));
  assert.ok(duel().copyPending !== null && at(1, 0) === null, 'las cartas de otras filas se ignoran');
  act((view) => view.playAt(1, 3));
  assert.equal(duel().copyPending, null);
  assert.equal(at(1, 0)?.copyOf, 'rival-fila');
  assert.equal(at(1, 0)?.cost, 2, 'conserva el coste 2');
  assert.equal(at(1, 0)?.power, 4, 'copia con 1 menos de poder');
});

test('DITTO (partida): «Jugar como Ditto» y cancelar siguen funcionando, y sin cartas en su fila se juega directo', () => {
  start([ditto], rowCards());
  act((view) => view.selectCard(ditto.id));
  act((view) => view.playAt(1, 0));
  act((view) => view.cancelCopy());
  assert.equal(duel().copyPending, null);
  assert.equal(at(1, 0), null, 'cancelar no juega nada');
  act((view) => view.playAt(1, 0));
  act((view) => view.playPlain());
  assert.equal(at(1, 0)?.name, 'Ditto');

  mounted?.unmount();
  start([ditto], [[0, 2, held('AI', ofType('arriba', 7))], [2, 2, held('P1', ofType('abajo', 6))]]);
  act((view) => view.selectCard(ditto.id));
  act((view) => view.playAt(1, 0));
  assert.equal(duel().copyPending, null, 'no hay nada que elegir en su fila: no pregunta');
  assert.equal(at(1, 0)?.name, 'Ditto', 'se juega como Ditto');
});

test('DITTO (partida): con 1 peón ya no se puede jugar (cuesta 2) y la barra de estado lo explica', () => {
  start([ditto], rowCards(), 1);
  act((view) => view.selectCard(ditto.id));
  act((view) => view.playAt(1, 0));
  assert.equal(duel().copyPending, null);
  assert.equal(at(1, 0), null, 'no se coloca');
});

// ---------------------------------------------------------------------------------------------------------------- aviso temporal

test('AVISO: useRejection dura 4 s, se reinicia si llega otro y se limpia al cambiar de clave', () => {
  const view = module.__mount((props: { key: string }) => module.useRejection(props.key), { key: 'a' });
  view.act(() => view.result.show('uno'));
  assert.equal(view.result.message, 'uno');
  mock.timers.tick(3000);
  view.act(() => view.result.show('dos'));
  mock.timers.tick(3000);
  assert.equal(view.result.message, 'dos', 'el segundo aviso reinicia la cuenta atrás');
  mock.timers.tick(1000);
  assert.equal(view.result.message, null);
  view.act(() => view.result.show('tres'));
  view.rerender({ key: 'b' });
  assert.equal(view.result.message, null, 'cambiar de turno o de carta lo borra');
  view.act(() => view.result.show('cuatro'));
  view.unmount();
  mock.timers.tick(5000);
});
