import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getPlacementError, getWinner, pass, playCard, scoreBoard } from '../src/game/gameEngine.ts';
import { LESSON_ORDER, LESSON_STEPS, TUTORIAL_MODAL_DELAY_MS, TUTORIAL_RIVAL_DELAY_MS, TUTORIAL_STEPS, TUTORIAL_STORAGE_KEY, buildLessonGame, canBuildTutorial, stepNeedsPause, buildTutorialGame, hasSeenTutorial, isStepDone, markTutorialOffered, markTutorialSeen, resetTutorialOffered, tutorialAllowed, tutorialContext, tutorialRivalMove, wasTutorialOffered } from '../src/game/tutorial.ts';
import type { TutorialStep, TutorialStorage } from '../src/game/tutorial.ts';
import type { Card, GameState } from '../src/game/types.ts';
import { resetLanguage, setLanguage } from '../src/i18n/index.ts';
import { byData, click, findAll, installBrowser, loadModule } from './_ui.ts';
import type { Node } from './_ui.ts';
import type { BrowserHandle, Mounted } from './_ui.ts';
import { catalog } from './_util.ts';

/** Sustituto de `localStorage`. */
function fakeStorage(initial: Record<string, string> = {}): TutorialStorage & { readonly data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

/**
 * Juega el tutorial entero con el motor, paso a paso y en orden, como lo vería el jugador: cada paso que habla se lee con la partida tal y como está en ese momento.
 * Devuelve el texto de cada paso y la partida final.
 */
function replay(): { readonly texts: readonly string[]; readonly final: GameState; readonly turns: readonly number[] } {
  let game = buildTutorialGame(catalog) as GameState;
  const texts: string[] = [];
  const turns: number[] = [];
  for (const step of TUTORIAL_STEPS) {
    texts.push(step.text(tutorialContext(game)));
    if (step.kind === 'play') {
      assert.equal(game.current, 'P1', `${step.cardId}: es el turno del jugador`);
      assert.equal(game.turn, step.turn, `${step.cardId}: el turno del paso coincide con el de la partida`);
      assert.equal(getPlacementError(game, step.cardId, step.row, step.col), null, `${step.cardId} en (${step.row},${step.col}) es legal`);
      const result = playCard(game, step.cardId, step.row, step.col);
      assert.ok(result.ok);
      game = result.state;
    } else if (step.kind === 'rival') {
      assert.equal(game.current, 'AI');
      assert.equal(game.turn, step.turn, 'el turno del rival coincide');
      const move = tutorialRivalMove(game);
      const result = move === null ? pass(game) : playCard(game, move.cardId, move.row, move.col);
      assert.ok(result.ok, 'la jugada del rival es legal');
      game = result.state;
    } else if (step.kind === 'pass') {
      assert.equal(game.turn, step.turn);
      const result = pass(game);
      assert.ok(result.ok);
      game = result.state;
    }
    if (step.kind === 'play' || step.kind === 'rival' || step.kind === 'pass') turns.push(step.turn);
  }
  return { texts, final: game, turns };
}

// ---------------------------------------------------------------------------------------------------------------- guion

test('TUTORIAL (guion): las cartas existen en la Pokédex y la partida guionizada se juega entera con el motor', () => {
  const game = buildTutorialGame(catalog);
  assert.ok(game !== null);
  assert.deepEqual(game.hands.P1.map((card) => card.name), ['Bulbasaur', 'Raichu', 'Squirtle', 'Pikachu']);
  assert.deepEqual(game.hands.AI.map((card) => card.name), ['Doduo', 'Pidgey']);
  assert.equal(game.current, 'P1');
  assert.equal(game.turn, 0);
  const { final, turns } = replay();
  assert.equal(final.status, 'finished', 'la práctica termina con dos pases seguidos');
  assert.equal(getWinner(final), 'P1', 'el jugador gana su primera partida');
  assert.deepEqual(scoreBoard(final.board).totals, { P1: 8, AI: 4 });
  assert.deepEqual(scoreBoard(final.board).rows.map((row) => [row.P1, row.AI, row.winner]), [[5, 0, 'P1'], [3, 4, 'AI'], [3, 2, 'P1']], 'fila de arriba suya, la del medio del rival, la de abajo recuperada');
  assert.deepEqual(turns, [0, 1, 2, 3, 4, 5, 6], 'cada turno de la partida tiene un paso y en orden');
});

test('TUTORIAL (guion): el catálogo sin alguna de las cartas no monta el tutorial', () => {
  assert.equal(buildTutorialGame(catalog.filter((card) => card.id !== '84')), null);
  assert.equal(buildTutorialGame([]), null);
});

test('TUTORIAL (guion): los textos cuentan lo que se ve y no dejan huecos sin rellenar', () => {
  const { texts } = replay();
  assert.equal(texts.length, TUTORIAL_STEPS.length);
  for (const text of texts) assert.ok(text.length > 20 && !/[{}]/.test(text), `texto con hueco o vacío: ${text}`);
  const bySubstring = (needle: string): string | undefined => texts.find((text) => text.includes(needle));
  assert.ok(bySubstring('Fila central: tú 3 contra 4') !== undefined, 'el rival va ganando la fila del medio 4 a 3');
  assert.ok(bySubstring('esos 5 puntos') !== undefined && bySubstring('gana él por 2 a 0') !== undefined, 'fila de arriba 5 y fila de abajo del rival 2 a 0');
  assert.ok(bySubstring('Ahora vas ganando 8 a 4') !== undefined, 'marcador antes de pasar');
  assert.ok(bySubstring('primera partida por 8 a 4') !== undefined, 'marcador final');
  assert.ok(bySubstring('Bulbasaur') !== undefined && bySubstring('Raichu') !== undefined && bySubstring('Squirtle') !== undefined);
});

test('TUTORIAL (guion): los pasos que hablan caen siempre en el turno del jugador: el rival no mueve mientras se explica algo', () => {
  let game = buildTutorialGame(catalog) as GameState;
  for (const step of TUTORIAL_STEPS) {
    if (step.kind === 'say' || step.kind === 'end') assert.ok(game.current === 'P1' || game.status === 'finished', `un paso «${step.kind}» no puede caer en el turno del rival`);
    if (step.kind === 'play') game = (playCard(game, step.cardId, step.row, step.col) as { state: GameState }).state;
    else if (step.kind === 'rival') {
      const move = tutorialRivalMove(game);
      game = ((move === null ? pass(game) : playCard(game, move.cardId, move.row, move.col)) as { state: GameState }).state;
    } else if (step.kind === 'pass') game = (pass(game) as { state: GameState }).state;
  }
});

test('TUTORIAL (guion): isStepDone y tutorialAllowed describen cada paso', () => {
  const game = buildTutorialGame(catalog) as GameState;
  const play = TUTORIAL_STEPS.find((step) => step.kind === 'play') as Extract<TutorialStep, { kind: 'play' }>;
  const say = TUTORIAL_STEPS[0];
  assert.equal(isStepDone(play, game), false);
  assert.equal(isStepDone(play, { ...game, turn: play.turn + 1 }), true);
  assert.equal(isStepDone(say, { ...game, turn: 99 }), false, 'los pasos que hablan los cierra el jugador');
  assert.equal(tutorialAllowed(say), null);
  assert.deepEqual(tutorialAllowed(play), { cardId: play.cardId, row: play.row, col: play.col });
  assert.equal(tutorialAllowed(TUTORIAL_STEPS.find((step) => step.kind === 'pass')), 'pass');
  assert.equal(tutorialAllowed(TUTORIAL_STEPS.find((step) => step.kind === 'rival')), null);
  assert.equal(tutorialAllowed(undefined), null);
});

test('TUTORIAL (guion): el rival juega Doduo, luego Pidgey y después pasa; en turnos pares no juega', () => {
  const game = buildTutorialGame(catalog) as GameState;
  assert.deepEqual(tutorialRivalMove({ ...game, turn: 1 }), { cardId: '84', row: 1, col: 4 });
  assert.deepEqual(tutorialRivalMove({ ...game, turn: 3 }), { cardId: '16', row: 2, col: 4 });
  assert.equal(tutorialRivalMove({ ...game, turn: 5 }), null);
  assert.equal(tutorialRivalMove({ ...game, turn: 7 }), null);
  assert.equal(tutorialRivalMove({ ...game, turn: 2 }), null);
});

// ---------------------------------------------------------------------------------------------------------------- «ya visto»

test('TUTORIAL (primer arranque): se recuerda que ya se vio; sin almacenamiento o si falla no se vuelve a abrir solo', () => {
  const storage = fakeStorage();
  assert.equal(hasSeenTutorial(storage), false, 'la primera vez no está visto');
  markTutorialSeen(storage);
  assert.equal(storage.data.get(TUTORIAL_STORAGE_KEY), '1');
  assert.equal(hasSeenTutorial(storage), true);
  assert.equal(hasSeenTutorial(fakeStorage({ [TUTORIAL_STORAGE_KEY]: '0' })), false, 'un valor que no es «1» no cuenta como visto');
  assert.equal(hasSeenTutorial(null), true, 'sin almacenamiento no se insiste en cada arranque');
  const broken: TutorialStorage = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('bloqueado'); } };
  assert.equal(hasSeenTutorial(broken), true);
  assert.doesNotThrow(() => markTutorialSeen(broken));
  assert.doesNotThrow(() => markTutorialSeen(null));
});

test('TUTORIAL (primer arranque): una vez ofrecido en la sesión no reaparece al volver a montar la pantalla (p. ej. al iniciar sesión)', () => {
  resetTutorialOffered();
  assert.equal(wasTutorialOffered(), false, 'al abrir el juego aún no se ha ofrecido');
  markTutorialOffered();
  assert.equal(wasTutorialOffered(), true);
  resetTutorialOffered();
  assert.equal(wasTutorialOffered(), false);
});

// ---------------------------------------------------------------------------------------------------------------- inglés

test('TUTORIAL (inglés): todos los textos del Profesor están traducidos y con los mismos huecos', () => {
  const spanish = replay().texts;
  setLanguage('en');
  try {
    const english = replay().texts;
    assert.equal(english.length, spanish.length);
    english.forEach((text, index) => {
      assert.notEqual(text, spanish[index], `sin traducir el paso ${index}: ${spanish[index]}`);
      assert.ok(!/[{}]/.test(text), `hueco sin rellenar en inglés (paso ${index}): ${text}`);
      assert.ok(!/[áéíóúñ¡¿]/.test(text.replace(/Pokéball|Pokémon/g, '')), `quedan restos en español en el paso ${index}: ${text}`);
    });
    assert.ok(english.some((text) => text.includes('Middle row: you 3 against 4')));
    assert.ok(english.some((text) => text.includes('by 8 to 4')));
  } finally {
    resetLanguage();
  }
});

// ---------------------------------------------------------------------------------------------------------------- el hook (partida de práctica)

interface TutorialView {
  readonly duel: {
    readonly game: GameState;
    readonly hint: string | null;
    readonly selectedId: string | null;
    readonly validCells: ReadonlySet<string>;
    readonly winner: string | null;
    readonly score: { readonly totals: Readonly<Record<string, number>> };
    selectCard(id: string): void;
    playAt(row: number, col: number): void;
    playCardAt(id: string, row: number, col: number): void;
    passTurn(): void;
  };
  readonly step: TutorialStep;
  readonly index: number;
  readonly text: string;
  readonly canAdvance: boolean;
  readonly playableCards: ReadonlySet<string>;
  advance(): void;
  restart(): void;
}

interface TutorialModule {
  useTutorial: (catalog: readonly Card[]) => TutorialView;
  setEvolutionCatalog: (cards: readonly Card[]) => void;
}

let browser: BrowserHandle;
let mounted: Mounted<TutorialView> | null = null;
let module: Awaited<ReturnType<typeof loadModule<TutorialModule>>>;

beforeEach(async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  browser = installBrowser({ touch: true, width: 390 });
  module = await loadModule<TutorialModule>('tests/_entry-tutorial.ts', { hooks: true });
  module.setEvolutionCatalog(catalog);
  mounted = module.__mount(() => module.useTutorial(catalog), {}) as unknown as Mounted<TutorialView>;
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  browser.uninstall();
  mock.timers.reset();
});

const tutorial = (): TutorialView => (mounted as Mounted<TutorialView>).result;
const act = (action: (view: TutorialView) => void): void => (mounted as Mounted<TutorialView>).act(() => action(tutorial()));
const next = (times = 1): void => {
  for (let index = 0; index < times; index++) act((view) => view.advance());
};
const AI_DELAY = TUTORIAL_RIVAL_DELAY_MS;

test('TUTORIAL (partida): empieza hablando el Profesor y mientras habla no se puede tocar nada', () => {
  assert.equal(tutorial().index, 0);
  assert.equal(tutorial().step.kind, 'say');
  assert.equal(tutorial().canAdvance, true);
  assert.ok(tutorial().text.includes('Profesor Oak'));
  assert.equal(tutorial().playableCards.size, 0, 'todas las cartas atenuadas');
  act((view) => view.duel.selectCard('1'));
  assert.equal(tutorial().duel.selectedId, null, 'no se puede elegir carta mientras habla');
  assert.equal(tutorial().duel.hint, 'Escucha al Profesor Oak y pulsa «Siguiente».');
  act((view) => view.duel.passTurn());
  assert.equal(tutorial().duel.game.consecutivePasses, 0, 'tampoco pasar');
  assert.equal(tutorial().duel.game.turn, 0);
});

test('TUTORIAL (partida): el aviso de «ahora no» se quita solo y al cambiar de paso', () => {
  act((view) => view.duel.selectCard('1'));
  assert.ok(tutorial().duel.hint !== null);
  mock.timers.tick(3499);
  assert.ok(tutorial().duel.hint !== null, 'a los 3,499 s sigue');
  mock.timers.tick(1);
  assert.equal(tutorial().duel.hint, null, 'a los 3,5 s desaparece');
  act((view) => view.duel.selectCard('1'));
  assert.ok(tutorial().duel.hint !== null);
  next();
  assert.equal(tutorial().duel.hint, null, 'al pasar al siguiente paso el aviso ya no tiene sentido');
});

test('TUTORIAL (partida): al jugar solo vale la carta y la casilla que pide el paso', () => {
  next(5);
  assert.equal(tutorial().step.kind, 'play');
  assert.deepEqual([...tutorial().playableCards], ['1'], 'solo Bulbasaur se puede jugar');
  act((view) => view.duel.selectCard('7'));
  assert.equal(tutorial().duel.selectedId, null, 'Squirtle no es la carta de este paso');
  assert.equal(tutorial().duel.hint, 'Ahora toca jugar la carta que te indica el Profesor Oak.');
  act((view) => view.duel.playAt(1, 0));
  assert.equal(tutorial().duel.game.turn, 0, 'sin carta elegida no se juega');
  assert.equal(tutorial().duel.hint, 'Primero elige la carta que te indica el Profesor Oak.');
  act((view) => view.duel.selectCard('1'));
  assert.equal(tutorial().duel.selectedId, '1');
  assert.deepEqual([...tutorial().duel.validCells], ['1,0'], 'solo se ilumina la casilla central de la columna');
  act((view) => view.duel.playAt(0, 0));
  assert.equal(tutorial().duel.game.turn, 0, 'una casilla legal pero que no es la del paso no cuenta');
  assert.equal(tutorial().duel.hint, 'Esa no es la casilla: juega la carta en la casilla marcada.');
  act((view) => view.duel.playCardAt('1', 2, 0));
  assert.equal(tutorial().duel.game.turn, 0, 'arrastrar a otra casilla tampoco');
  act((view) => view.duel.passTurn());
  assert.equal(tutorial().duel.game.consecutivePasses, 0, 'pasar tampoco está permitido');
  act((view) => view.duel.playAt(1, 0));
  assert.equal(tutorial().duel.game.turn, 1, 'la jugada correcta sí se hace');
  assert.equal(tutorial().duel.game.board[1][0].card?.id, '1');
});

test('TUTORIAL (partida): arrastrar y soltar la carta correcta en la casilla correcta también vale', () => {
  next(5);
  act((view) => view.duel.playCardAt('1', 1, 0));
  assert.equal(tutorial().duel.game.turn, 1);
  assert.equal(tutorial().duel.game.board[1][0].card?.id, '1');
});

test('TUTORIAL (partida): recorrido completo con los gestos del jugador', () => {
  const tap = (cardId: string, row: number, col: number): void => {
    act((view) => view.duel.selectCard(cardId));
    act((view) => view.duel.playAt(row, col));
  };
  next(5);
  assert.equal(tutorial().step.kind, 'play');
  tap('1', 1, 0);
  assert.equal(tutorial().step.kind, 'rival', 'tras jugar, le toca al rival y el Profesor lo anuncia');
  assert.equal(tutorial().duel.game.current, 'AI');
  assert.equal(tutorial().canAdvance, false, 'mientras juega el rival no hay botón');
  mock.timers.tick(AI_DELAY);
  assert.equal(tutorial().duel.game.board[1][4].card?.name, 'Doduo', 'el rival juega a Doduo en la fila central');
  assert.equal(tutorial().step.kind, 'say', 'el tutorial sigue solo con una explicación');
  assert.equal(tutorial().duel.game.current, 'P1');
  assert.equal(tutorial().duel.game.board[0][0].pawns, 2, 'Bulbasaur reforzó la casilla de arriba');
  assert.equal(tutorial().duel.game.board[2][0].pawns, 2, 'y la de abajo');
  next(2);
  assert.equal(tutorial().step.kind, 'play');
  assert.ok(tutorial().text.includes('Raichu'));
  tap('26', 0, 0);
  assert.equal(tutorial().duel.game.board[0][0].card?.name, 'Raichu');
  mock.timers.tick(AI_DELAY);
  assert.equal(tutorial().duel.game.board[2][4].card?.name, 'Pidgey');
  assert.equal(tutorial().step.kind, 'say');
  next();
  assert.equal(tutorial().step.kind, 'play');
  tap('7', 2, 0);
  assert.equal(tutorial().duel.game.board[2][0].card?.name, 'Squirtle');
  mock.timers.tick(AI_DELAY);
  assert.equal(tutorial().duel.game.consecutivePasses, 1, 'el rival ha pasado');
  assert.equal(tutorial().step.kind, 'say');
  assert.ok(tutorial().text.includes('Ahora vas ganando 8 a 4'));
  next();
  assert.equal(tutorial().step.kind, 'pass');
  act((view) => view.duel.selectCard('25'));
  assert.equal(tutorial().duel.selectedId, null, 'Pikachu se queda sin jugar: no hace falta usar todas las cartas');
  act((view) => view.duel.passTurn());
  assert.equal(tutorial().duel.game.status, 'finished');
  assert.equal(tutorial().step.kind, 'end');
  assert.equal(tutorial().duel.winner, 'P1');
  assert.deepEqual(tutorial().duel.score.totals, { P1: 8, AI: 4 });
  assert.ok(tutorial().text.includes('8 a 4'));
  assert.equal(tutorial().canAdvance, false, 'el último paso se cierra con «¡A jugar!», no con «Siguiente»');
});

test('TUTORIAL (partida): reiniciar vuelve al primer paso con la partida intacta', () => {
  next(5);
  act((view) => view.duel.selectCard('1'));
  act((view) => view.duel.playAt(1, 0));
  mock.timers.tick(AI_DELAY);
  assert.ok(tutorial().duel.game.turn >= 2);
  act((view) => view.restart());
  assert.equal(tutorial().index, 0);
  assert.equal(tutorial().duel.game.turn, 0);
  assert.equal(tutorial().duel.game.hands.P1.length, 4);
  assert.equal(tutorial().duel.game.board[1][0].card, null);
  assert.equal(tutorial().duel.selectedId, null);
});

test('TUTORIAL (partida): avanzar con «Siguiente» no pasa de un paso que no habla', () => {
  next(5);
  const index = tutorial().index;
  next(3);
  assert.equal(tutorial().index, index, 'en un paso de jugada «Siguiente» no hace nada');
});

// ---------------------------------------------------------------------------------------------------------------- la pantalla

async function renderTutorialScreen(askToHide: boolean, language = 'es-ES'): Promise<string> {
  const handle = installBrowser({ touch: true, width: 390, height: 844, language });
  try {
    const loaded = await loadModule<Record<string, unknown>>('src/components/Tutorial.tsx');
    return renderToStaticMarkup(createElement(loaded.Tutorial as never, { catalog, askToHide, onExit: () => undefined } as never));
  } finally {
    handle.uninstall();
  }
}

test('TUTORIAL (pantalla): enseña al Profesor Oak, su texto, «Siguiente» y «Saltar», con la mano atenuada y sin premio', async () => {
  const html = await renderTutorialScreen(false);
  assert.ok(html.includes('data-tutorial'), 'la guía del Profesor está');
  assert.ok(/data-tutorial-oak[^>]*src="[^"]*ProfesorOak[^"]*\.png"/.test(html) || /src="[^"]*ProfesorOak[^"]*\.png"[^>]*data-tutorial-oak/.test(html), 'lleva la imagen del Profesor');
  assert.ok(html.includes('Soy el Profesor Oak'));
  assert.ok(html.includes('data-tutorial-next') && html.includes('data-tutorial-skip'));
  assert.ok(!html.includes('data-tutorial-finish'), 'el botón de terminar solo sale al final');
  for (const id of ['1', '26', '7', '25']) assert.ok(html.includes(`data-card="${id}"`), `la carta ${id} está en la mano`);
  assert.equal((html.match(/data-dim="true"/g) ?? []).length, 4, 'mientras habla el Profesor las 4 cartas están atenuadas');
  assert.ok(!html.includes('data-reward'), 'el tutorial no da premios');
  assert.ok(!html.includes('data-end-summary'), 'y la partida no ha terminado');
});

test('TUTORIAL (pantalla): «No volver a mostrar» solo se ofrece cuando el tutorial se abre solo al arrancar', async () => {
  const first = await renderTutorialScreen(true);
  assert.ok(first.includes('data-tutorial-hide'), 'la primera vez sale la casilla');
  assert.ok(first.includes('No volver a mostrar'));
  assert.ok(!/data-tutorial-hide[^>]*checked/.test(first), 'y empieza sin marcar');
  const replay = await renderTutorialScreen(false);
  assert.ok(!replay.includes('data-tutorial-hide'), 'al repetirlo desde Ajustes no tiene sentido ofrecerla');
});

test('TUTORIAL (pantalla): en inglés la casilla y los botones están traducidos', async () => {
  const html = await renderTutorialScreen(true, 'en-GB');
  assert.ok(html.includes('Don&#x27;t show again') || html.includes("Don't show again"), 'casilla en inglés');
  assert.ok(html.includes('Skip tutorial') && html.includes('Next'), 'botones en inglés');
  assert.ok(html.includes('Hello, trainer!'), 'el Profesor habla en inglés');
  assert.ok(!html.includes('No volver a mostrar') && !html.includes('Saltar tutorial'));
});

// ---------------------------------------------------------------------------------------------------------------- salir del tutorial

interface ScreenProps {
  readonly duel: TutorialView['duel'];
  readonly notices: Node;
  readonly onRestart: () => void;
  readonly onExit: () => void;
}

interface GuideProps {
  readonly askToHide: boolean;
  readonly hide: boolean;
  readonly isEnd: boolean;
  readonly onToggleHide: () => void;
  readonly onAdvance: () => void;
  readonly onFinish: () => void;
  readonly onSkip: () => void;
}

/** Monta la pantalla del tutorial y devuelve lo que ve el jugador (la pantalla de partida y la guía del Profesor) más las salidas que ha avisado a la aplicación. */
async function openTutorialScreen(askToHide: boolean) {
  const loaded = await loadModule<{ Tutorial: unknown }>('src/components/Tutorial.tsx', { hooks: true });
  const exits: boolean[] = [];
  const screen = loaded.__mount(loaded.Tutorial as never, { catalog, askToHide, onExit: (markSeen: boolean) => void exits.push(markSeen) } as never) as unknown as Mounted<Node>;
  const props = (): ScreenProps => screen.result.props as unknown as ScreenProps;
  const guide = (): GuideProps => props().notices.props as unknown as GuideProps;
  const press = (action: (guide: GuideProps) => void): void => screen.act(() => action(guide()));
  return { exits, props, guide, press, act: (action: () => void) => screen.act(action), unmount: () => screen.unmount() };
}

test('TUTORIAL (salir): saltarlo sin marcar la casilla no lo da por visto: volverá a salir la próxima vez', async () => {
  const tutorialScreen = await openTutorialScreen(true);
  try {
    assert.equal(tutorialScreen.guide().hide, false);
    tutorialScreen.press((guide) => guide.onSkip());
    assert.deepEqual(tutorialScreen.exits, [false]);
  } finally {
    tutorialScreen.unmount();
  }
});

test('TUTORIAL (salir): saltarlo con «No volver a mostrar» marcada lo da por visto; desmarcarla lo deshace', async () => {
  const tutorialScreen = await openTutorialScreen(true);
  try {
    tutorialScreen.press((guide) => guide.onToggleHide());
    assert.equal(tutorialScreen.guide().hide, true, 'la casilla queda marcada');
    tutorialScreen.press((guide) => guide.onSkip());
    assert.deepEqual(tutorialScreen.exits, [true]);
    tutorialScreen.press((guide) => guide.onToggleHide());
    assert.equal(tutorialScreen.guide().hide, false, 'se desmarca');
    tutorialScreen.press((guide) => guide.onSkip());
    assert.deepEqual(tutorialScreen.exits, [true, false]);
  } finally {
    tutorialScreen.unmount();
  }
});

test('TUTORIAL (salir): sin la casilla ofrecida (repetido desde Ajustes) saltarlo nunca marca nada', async () => {
  const tutorialScreen = await openTutorialScreen(false);
  try {
    tutorialScreen.press((guide) => guide.onToggleHide());
    tutorialScreen.press((guide) => guide.onSkip());
    assert.deepEqual(tutorialScreen.exits, [false]);
  } finally {
    tutorialScreen.unmount();
  }
});

test('TUTORIAL (salir): salir por la cabecera a medias lo da por visto solo con la casilla marcada', async () => {
  const tutorialScreen = await openTutorialScreen(true);
  try {
    tutorialScreen.act(() => tutorialScreen.props().onExit());
    assert.deepEqual(tutorialScreen.exits, [false], 'salir a medias sin marcar: volverá a salir');
    tutorialScreen.press((guide) => guide.onToggleHide());
    tutorialScreen.act(() => tutorialScreen.props().onExit());
    assert.deepEqual(tutorialScreen.exits, [false, true], 'marcada: no vuelve a salir');
  } finally {
    tutorialScreen.unmount();
  }
});

test('TUTORIAL (salir): terminar la práctica lo da por visto aunque no se marque nada, por «¡A jugar!» o por el resumen', async () => {
  const tutorialScreen = await openTutorialScreen(true);
  try {
    const tap = (cardId: string, row: number, col: number): void => {
      tutorialScreen.act(() => tutorialScreen.props().duel.selectCard(cardId));
      tutorialScreen.act(() => tutorialScreen.props().duel.playAt(row, col));
    };
    for (let index = 0; index < 5; index++) tutorialScreen.press((guide) => guide.onAdvance());
    tap('1', 1, 0);
    tutorialScreen.act(() => mock.timers.tick(AI_DELAY));
    tutorialScreen.press((guide) => guide.onAdvance());
    tutorialScreen.press((guide) => guide.onAdvance());
    tap('26', 0, 0);
    tutorialScreen.act(() => mock.timers.tick(AI_DELAY));
    tutorialScreen.press((guide) => guide.onAdvance());
    tap('7', 2, 0);
    tutorialScreen.act(() => mock.timers.tick(AI_DELAY));
    tutorialScreen.press((guide) => guide.onAdvance());
    tutorialScreen.act(() => tutorialScreen.props().duel.passTurn());
    assert.equal(tutorialScreen.props().duel.game.status, 'finished');
    assert.equal(tutorialScreen.guide().isEnd, true);
    assert.equal(byData(tutorialScreen.props().notices, 'data-tutorial-skip').length, 0, 'en el último paso ya no hay nada que saltar');
    tutorialScreen.act(() => tutorialScreen.props().onExit());
    tutorialScreen.press((guide) => guide.onFinish());
    tutorialScreen.act(() => tutorialScreen.props().onRestart());
    assert.deepEqual(tutorialScreen.exits, [true, true, true]);
  } finally {
    tutorialScreen.unmount();
  }
});

// ---------------------------------------------------------------------------------------------------------------- Ajustes

test('AJUSTES: ofrecen repetir el tutorial y el botón lo abre; sin tutorial en esta versión no hay botón', async () => {
  const loaded = await loadModule<{ Settings: unknown }>('src/components/Settings.tsx', { hooks: true });
  let opened = 0;
  const withTutorial = loaded.__mount(loaded.Settings as never, { onClose: () => undefined, onOpenTutorial: () => void opened++ } as never) as unknown as Mounted<Node>;
  try {
    const buttons = byData(withTutorial.result, 'data-settings-tutorial');
    assert.equal(buttons.length, 1);
    assert.ok(findAll(buttons[0], () => true).length >= 1);
    click(buttons[0], 'botón de repetir el tutorial');
    assert.equal(opened, 1);
  } finally {
    withTutorial.unmount();
  }
  const without = loaded.__mount(loaded.Settings as never, { onClose: () => undefined } as never) as unknown as Mounted<Node>;
  try {
    assert.equal(byData(without.result, 'data-settings-tutorial').length, 0);
  } finally {
    without.unmount();
  }
});

test('AJUSTES (texto): el botón y su explicación salen en español y en inglés', async () => {
  const render = async (language: string): Promise<string> => {
    const handle = installBrowser({ touch: false, width: 1280, height: 800, language });
    try {
      const loaded = await loadModule<Record<string, unknown>>('src/components/Settings.tsx');
      return renderToStaticMarkup(createElement(loaded.Settings as never, { onClose: () => undefined, onOpenTutorial: () => undefined } as never));
    } finally {
      handle.uninstall();
    }
  };
  const spanish = await render('es-ES');
  assert.ok(spanish.includes('data-settings-tutorial') && spanish.includes('Repetir el tutorial'));
  assert.ok(spanish.includes('Aprende a jugar en dos minutos con el Profesor Oak.'));
  const english = await render('en-GB');
  assert.ok(english.includes('Replay the tutorial'), 'botón en inglés');
  assert.ok(english.includes('Learn to play in two minutes with Professor Oak.'), 'explicación en inglés');
  assert.ok(!english.includes('Repetir el tutorial'));
});
