import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { typeBreakdown } from '../src/game/elements.ts';
import { allowedEvolutions, setEvolutionCatalog } from '../src/game/evolution.ts';
import { getPlacementError, playCard, scoreBoard } from '../src/game/gameEngine.ts';
import { LESSON_ORDER, LESSON_STEPS, TUTORIAL_MODAL_DELAY_MS, TUTORIAL_RIVAL_DELAY_MS, buildLessonGame, canBuildTutorial, stepNeedsPause, tutorialAllowed } from '../src/game/tutorial.ts';
import type { LessonId, TutorialStep } from '../src/game/tutorial.ts';
import type { Card, GameState } from '../src/game/types.ts';
import { resetLanguage, setLanguage } from '../src/i18n/index.ts';
import { byData, click, installBrowser, loadModule, treeText } from './_ui.ts';
import type { BrowserHandle, Mounted, Node } from './_ui.ts';
import { catalog } from './_util.ts';

setEvolutionCatalog(catalog);
const game = (lesson: LessonId): GameState => buildLessonGame(lesson, catalog) as GameState;
const play = (lesson: LessonId): Extract<TutorialStep, { kind: 'play' }> => LESSON_STEPS[lesson].find((step) => step.kind === 'play') as Extract<TutorialStep, { kind: 'play' }>;

// ---------------------------------------------------------------------------------------------------------------- guion de las lecciones

test('LECCIONES: hay cinco, en orden, y el catálogo del juego las puede montar todas', () => {
  assert.deepEqual(LESSON_ORDER, ['basics', 'types', 'evolution', 'eevee', 'ditto']);
  assert.equal(canBuildTutorial(catalog), true);
  assert.equal(canBuildTutorial(catalog.filter((card) => card.id !== '132')), false, 'sin Ditto no hay tutorial completo');
  assert.equal(canBuildTutorial(catalog.filter((card) => card.id !== '133')), false, 'sin Eevee tampoco');
  assert.equal(canBuildTutorial([]), false);
  for (const lesson of LESSON_ORDER) {
    const steps = LESSON_STEPS[lesson];
    assert.equal(steps[steps.length - 1].kind, 'end', `${lesson}: acaba con el Profesor despidiéndose`);
    assert.ok(steps.some((step) => step.kind === 'say'), `${lesson}: el Profesor explica antes de pedir nada`);
  }
});

test('LECCIÓN TIPOS: agua contra fuego da +1 y −1, y dos aliadas de agua se dan afinidad (los números que cuenta el Profesor)', () => {
  const start = game('types');
  const step = play('types');
  assert.equal(start.board[1][0].card?.name, 'Squirtle');
  assert.equal(start.board[1][4].card?.name, 'Charmander');
  assert.deepEqual(typeBreakdown(start.board, 1, 0).advantage.length, 1, 'el agua gana al fuego');
  assert.equal(typeBreakdown(start.board, 1, 4).delta, -1, 'el fuego pierde 1');
  const before = scoreBoard(start.board).rows[1];
  assert.deepEqual([before.P1, before.AI], [4, 2], 'Squirtle 3+1 contra Charmander 3−1');
  assert.equal(getPlacementError(start, step.cardId, step.row, step.col), null);
  const result = playCard(start, step.cardId, step.row, step.col);
  assert.ok(result.ok);
  assert.equal(result.state.board[1][1].card?.name, 'Poliwag');
  assert.equal(typeBreakdown(result.state.board, 1, 1).allies.length, 1, 'Poliwag tiene a Squirtle de aliada');
  const after = scoreBoard(result.state.board).rows[1];
  assert.deepEqual([after.P1, after.AI], [10, 1], 'cada agua: 3 +1 (ventaja) +1 (afinidad); Charmander: 3−2');
});

test('LECCIÓN EVOLUCIÓN: la jugada pedida es legal y Charmander evoluciona a Charmeleon sin gastar Pokéballs', () => {
  const start = game('evolution');
  const step = play('evolution');
  assert.equal(start.board[1][0].card?.name, 'Charmander');
  assert.deepEqual(start.hands.P1.map((card) => card.id), ['4#2']);
  assert.equal(getPlacementError(start, step.cardId, step.row, step.col), null);
  const result = playCard(start, step.cardId, step.row, step.col);
  assert.ok(result.ok);
  assert.equal(result.evolution?.from.name, 'Charmander');
  assert.equal(result.evolution?.to.name, 'Charmeleon');
  assert.equal(result.state.board[1][0].card?.name, 'Charmeleon');
  assert.ok((result.state.board[1][0].card?.power ?? 0) > (start.board[1][0].card?.power ?? 0), 'gana poder');
  assert.equal(result.state.board[0][0].pawns, start.board[0][0].pawns, 'las casillas de alrededor conservan sus Pokéballs: no se cobra nada');
});

test('LECCIÓN EEVEE: con agua y fuego en la fila solo salen Vaporeon y Flareon, y el paso pide la de agua', () => {
  const start = game('eevee');
  const step = play('eevee');
  const forms = allowedEvolutions(start.hands.P1[0], start.board, 1, 0).map((form) => form.name);
  assert.deepEqual(forms, ['Vaporeon', 'Flareon']);
  assert.equal(step.into, '134', 'el Profesor pide Vaporeon');
  assert.ok(forms.includes('Vaporeon'));
  const result = playCard(start, step.cardId, step.row, step.col, undefined, step.into);
  assert.ok(result.ok);
  assert.equal(result.state.board[1][0].card?.name, 'Vaporeon');
  assert.equal(result.evolution?.to.type ?? result.evolution?.to.primaryType, 'water');
  const wrong = playCard(start, step.cardId, step.row, step.col, undefined, '135');
  assert.equal(wrong.ok, false, 'Jolteon (eléctrico) no es posible en esta fila');
});

test('LECCIÓN EEVEE: sin ningún tipo en la fila Eevee no podría evolucionar (por eso la fila del ejemplo lleva agua y fuego)', () => {
  const start = game('eevee');
  const empty = { ...start, board: start.board.map((row, r) => row.map((cell, c) => (r === 1 && c > 0 ? { owner: null, pawns: 0, card: null } : cell))) } as GameState;
  assert.deepEqual(allowedEvolutions(empty.hands.P1[0], empty.board, 1, 0), []);
  assert.equal(getPlacementError(empty, '133#2', 1, 0), 'EVOLUTION_BLOCKED');
});

test('LECCIÓN DITTO: se copia a Raichu (poder 4: uno menos que el original) y Ditto sin copiar valdría menos', () => {
  const start = game('ditto');
  const step = play('ditto');
  assert.deepEqual(step.copy, { row: 1, col: 4 });
  assert.equal(start.board[1][4].card?.name, 'Raichu');
  assert.equal(getPlacementError(start, step.cardId, step.row, step.col, step.copy), null);
  const copied = playCard(start, step.cardId, step.row, step.col, step.copy);
  const plain = playCard(start, step.cardId, step.row, step.col);
  assert.ok(copied.ok && plain.ok);
  assert.equal(copied.state.board[1][0].card?.name, 'Raichu (Ditto)');
  assert.equal(copied.state.board[1][0].card?.power, 4);
  assert.deepEqual(copied.state.board[1][0].card?.influencePattern, start.board[1][4].card?.influencePattern, 'copia el área de influencia');
  assert.ok(scoreBoard(copied.state.board).rows[1].P1 > scoreBoard(plain.state.board).rows[1].P1, 'copiar a Raichu puntúa más que jugar Ditto sin más');
});

test('LECCIONES: tutorialAllowed deja pasar la forma y la copia que pide el paso', () => {
  assert.equal(tutorialAllowed(play('eevee'))?.constructor, Object);
  assert.deepEqual(tutorialAllowed(play('eevee')), { cardId: '133#2', row: 1, col: 0, into: '134' });
  assert.deepEqual(tutorialAllowed(play('ditto')), { cardId: '132', row: 1, col: 0, copy: { row: 1, col: 4 } });
  assert.deepEqual(tutorialAllowed(play('evolution')), { cardId: '4#2', row: 1, col: 0 });
});

// ---------------------------------------------------------------------------------------------------------------- tiempos

test('TIEMPOS: el rival tarda más de dos veces lo normal y hay una pausa antes de que el Profesor explique la jugada', () => {
  assert.ok(TUTORIAL_RIVAL_DELAY_MS >= 2000, 'el rival del tutorial juega despacio');
  assert.ok(TUTORIAL_MODAL_DELAY_MS >= 1000, 'se deja ver el tablero antes de que el cuadro lo tape');
});

test('TIEMPOS: solo se hace pausa cuando el paso habla justo después de una jugada, no entre explicaciones seguidas', () => {
  const steps = LESSON_STEPS.basics;
  const pauses = steps.map((_, index) => stepNeedsPause(steps, index));
  assert.equal(pauses[0], false, 'el primer paso no espera');
  steps.forEach((step, index) => {
    const before = steps[index - 1];
    if (before !== undefined && before.kind === 'say') assert.equal(pauses[index], false, `paso ${index}: viene de una explicación`);
    if (before !== undefined && before.kind !== 'say' && (step.kind === 'say' || step.kind === 'end')) assert.equal(pauses[index], true, `paso ${index}: habla justo después de una jugada`);
    if (step.kind === 'play' || step.kind === 'rival' || step.kind === 'pass') assert.equal(pauses[index], false, `paso ${index}: no habla, no se espera`);
  });
  assert.ok(pauses.some(Boolean), 'alguna pausa hay');
});

// ---------------------------------------------------------------------------------------------------------------- el hook

interface View {
  readonly duel: {
    readonly game: GameState;
    readonly hint: string | null;
    readonly selectedId: string | null;
    readonly validCells: ReadonlySet<string>;
    readonly evolutionPending: { readonly forms: readonly Card[] } | null;
    readonly copyPending: { readonly cardName: string } | null;
    selectCard(id: string): void;
    playAt(row: number, col: number): void;
    chooseEvolution(id: string): void;
    playPlain(): void;
    passTurn(): void;
  };
  readonly lesson: LessonId;
  readonly lessonNumber: number;
  readonly lessonCount: number;
  readonly hasNextLesson: boolean;
  readonly step: TutorialStep;
  readonly text: string;
  readonly ready: boolean;
  readonly basicsDone: boolean;
  advance(): void;
  nextLesson(): void;
}

interface Entry {
  useTutorial: (catalog: readonly Card[]) => View;
  setEvolutionCatalog: (cards: readonly Card[]) => void;
}

let browser: BrowserHandle;
let mounted: Mounted<View> | null = null;

beforeEach(async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  browser = installBrowser({ touch: true, width: 390 });
  const loaded = await loadModule<Entry>('tests/_entry-tutorial.ts', { hooks: true });
  loaded.setEvolutionCatalog(catalog);
  mounted = loaded.__mount(() => loaded.useTutorial(catalog), {}) as unknown as Mounted<View>;
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  browser.uninstall();
  mock.timers.reset();
});

const view = (): View => (mounted as Mounted<View>).result;
const act = (action: (current: View) => void): void => (mounted as Mounted<View>).act(() => action(view()));
const next = (times = 1): void => {
  for (let index = 0; index < times; index++) act((current) => current.advance());
};

/** Juega la lección básica entera y se queda en su último paso. */
function finishBasics(): void {
  const tap = (cardId: string, row: number, col: number): void => {
    act((current) => current.duel.selectCard(cardId));
    act((current) => current.duel.playAt(row, col));
  };
  next(5);
  tap('1', 1, 0);
  mock.timers.tick(TUTORIAL_RIVAL_DELAY_MS);
  next(2);
  tap('26', 0, 0);
  mock.timers.tick(TUTORIAL_RIVAL_DELAY_MS);
  next();
  tap('7', 2, 0);
  mock.timers.tick(TUTORIAL_RIVAL_DELAY_MS);
  next();
  act((current) => current.duel.passTurn());
}

test('HOOK: el rival no mueve hasta pasados los 2,2 s y el cuadro grande espera a que se vea su jugada', () => {
  next(5);
  act((current) => current.duel.selectCard('1'));
  act((current) => current.duel.playAt(1, 0));
  assert.equal(view().duel.game.current, 'AI');
  mock.timers.tick(TUTORIAL_RIVAL_DELAY_MS - 1);
  assert.equal(view().duel.game.board[1][4].card, null, 'a los 2,199 s el rival aún no ha movido');
  mock.timers.tick(1);
  assert.equal(view().duel.game.board[1][4].card?.name, 'Doduo', 'a los 2,2 s mueve');
  assert.equal(view().step.kind, 'say');
  assert.equal(view().ready, false, 'el Profesor todavía no abre el cuadro: primero se ve la jugada');
  mock.timers.tick(TUTORIAL_MODAL_DELAY_MS - 1);
  assert.equal(view().ready, false);
  mock.timers.tick(1);
  assert.equal(view().ready, true, 'pasada la pausa, el Profesor explica');
});

test('HOOK: al terminar la lección básica se da por hecha y se ofrece la siguiente', () => {
  assert.equal(view().basicsDone, false);
  assert.equal(view().lessonNumber, 1);
  assert.equal(view().lessonCount, 5);
  finishBasics();
  assert.equal(view().step.kind, 'end');
  assert.equal(view().basicsDone, true);
  assert.equal(view().hasNextLesson, true);
  assert.ok(view().text.includes('Tipos, evoluciones, Eevee y Ditto'));
});

test('HOOK: «siguiente lección» solo funciona al terminar la actual', () => {
  act((current) => current.nextLesson());
  assert.equal(view().lesson, 'basics', 'a medias no se puede saltar de lección');
  finishBasics();
  act((current) => current.nextLesson());
  assert.equal(view().lesson, 'types');
  assert.equal(view().lessonNumber, 2);
  assert.equal(view().duel.game.board[1][0].card?.name, 'Squirtle', 'cada lección parte de su propio tablero');
  assert.equal(view().duel.game.turn, 0);
});

test('HOOK: lección de tipos: solo vale Poliwag en la casilla marcada, y acaba con la afinidad a la vista', () => {
  finishBasics();
  act((current) => current.nextLesson());
  next(3);
  assert.equal(view().step.kind, 'play');
  act((current) => current.duel.selectCard('60'));
  act((current) => current.duel.playAt(1, 2));
  assert.equal(view().duel.game.board[1][2].card, null, 'otra casilla: no se juega');
  act((current) => current.duel.playAt(1, 1));
  assert.equal(view().duel.game.board[1][1].card?.name, 'Poliwag');
  assert.equal(view().step.kind, 'end');
  assert.equal(view().hasNextLesson, true);
});

test('HOOK: lección de evolución, de Eevee y de Ditto, una detrás de otra, con los gestos del jugador', () => {
  finishBasics();
  act((current) => current.nextLesson());
  next(3);
  act((current) => current.duel.selectCard('60'));
  act((current) => current.duel.playAt(1, 1));
  act((current) => current.nextLesson());
  assert.equal(view().lesson, 'evolution');
  next(2);
  assert.equal(view().step.kind, 'play');
  act((current) => current.duel.selectCard('4#2'));
  act((current) => current.duel.playAt(0, 0));
  assert.equal(view().duel.game.board[1][0].card?.name, 'Charmander', 'otra casilla: no se juega');
  act((current) => current.duel.playAt(1, 0));
  assert.equal(view().duel.game.board[1][0].card?.name, 'Charmeleon', 'evoluciona');
  assert.equal(view().step.kind, 'end');
  assert.equal(view().hasNextLesson, true);

  act((current) => current.nextLesson());
  assert.equal(view().lesson, 'eevee');
  next(2);
  act((current) => current.duel.selectCard('133#2'));
  act((current) => current.duel.playAt(1, 0));
  assert.deepEqual(view().duel.evolutionPending?.forms.map((form) => form.name), ['Vaporeon', 'Flareon'], 'el juego ofrece solo las formas de la fila');
  act((current) => current.duel.chooseEvolution('136'));
  assert.equal(view().duel.game.board[1][0].card?.name, 'Eevee', 'Flareon no es la que pide el Profesor: no se evoluciona');
  assert.ok(view().duel.hint?.includes('Esa no es la forma'));
  act((current) => current.duel.chooseEvolution('134'));
  assert.equal(view().duel.game.board[1][0].card?.name, 'Vaporeon');
  assert.equal(view().step.kind, 'end');

  act((current) => current.nextLesson());
  assert.equal(view().lesson, 'ditto');
  assert.equal(view().hasNextLesson, false, 'es la última');
  next(2);
  act((current) => current.duel.selectCard('132'));
  act((current) => current.duel.playAt(1, 0));
  assert.equal(view().duel.copyPending?.cardName, 'Ditto', 'el juego pregunta en qué carta se transforma');
  act((current) => current.duel.playPlain());
  assert.equal(view().duel.game.board[1][0].card, null, 'jugarlo sin copiar no está permitido en la lección');
  assert.ok(view().duel.hint?.includes('transformar a Ditto'));
  act((current) => current.duel.playAt(1, 1));
  assert.equal(view().duel.game.board[1][0].card, null, 'otra carta que no es Raichu no vale');
  act((current) => current.duel.playAt(1, 4));
  assert.equal(view().duel.game.board[1][0].card?.name, 'Raichu (Ditto)');
  assert.equal(view().step.kind, 'end');
});

// ---------------------------------------------------------------------------------------------------------------- inglés

test('LECCIONES (inglés): todos los textos de las lecciones nuevas están traducidos', () => {
  const texts = (): string[] => LESSON_ORDER.flatMap((lesson) => LESSON_STEPS[lesson].map((step) => step.text({ rows: [], totals: { P1: 8, AI: 4 } })));
  const spanish = texts();
  setLanguage('en');
  try {
    const english = texts();
    english.forEach((text, index) => {
      assert.notEqual(text, spanish[index], `sin traducir: ${spanish[index]}`);
      assert.ok(!/[{}]/.test(text), `hueco sin rellenar: ${text}`);
      assert.ok(!/[áéíóúñ¡¿]/.test(text.replace(/Pokéball|Pokémon/g, '')), `restos en español: ${text}`);
    });
  } finally {
    resetLanguage();
  }
});

// ---------------------------------------------------------------------------------------------------------------- Ajustes: música

test('AJUSTES (música): el interruptor de música enciende y apaga solo la música, sin tocar el silencio general ni el volumen', async () => {
  const handle = installBrowser({ touch: false, width: 1280, height: 800 });
  try {
    const loaded = await loadModule<{ Settings: unknown }>('src/components/Settings.tsx', { hooks: true });
    const screen = loaded.__mount(loaded.Settings as never, { onClose: () => undefined } as never) as unknown as Mounted<Node>;
    const toggle = (): Node => byData(screen.result, 'data-settings-music')[0];
    assert.equal(byData(screen.result, 'data-settings-music').length, 1, 'el interruptor está');
    assert.equal(toggle().props.role, 'switch');
    assert.equal(toggle().props['aria-checked'], true, 'con la música encendida');
    assert.equal(treeText(byData(screen.result, 'data-settings-music-state')[0]), 'Sí');
    screen.act(() => click(toggle(), 'interruptor de música'));
    screen.rerender();
    assert.equal(handle.storage.get('sangre_de_kanto_musica'), 'off', 'pulsar la apaga y lo recuerda');
    assert.equal(toggle().props['aria-checked'], false, 'el interruptor lo refleja');
    assert.equal(treeText(byData(screen.result, 'data-settings-music-state')[0]), 'No');
    assert.equal(handle.storage.get('sangre_de_kanto_sonido') ?? null, null, 'el silencio general no cambia');
    assert.equal(handle.storage.get('sangre_de_kanto_volumen') ?? null, null, 'el volumen tampoco');
    assert.equal(byData(screen.result, 'data-settings-mute').length, 1, 'el botón de silenciar sigue');
    assert.equal(byData(screen.result, 'data-settings-volume').length, 1, 'y el volumen');
    screen.act(() => click(toggle(), 'interruptor de música'));
    screen.rerender();
    assert.equal(handle.storage.get('sangre_de_kanto_musica'), 'on', 'pulsar otra vez la enciende');
    assert.equal(toggle().props['aria-checked'], true);
    screen.unmount();
  } finally {
    handle.uninstall();
  }
});

test('AJUSTES (música): el texto está traducido al inglés', async () => {
  const render = async (language: string): Promise<string> => {
    const handle = installBrowser({ touch: false, width: 1280, height: 800, language });
    try {
      const loaded = await loadModule<Record<string, unknown>>('src/components/Settings.tsx');
      return renderToStaticMarkup(createElement(loaded.Settings as never, { onClose: () => undefined } as never));
    } finally {
      handle.uninstall();
    }
  };
  const spanish = await render('es-ES');
  assert.ok(spanish.includes('Música de fondo') && spanish.includes('los efectos y los gritos de los Pokémon siguen sonando'));
  const english = await render('en-GB');
  assert.ok(english.includes('Background music') && english.includes('keep playing'), 'en inglés');
  assert.ok(!english.includes('Música de fondo'));
});
