import { createGame, scoreBoard } from './gameEngine.ts';
import type { Card, Cell, GameState, Move, PlayerId, RowScore } from './types.ts';
import { t } from '../i18n/index.ts';

/** Dónde se recuerda que el jugador ya vio el tutorial (solo en este navegador). */
export const TUTORIAL_STORAGE_KEY = 'sangre_de_kanto_tutorial_v1';

export interface TutorialStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** `localStorage` si existe; null si no (pruebas, navegación privada que lo bloquea...). */
export function browserTutorialStorage(): TutorialStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Si el jugador ya vio el tutorial. Sin almacenamiento (o si falla) se da por visto: así no se le vuelve a abrir en cada arranque sin poder recordarlo.
 * El tutorial sigue disponible desde Ajustes.
 */
export function hasSeenTutorial(storage: TutorialStorage | null = browserTutorialStorage()): boolean {
  if (storage === null) return true;
  try {
    return storage.getItem(TUTORIAL_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markTutorialSeen(storage: TutorialStorage | null = browserTutorialStorage()): void {
  try {
    storage?.setItem(TUTORIAL_STORAGE_KEY, '1');
  } catch {
    return;
  }
}

let offeredThisSession = false;

/**
 * El tutorial ya se ofreció solo en esta sesión. Sirve para que, si el jugador lo salta sin marcar «No volver a mostrar» y después inicia sesión (la pantalla se
 * vuelve a montar), no reaparezca de inmediato: volverá a salir la próxima vez que abra el juego.
 */
export const wasTutorialOffered = (): boolean => offeredThisSession;
export function markTutorialOffered(): void {
  offeredThisSession = true;
}
/** Para las pruebas: vuelve a empezar la sesión. */
export function resetTutorialOffered(): void {
  offeredThisSession = false;
}

/*
 * El tutorial se divide en lecciones, cada una con su propio tablero preparado (así una no depende de cómo acabó la anterior):
 *  1. «basics»: la partida de práctica (colocar cartas, puntuar por filas y pasar).
 *  2. «types»: los tipos de una fila: afinidad entre cartas del mismo tipo y ventaja/desventaja entre tipos contrarios (Squirtle y Poliwag contra Charmander).
 *  3. «evolution»: jugar una segunda copia encima de la primera la evoluciona (Charmander -> Charmeleon).
 *  4. «eevee»: Eevee evoluciona en una forma que depende de los tipos de su fila (Vaporeon o Flareon).
 *  5. «ditto»: Ditto se transforma en una carta de su fila (Raichu).
 * Las lecciones 2 a 5 se ofrecen al terminar la primera; se puede salir en cualquier momento.
 */
export type LessonId = 'basics' | 'types' | 'evolution' | 'eevee' | 'ditto';
export const LESSON_ORDER: readonly LessonId[] = ['basics', 'types', 'evolution', 'eevee', 'ditto'];

const CARD_BULBASAUR = '1';
const CARD_CHARMANDER = '4';
const CARD_SQUIRTLE = '7';
const CARD_PIDGEY = '16';
const CARD_PIKACHU = '25';
const CARD_RAICHU = '26';
const CARD_POLIWAG = '60';
const CARD_DODUO = '84';
const CARD_DITTO = '132';
const CARD_EEVEE = '133';
/** Las copias que se juegan «encima» llevan este sufijo: es lo que hace el juego al repetir una carta en un mazo (`#2`). */
const SECOND = '#2';

/** Las cartas son las de la Pokédex del juego (con sus estadísticas reales): si falta alguna no se puede montar el tutorial. */
function pick(catalog: readonly Card[], ids: readonly string[]): Card[] | null {
  const cards = ids.map((wanted) => {
    const [id, tag] = wanted.split('#');
    const found = catalog.find((card) => card.id === id);
    return found === undefined || tag === undefined ? found : { ...found, id: `${id}#${tag}` };
  });
  return cards.every((card) => card !== undefined) ? (cards as Card[]) : null;
}

const held = (owner: PlayerId, card: Card): Cell => ({ owner, pawns: 0, card });

/** Una partida con la mano del jugador y, encima del tablero vacío, las casillas que pide la lección. */
function scene(hand: Card[], place: (find: (id: string) => Card) => readonly (readonly [number, number, Cell])[], pawns: readonly (readonly [number, number, number])[], catalog: readonly Card[]): GameState {
  const base = createGame({ hands: { P1: hand, AI: [] }, firstPlayer: 'P1' });
  const board = base.board.map((row) => row.slice());
  for (const [row, col, count] of pawns) board[row][col] = { owner: 'P1', pawns: count, card: null };
  const find = (id: string): Card => catalog.find((card) => card.id === id) as Card;
  for (const [row, col, cell] of place(find)) board[row][col] = cell;
  return { ...base, board };
}

/** La partida de partida de cada lección, o null si el catálogo no tiene las cartas. */
export function buildLessonGame(lesson: LessonId, catalog: readonly Card[]): GameState | null {
  if (lesson === 'basics') {
    const mine = pick(catalog, [CARD_BULBASAUR, CARD_RAICHU, CARD_SQUIRTLE, CARD_PIKACHU]);
    const rival = pick(catalog, [CARD_DODUO, CARD_PIDGEY]);
    return mine === null || rival === null ? null : createGame({ hands: { P1: mine, AI: rival }, firstPlayer: 'P1' });
  }
  if (lesson === 'types') {
    const mine = pick(catalog, [CARD_POLIWAG]);
    return mine === null ? null : scene(mine, (find) => [[1, 0, held('P1', find(CARD_SQUIRTLE))], [1, 4, held('AI', find(CARD_CHARMANDER))]], [[1, 1, 1]], catalog);
  }
  if (lesson === 'evolution') {
    const mine = pick(catalog, [CARD_CHARMANDER + SECOND]);
    return mine === null ? null : scene(mine, (find) => [[1, 0, held('P1', find(CARD_CHARMANDER))]], [[0, 0, 2]], catalog);
  }
  if (lesson === 'eevee') {
    const mine = pick(catalog, [CARD_EEVEE + SECOND]);
    return mine === null ? null : scene(mine, (find) => [[1, 0, held('P1', find(CARD_EEVEE))], [1, 3, held('AI', find(CARD_SQUIRTLE))], [1, 4, held('AI', find(CARD_CHARMANDER))]], [], catalog);
  }
  const mine = pick(catalog, [CARD_DITTO]);
  return mine === null ? null : scene(mine, (find) => [[1, 4, held('AI', find(CARD_RAICHU))]], [[1, 0, 2]], catalog);
}

/** Compatibilidad: la partida de la primera lección. */
export const buildTutorialGame = (catalog: readonly Card[]): GameState | null => buildLessonGame('basics', catalog);

/** El tutorial se puede montar con este catálogo: están las cartas de todas las lecciones. */
export const canBuildTutorial = (catalog: readonly Card[]): boolean => LESSON_ORDER.every((lesson) => buildLessonGame(lesson, catalog) !== null);

/** Lo que juega el rival, en orden: el tutorial es siempre igual. Después pasa. */
const RIVAL_MOVES: readonly Move[] = [
  { cardId: CARD_DODUO, row: 1, col: 4 },
  { cardId: CARD_PIDGEY, row: 2, col: 4 },
];

/** Jugada del rival en su turno `game.turn` (impar: el jugador mueve en los pares); null = pasa. Solo la lección básica tiene rival que juega. */
export function tutorialRivalMove(game: GameState): Move | null {
  const index = (game.turn - 1) / 2;
  return Number.isInteger(index) ? (RIVAL_MOVES[index] ?? null) : null;
}

/** Marcadores de la partida en este momento, para que los textos del Profesor cuenten lo que se ve y no números fijos. */
export interface TutorialContext {
  readonly rows: readonly RowScore[];
  readonly totals: Readonly<Record<PlayerId, number>>;
}

export function tutorialContext(game: GameState): TutorialContext {
  const score = scoreBoard(game.board);
  return { rows: score.rows, totals: score.totals };
}

interface StepBase {
  readonly text: (context: TutorialContext) => string;
}

/**
 * Un paso del tutorial.
 *  - say: el Profesor habla y el jugador pulsa «Siguiente». El tablero no se toca.
 *  - play: el jugador tiene que jugar esa carta en esa casilla (en el turno `turn`). Nada más está permitido. `into` / `copy` fijan la forma de una evolución con ramas
 *    o la carta en la que se transforma Ditto.
 *  - rival: juega el rival (en el turno `turn`) y el tutorial sigue solo.
 *  - pass: el jugador tiene que pasar el turno (en el turno `turn`).
 *  - end: la lección ha terminado y el Profesor se despide (o da paso a la siguiente).
 * Los pasos que hablan siempre caen en el turno del jugador, nunca mientras el rival está pensando: así el rival no mueve mientras se explica algo.
 */
export type TutorialStep =
  | (StepBase & { readonly kind: 'say' })
  | (StepBase & { readonly kind: 'play'; readonly turn: number; readonly cardId: string; readonly row: number; readonly col: number; readonly into?: string; readonly copy?: { readonly row: number; readonly col: number } })
  | (StepBase & { readonly kind: 'rival'; readonly turn: number })
  | (StepBase & { readonly kind: 'pass'; readonly turn: number })
  | (StepBase & { readonly kind: 'end' });

const BASICS: readonly TutorialStep[] = [
  { kind: 'say', text: () => t('¡Hola, entrenador! Soy el Profesor Oak. Voy a enseñarte a jugar con una partida de práctica. ¡Será muy rápido!') },
  { kind: 'say', text: () => t('Este es el tablero: 3 filas y 5 columnas. Tú juegas desde la izquierda (azul) y tu rival desde la derecha (rojo). Cada fila es un duelo aparte.') },
  { kind: 'say', text: () => t('Cada casilla tuya empieza con 1 Pokéball. Las Pokéballs son tu moneda: con ellas pagas las cartas que colocas en el tablero.') },
  { kind: 'say', text: () => t('Abajo tienes tu mano. En cada carta, las bolitas doradas son su coste en Pokéballs y el número grande es su poder. La cuadrícula verde marca dónde reparte Pokéballs al jugarla.') },
  { kind: 'say', text: () => t('El objetivo es sencillo: en cada fila gana quien sume más poder y se lleva esos puntos. Al final, gana quien más puntos tenga. ¡Vamos a probarlo!') },
  { kind: 'play', turn: 0, cardId: CARD_BULBASAUR, row: 1, col: 0, text: () => t('Empieza con Bulbasaur: cuesta 1 Pokéball. Arrástrala a la casilla central de tu columna (o tócala y luego toca esa casilla).') },
  { kind: 'rival', turn: 1, text: () => t('¡Muy bien! Ahora le toca a tu rival. Juega con las mismas reglas que tú, pero desde la derecha…') },
  { kind: 'say', text: () => t('Mira el tablero: Bulbasaur ocupa su casilla y su influencia ha añadido 1 Pokéball a la casilla de arriba y a la de abajo. Ahora tienen 2 Pokéballs cada una: cuantas más Pokéballs, más cara es la carta que puedes jugar ahí.') },
  { kind: 'say', text: (context) => t('Tu rival ha respondido con Doduo en la misma fila. Fila central: tú {mine} contra {rival}. ¡Por ahora esa fila es suya!', { mine: context.rows[1]?.P1 ?? 0, rival: context.rows[1]?.AI ?? 0 }) },
  { kind: 'play', turn: 2, cardId: CARD_RAICHU, row: 0, col: 0, text: () => t('Hay que reaccionar. Raichu cuesta 2 Pokéballs, así que necesita una casilla con 2 Pokéballs: la de arriba, la que reforzó Bulbasaur. ¡Juégala ahí!') },
  { kind: 'rival', turn: 3, text: () => t('¡Buena jugada! Las cartas más caras suelen tener más poder. Ahora responde tu rival…') },
  { kind: 'say', text: (context) => t('En la fila de arriba tu rival no tiene nada, así que esos {top} puntos ya son tuyos. Pero él ha jugado a Pidgey en la fila de abajo, donde tú no tenías nada: ahí gana él por {rival} a {mine}. ¡Hay que defender esa fila!', { top: context.rows[0]?.P1 ?? 0, rival: context.rows[2]?.AI ?? 0, mine: context.rows[2]?.P1 ?? 0 }) },
  { kind: 'play', turn: 4, cardId: CARD_SQUIRTLE, row: 2, col: 0, text: () => t('Squirtle cuesta 1 Pokéball y tiene más poder que Pidgey. Juégala en la casilla de abajo de tu columna.') },
  { kind: 'rival', turn: 5, text: () => t('¡Fila de abajo defendida! Turno del rival…') },
  { kind: 'say', text: (context) => t('Tu rival ha decidido pasar. Se pasa cuando no quieres o no puedes jugar más. Si los dos pasáis seguidos, la partida termina y se cuentan los puntos. Ahora vas ganando {mine} a {rival}: ¡pasa tú también!', { mine: context.totals.P1, rival: context.totals.AI }) },
  { kind: 'pass', turn: 6, text: () => t('Pulsa «Pasar turno» para terminar la partida.') },
  { kind: 'end', text: (context) => t('¡Enhorabuena, entrenador! Has ganado tu primera partida por {mine} a {rival}. Ya sabes lo esencial. ¿Quieres aprender cuatro trucos más? Tipos, evoluciones, Eevee y Ditto.', { mine: context.totals.P1, rival: context.totals.AI }) },
];

const TYPES: readonly TutorialStep[] = [
  { kind: 'say', text: () => t('Primer truco: los tipos. Cada Pokémon tiene un tipo (agua, fuego, planta...) y, dentro de su fila, los tipos de las demás cartas le suben o le bajan el poder.') },
  { kind: 'say', text: (context) => t('Aquí tienes a Squirtle (agua) frente al Charmander rival (fuego). Tipos contrarios: el agua gana al fuego, así que Squirtle gana 1 de poder y Charmander pierde 1. Fila central: tú {mine} contra {rival}.', { mine: context.rows[1]?.P1 ?? 0, rival: context.rows[1]?.AI ?? 0 }) },
  { kind: 'say', text: () => t('Y hay más: las cartas del mismo tipo en la misma fila se dan afinidad y cada una gana 1 de poder por cada aliada de su tipo (máximo 2). Pruébalo con Poliwag, que también es de agua.') },
  { kind: 'play', turn: 0, cardId: CARD_POLIWAG, row: 1, col: 1, text: () => t('Juega a Poliwag en la casilla marcada, justo al lado de Squirtle.') },
  { kind: 'end', text: (context) => t('¡Mira! Squirtle y Poliwag, las dos de agua, ganan 1 de poder cada una por afinidad, y además las dos ganan al fuego de Charmander, que pierde 1 por cada una. Fila central: tú {mine} contra {rival}. Combinar tipos puede decidir una fila.', { mine: context.rows[1]?.P1 ?? 0, rival: context.rows[1]?.AI ?? 0 }) },
];

const EVOLUTION: readonly TutorialStep[] = [
  { kind: 'say', text: () => t('Segundo truco: las evoluciones. Si ya tienes un Pokémon en el tablero y juegas otra copia suya encima, ¡evoluciona! No pagas Pokéballs.') },
  { kind: 'say', text: () => t('Aquí tienes a Charmander en el tablero y otro Charmander en tu mano. Al evolucionar gana poder y un área de influencia mayor.') },
  { kind: 'play', turn: 0, cardId: CARD_CHARMANDER + SECOND, row: 1, col: 0, text: () => t('Juega el Charmander de tu mano sobre el que ya está en el tablero (la casilla marcada).') },
  { kind: 'end', text: () => t('¡Mira! Charmander se ha convertido en Charmeleon: más poder y más casillas de influencia, sin gastar ni una Pokéball. Cada Pokémon con evolución se puede mejorar así.') },
];

const EEVEE: readonly TutorialStep[] = [
  { kind: 'say', text: () => t('Tercer truco: Eevee. Es especial: puede evolucionar en muchas formas, pero solo en las que coincidan con los tipos de las cartas de su fila.') },
  { kind: 'say', text: () => t('En esta fila tu rival tiene a Squirtle (agua) y a Charmander (fuego). Por eso Eevee solo podrá evolucionar en Vaporeon (agua) o en Flareon (fuego).') },
  { kind: 'play', turn: 0, cardId: CARD_EEVEE + SECOND, row: 1, col: 0, into: '134', text: () => t('Juega tu segundo Eevee sobre el que ya está y elige a Vaporeon, la forma de agua.') },
  { kind: 'end', text: () => t('¡Vaporeon! Elegir la forma adecuada decide la fila: fíjate en los tipos de la fila antes de evolucionar a Eevee. Con una fila sin tipos, Eevee no puede evolucionar.') },
];

const DITTO: readonly TutorialStep[] = [
  { kind: 'say', text: () => t('Último truco: Ditto. Cuando lo juegas, puede transformarse en cualquier carta de su fila, tuya o de tu rival, y copiar su área de influencia y su habilidad.') },
  { kind: 'say', text: () => t('A cambio, la copia pierde 1 de poder. Aquí tu rival tiene a Raichu en tu fila central. ¡Vamos a copiarlo!') },
  { kind: 'play', turn: 0, cardId: CARD_DITTO, row: 1, col: 0, copy: { row: 1, col: 4 }, text: () => t('Juega a Ditto en la casilla marcada y elige a Raichu como carta a copiar.') },
  { kind: 'end', text: () => t('¡Ditto se ha transformado en Raichu! Ahora tiene su misma área de influencia y su tipo. Es perfecto para copiar la mejor carta de la fila. ¡Ya lo sabes todo, entrenador!') },
];

export const LESSON_STEPS: Readonly<Record<LessonId, readonly TutorialStep[]>> = { basics: BASICS, types: TYPES, evolution: EVOLUTION, eevee: EEVEE, ditto: DITTO };

/** Compatibilidad: los pasos de la lección básica. */
export const TUTORIAL_STEPS: readonly TutorialStep[] = BASICS;

/** Lo que tarda el rival del tutorial en mover: bastante más que en una partida normal, para que el jugador pueda seguir lo que pasa. */
export const TUTORIAL_RIVAL_DELAY_MS = 2200;
/** Pausa entre una jugada (la tuya o la del rival) y la explicación del Profesor, para que se vea qué ha cambiado en el tablero antes de que el cuadro lo tape. */
export const TUTORIAL_MODAL_DELAY_MS = 1500;

/** El paso habla (cuadro grande del Profesor) justo después de una jugada o un pase: conviene esperar un poco antes de abrirlo. */
export function stepNeedsPause(steps: readonly TutorialStep[], index: number): boolean {
  const step = steps[index];
  const before = steps[index - 1];
  return index > 0 && before !== undefined && before.kind !== 'say' && (step?.kind === 'say' || step?.kind === 'end');
}

/** Si el paso ya se ha cumplido en esta partida (los pasos «say» y «end» no avanzan solos: los cierra el jugador). */
export function isStepDone(step: TutorialStep, game: GameState): boolean {
  return (step.kind === 'play' || step.kind === 'rival' || step.kind === 'pass') && game.turn > step.turn;
}

/** Lo único que el jugador puede hacer en este paso: una jugada concreta, pasar, o nada. */
export type TutorialAllowed = { readonly cardId: string; readonly row: number; readonly col: number; readonly into?: string; readonly copy?: { readonly row: number; readonly col: number } } | 'pass' | null;

export function tutorialAllowed(step: TutorialStep | undefined): TutorialAllowed {
  if (step === undefined) return null;
  if (step.kind === 'play') return { cardId: step.cardId, row: step.row, col: step.col, ...(step.into === undefined ? {} : { into: step.into }), ...(step.copy === undefined ? {} : { copy: step.copy }) };
  return step.kind === 'pass' ? 'pass' : null;
}
