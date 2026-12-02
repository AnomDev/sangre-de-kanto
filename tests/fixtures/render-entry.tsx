import { renderToStaticMarkup } from 'react-dom/server';
import { StatsPanel, bestStreakHint, currentStreakHint } from '../../src/components/StatsPanel.tsx';
import { Splash, SPLASH_LEAVE_MS, SPLASH_SLOGAN } from '../../src/components/Splash.tsx';
import { Board } from '../../src/components/Board.tsx';
import { Hand } from '../../src/components/Hand.tsx';
import { CardImage } from '../../src/components/cardArt.tsx';
import { DuelScreen } from '../../src/components/DuelScreen.tsx';
import { LabelsContext, ONLINE_LABELS } from '../../src/components/labels.ts';
import { MainMenu } from '../../src/components/MainMenu.tsx';
import { EndSummary } from '../../src/components/EndSummary.tsx';
import { DeckBuilder } from '../../src/components/DeckBuilder.tsx';
import { Shop } from '../../src/components/Shop.tsx';
import { Lobby, OpenRooms } from '../../src/online/Lobby.tsx';
import { EmoteBar } from '../../src/online/EmoteBar.tsx';
import { EMOTES, emoteById } from '../../src/online/emotes.ts';
import { BetPanel } from '../../src/components/BetPanel.tsx';
import { Account } from '../../src/components/Account.tsx';
import { Settings } from '../../src/components/Settings.tsx';
import { AccountMenu } from '../../src/components/AccountMenu.tsx';
import { PlayerKpis } from '../../src/components/PlayerKpis.tsx';
import { NameDialog } from '../../src/components/NameDialog.tsx';
import { Ranking } from '../../src/components/Ranking.tsx';
import { ExitHint } from '../../src/components/ExitHint.tsx';
export { setLanguage, getLanguage } from '../../src/i18n/index.ts';
import { createGame, createMatch, getWinner, pass, playCard, scoreBoard } from '../../src/game/gameEngine.ts';
import type { Card, GameState } from '../../src/game/types.ts';

export { bestStreakHint, currentStreakHint, SPLASH_LEAVE_MS, SPLASH_SLOGAN };

const noop = (): void => undefined;

/** La pantalla de bienvenida tal y como sale al abrir el juego. */
export const splashView = (): string => renderToStaticMarkup(<Splash onDone={noop} />);

function duelOf(game: GameState, humanTurn: boolean) {
  return {
    game,
    score: scoreBoard(game.board),
    winner: getWinner(game),
    humanTurn,
    humanHasMoves: humanTurn,
    activeCard: null,
    selectedId: null,
    validCells: new Set<string>(),
    preview: null,
    hint: null,
    event: null,
    recent: new Set<string>(),
    newCard: null,
    hoverCell: null,
    selectCard: noop,
    chooseCard: noop,
    hoverCard: noop,
    hoverBoardCell: noop,
    playAt: noop,
    playCardAt: noop,
    passTurn: noop,
  };
}

export const menu = (hasCollection: boolean, onlineConfigured: boolean): string =>
  renderToStaticMarkup(<MainMenu hasCollection={hasCollection} onlineConfigured={onlineConfigured} deckIsCustom={false} onPlayAi={noop} onPlayOnline={noop} onOpenDeckBuilder={hasCollection ? noop : undefined} />);

export const lobby = (): string => renderToStaticMarkup(<Lobby collection={[]} myDeck={null} onOpenDeckBuilder={noop} onBack={noop} onEnter={noop} />);

export const lobbyWith = (catalog: unknown, owned: unknown, banner: boolean): string =>
  renderToStaticMarkup(<Lobby collection={[]} catalog={catalog as never} owned={owned as never} myDeck={null} onOpenDeckBuilder={noop} onBack={noop} onEnter={noop} banner={banner ? <p data-test-banner>Aviso</p> : undefined} />);

export const openRoomsView = (rooms: unknown, available: boolean, listError: string | null, maxBet: number): string =>
  renderToStaticMarkup(<OpenRooms rooms={rooms as never} available={available} busy={false} listError={listError} affords={(bet) => bet <= maxBet} cannotAfford={(bet) => `No puedes pagar ${bet}`} onJoin={noop} />);

export const betPanelView = (props: unknown): string => renderToStaticMarkup(<BetPanel {...(props as never)} />);

/** La barra de mensajes rápidos con lo que el rival acaba de decir (id de emote o null), lo que yo envié y si hay espera o fallo. */
export const emoteBarView = (incomingId: string | null, sentId: string | null, flags: { readonly cooling?: boolean; readonly failed?: boolean } = {}): string =>
  renderToStaticMarkup(
    <EmoteBar
      rivalName="Ash"
      channel={{ incoming: incomingId === null ? null : emoteById(incomingId), sent: sentId === null ? null : emoteById(sentId), cooling: flags.cooling === true, failed: flags.failed === true, send: noop }}
    />,
  );

export const emoteCount = (): number => EMOTES.length;

export const accountView = (props: unknown): string => renderToStaticMarkup(<Account {...(props as never)} />);

export const menuAccount = (props: unknown): string => renderToStaticMarkup(<MainMenu {...(props as never)} />);

/** El panel «Mi cuenta» (foto, nombre, correo, estadísticas y amigos), abierto. */
export const accountMenuView = (props: unknown): string => renderToStaticMarkup(<AccountMenu {...(props as never)} />);

/** La ficha de KPIs públicos de un entrenador del ranking. */
export const playerKpisView = (props: unknown): string => renderToStaticMarkup(<PlayerKpis {...(props as never)} />);

export const aiScreen = (): string => renderToStaticMarkup(<DuelScreen duel={duelOf(createMatch(), true)} onRestart={noop} onExit={noop} />);

export function onlineScreen(kind: 'myTurn' | 'rivalTurn' | 'finished'): string {
  let game = createMatch();
  if (kind === 'rivalTurn') game = { ...game, current: 'AI' };
  if (kind === 'finished') game = pass(pass(game).state).state;
  return renderToStaticMarkup(
    <LabelsContext.Provider value={ONLINE_LABELS}>
      <DuelScreen duel={duelOf(game, kind === 'myTurn')} onRestart={noop} summaryRestartLabel={ONLINE_LABELS.finishedAction} />
    </LabelsContext.Provider>,
  );
}

export const summaryWith = (reward: unknown): string => {
  const game = pass(pass(createMatch()).state).state;
  return renderToStaticMarkup(<EndSummary score={scoreBoard(game.board)} winner="P1" onRestart={noop} onClose={noop} reward={reward as never} />);
};

export const menuWithProgress = (owned: number, total: number): string =>
  renderToStaticMarkup(<MainMenu hasCollection onlineConfigured deckIsCustom={false} collectionProgress={{ owned, total }} onPlayAi={noop} onPlayOnline={noop} onOpenDeckBuilder={noop} />);

export const shopView = (catalog: unknown, owned: unknown, deck: unknown, target: string | null, pay: unknown, basket?: unknown): string =>
  renderToStaticMarkup(<Shop collection={catalog as never} owned={owned as never} deck={deck as never} onTrade={noop as never} onClose={noop} initialTarget={target} initialPay={pay as never} {...(basket === undefined ? {} : { initialBasket: basket as never })} />);

export const menuWithShop = (): string =>
  renderToStaticMarkup(<MainMenu hasCollection onlineConfigured deckIsCustom={false} onPlayAi={noop} onPlayOnline={noop} onOpenDeckBuilder={noop} onOpenShop={noop} />);

export const deckBuilderView = (catalog: unknown, owned: unknown, showAll: boolean): string =>
  renderToStaticMarkup(<DeckBuilder collection={catalog as never} owned={owned as never} showAllAtStart={showAll} initial={[]} onPlay={noop} onRandom={noop} onClose={noop} />);

export const onlineSummary = (): string => {
  const game = pass(pass(createMatch()).state).state;
  return renderToStaticMarkup(
    <LabelsContext.Provider value={ONLINE_LABELS}>
      <EndSummary score={scoreBoard(game.board)} winner="draw" onRestart={noop} onClose={noop} restartLabel={ONLINE_LABELS.finishedAction} />
    </LabelsContext.Provider>,
  );
};

/** La mano abierta con esas cartas (su turno), con las jugables indicadas. */
export const handView = (cards: unknown, humanTurn: boolean, playable: readonly string[]): string =>
  renderToStaticMarkup(<Hand cards={cards as Card[]} selectedId={null} playableIds={new Set(playable)} freshId={null} humanTurn={humanTurn} onSelect={noop} onChoose={noop} onHover={noop} onHoverCell={noop} onDrop={noop} />);

/**
 * El tablero con esas cartas colocadas a mano (sin pasar por el coste en peones): la carta número N va a la fila N % 3 y la columna N / 3, y es de P1 si N es par y de la IA si no.
 * `recent` son las casillas recién tocadas y `dim` simula una carta elegida (las casillas no jugables se apagan).
 */
export function boardView(cards: unknown, recent: readonly string[], dim: boolean): string {
  const list = cards as Card[];
  const game = createMatch();
  const board = game.board.map((row) => row.slice());
  list.forEach((card, index) => {
    board[index % 3][Math.floor(index / 3)] = { owner: index % 2 === 0 ? 'P1' : 'AI', pawns: 0, card };
  });
  const shown = { ...game, board };
  return renderToStaticMarkup(
    <Board game={shown} rows={scoreBoard(shown.board).rows} validCells={new Set<string>()} cardActive={dim} effects={null} target={null} ghost={null} recent={new Set(recent)} typeShifts={null} onHoverCell={noop} onPlay={noop} />,
  );
}

export const artView = (card: unknown, quality: 'thumb' | 'auto' | 'art'): string => renderToStaticMarkup(<CardImage card={card as Card} quality={quality} />);

export const summaryFor = (winner: 'P1' | 'AI' | 'draw'): string => {
  const game = pass(pass(createMatch()).state).state;
  return renderToStaticMarkup(<EndSummary score={scoreBoard(game.board)} winner={winner} onRestart={noop} onClose={noop} />);
};

export const statsView = (stats: unknown, owned: unknown, catalog: unknown): string =>
  renderToStaticMarkup(<StatsPanel stats={stats as never} owned={owned as never} catalog={catalog as never} />);

export const settingsView = (): string => renderToStaticMarkup(<Settings onClose={noop} />);
export const nameDialogView = (): string => renderToStaticMarkup(<NameDialog onChoose={async () => ({ ok: true as const })} onClose={noop} />);
export const rankingView = (rows: unknown, uid: string | null, myName: string | null): string =>
  renderToStaticMarkup(<Ranking uid={uid} myName={myName} total={151} onClose={noop} onChooseName={noop} initialRows={rows as never} />);
export const exitHintView = (): string => renderToStaticMarkup(<ExitHint />);

/** La pantalla de una partida con una evolución a medias: el jugador tiene que elegir una de las formas. */
export const evolutionChoiceView = (forms: unknown, cardName: string): string =>
  renderToStaticMarkup(<DuelScreen duel={{ ...duelOf(createMatch(), true), evolutionPending: { cardId: '133#2', cardName, row: 0, col: 0, forms: forms as never }, chooseEvolution: noop, cancelCopy: noop } as never} onRestart={noop} onExit={noop} />);
