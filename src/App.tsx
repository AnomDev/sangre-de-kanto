import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DuelScreen } from './components/DuelScreen.tsx';
import { InviteToast } from './components/InviteToast.tsx';
import { ReplyToast } from './components/ReplyToast.tsx';
import { MainMenu } from './components/MainMenu.tsx';
import { Splash } from './components/Splash.tsx';
import { Tutorial } from './components/Tutorial.tsx';
import { createMatch } from './game/gameEngine.ts';
import { DECK_COMPOSITION, buildPokemonDeck } from './game/pokemonCards.ts';
import { aiMistakeRate, aiPool } from './game/drops.ts';
import type { OwnedCounts } from './game/drops.ts';
import type { PlayerStats } from './game/stats.ts';
import { isTestAccount } from './game/collection.ts';
import type { ClaimRequest, Reward } from './game/collection.ts';
import { embeddedPokedex } from './game/embeddedPokedex.ts';
import { setEvolutionCatalog } from './game/evolution.ts';
import { clearSavedDeck, loadSavedDeck, materializeDeck } from './game/deckbuilder.ts';
import type { DeckSelection } from './game/deckbuilder.ts';
import { EMPTY_BOOK, activeDeckCards, addDeck, findDeck } from './game/decks.ts';
import type { DeckBook } from './game/decks.ts';
import { canBuildTutorial, hasSeenTutorial, markTutorialOffered, markTutorialSeen, wasTutorialOffered } from './game/tutorial.ts';
import type { Card } from './game/types.ts';
import { useAuth } from './hooks/useAuth.ts';
import { useCollection } from './hooks/useCollection.ts';
import { useDropReward } from './hooks/useDropReward.ts';
import { useDuel } from './hooks/useDuel.ts';
import { useAvatar } from './hooks/useAvatar.ts';
import { useFriends } from './hooks/useFriends.ts';
import type { InviteView } from './hooks/useFriends.ts';
import { usePolicyBlock } from './hooks/usePolicyBlock.ts';
import { useProfile } from './hooks/useProfile.ts';
import { NameDialog } from './components/NameDialog.tsx';
import { isOnlineAvailable } from './online/availability.ts';
import { playSfx } from './audio/sfx.ts';
import { useAppAudio } from './audio/useAppAudio.ts';
import { t } from './i18n/index.ts';
import { useLanguage } from './i18n/useLanguage.ts';

/** Las pantallas que no hacen falta para jugar contra la IA se descargan al abrirlas: el arranque se queda en lo mínimo. */
const Account = lazy(() => import('./components/Account.tsx').then((module) => ({ default: module.Account })));
const DeckBuilder = lazy(() => import('./components/DeckBuilder.tsx').then((module) => ({ default: module.DeckBuilder })));
const Shop = lazy(() => import('./components/Shop.tsx').then((module) => ({ default: module.Shop })));
const Ranking = lazy(() => import('./components/Ranking.tsx').then((module) => ({ default: module.Ranking })));
const Friends = lazy(() => import('./components/Friends.tsx').then((module) => ({ default: module.Friends })));
const PackOpening = lazy(() => import('./components/PackOpening.tsx').then((module) => ({ default: module.PackOpening })));
const OnlineGame = lazy(() => import('./online/OnlineGame.tsx').then((module) => ({ default: module.OnlineGame })));

/** Cuánto tiempo se esconde una invitación a la que se ha respondido «Espera». */
const INVITE_SNOOZE_MS = 60_000;

function ScreenLoading() {
  return (
    <main className="app-root app-bg flex w-full items-center justify-center text-slate-300">
      <p data-screen-loading role="status" className="animate-pulse text-sm">{t('Cargando…')}</p>
    </main>
  );
}

interface DuelProps {
  /** La Pokédex completa (de ella sale el mazo de la IA), o null para jugar con el mazo básico. */
  readonly collection: readonly Card[] | null;
  /** Las cartas que tiene el jugador: de ellas sale su mazo (el suyo o uno aleatorio). */
  readonly playerCards: readonly Card[];
  /** Cartas distintas que tiene el jugador; marca lo fuerte que es la IA. */
  readonly distinct: number;
  /** Reclama el premio de una partida terminada. */
  readonly claim: (request: ClaimRequest) => Reward | null;
  /** El navegador bloqueó recursos externos (imágenes) por la política de seguridad del servidor. */
  readonly policyBlocked: boolean;
  /** Mazo propio del jugador (lista de números de Pokédex), o null para jugar con uno aleatorio. */
  readonly myDeck: DeckSelection | null;
  readonly onExit: () => void;
}

const newGameKey = (): string => `ai:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Partida contra la IA. */
function Duel({ collection, playerCards, distinct, claim, policyBlocked, myDeck, onExit }: DuelProps) {
  const makeGame = useCallback(
    () =>
      collection === null
        ? createMatch()
        : createMatch({
            decks: {
              P1: myDeck === null ? buildPokemonDeck(playerCards) : materializeDeck(myDeck, playerCards),
              AI: buildPokemonDeck(aiPool(collection, distinct, DECK_COMPOSITION)),
            },
          }),
    [collection, playerCards, distinct, myDeck],
  );
  const duel = useDuel(makeGame, collection === null ? 0 : aiMistakeRate(distinct));
  const { restart: restartDuel } = duel;
  const [gameKey, setGameKey] = useState(newGameKey);
  const reward = useDropReward(duel.winner, gameKey, 'ai', claim, duel.summary);
  const restart = useCallback(() => {
    setGameKey(newGameKey());
    restartDuel();
  }, [restartDuel]);

  const notices = (
    <>
      {policyBlocked && collection !== null && (
        <p data-policy-blocked className="w-full max-w-[var(--game-w)] shrink-0 rounded-lg border border-amber-400/60 bg-amber-950/40 px-3 py-1 text-xs text-amber-200">
          {t('El navegador está bloqueando las imágenes porque el servidor de Sancho es una versión anterior. Apágalo y vuelve a abrirlo (Iniciar-Sancho) para verlas.')}
        </p>
      )}
      {collection === null && <p data-basic-deck className="w-full max-w-[var(--game-w)] shrink-0 truncate text-xs text-amber-300">{t('Mazo básico sin conexión a PokéAPI. Recarga la página para intentar descargar la Pokédex.')}</p>}
    </>
  );

  return <DuelScreen duel={duel} onRestart={restart} notices={notices} onExit={onExit} reward={reward} />;
}

/** Caché antigua de la Pokédex descargada de PokéAPI: ya no se usa (las cartas vienen en el propio juego) y se borra para liberar espacio. */
const OLD_POKEDEX_CACHE = 'corona_indigo_deck_v1';

function dropOldPokedexCache(): void {
  try {
    localStorage.removeItem(OLD_POKEDEX_CACHE);
  } catch {
    // sin almacenamiento: no hay nada que borrar
  }
}

export default function App() {
  const language = useLanguage();
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const policyBlocked = usePolicyBlock();
  useAppAudio();
  const auth = useAuth();
  const [account, setAccount] = useState<{ readonly open: boolean; readonly reason: string | null; readonly next: Screen; readonly profile?: AccountProfile }>({ open: false, reason: null, next: 'menu' });
  const pokedex = useMemo(() => embeddedPokedex(), []);
  const [splash, setSplash] = useState(true);
  const endSplash = useCallback(() => {
    setSplash(false);
    playSfx('start');
  }, []);
  useEffect(dropOldPokedexCache, []);
  if (splash) return <Splash onDone={endSplash} />;
  if (auth.status === 'loading') {
    return (
      <main className="app-root app-bg flex w-full items-center justify-center text-slate-300">
        <p role="status" className="animate-pulse text-sm">{t('Conectando con tu cuenta…')}</p>
      </main>
    );
  }
  if (account.open) {
    return (
      <Suspense fallback={<ScreenLoading />}>
        <Account
        user={auth.user}
        available={auth.available}
        {...(account.reason === null ? {} : { reason: account.reason })}
        {...(account.profile === undefined ? {} : { profile: account.profile })}
        onSignedIn={() => setAccount({ open: false, reason: null, next: account.next })}
        onSignedOut={() => setAccount({ open: false, reason: null, next: 'menu' })}
        onClose={() => setAccount({ open: false, reason: null, next: 'menu' })}
        />
      </Suspense>
    );
  }
  const openAccount = (next: Screen, reason: string | null, profile?: AccountProfile): void => {
    auth.connect();
    setAccount({ open: true, reason, next, ...(profile === undefined ? {} : { profile }) });
  };
  return (
    <Game
      key={auth.user === null ? 'guest' : auth.user.uid}
      collection={pokedex}
      policyBlocked={policyBlocked}
      uid={auth.user === null ? null : auth.user.uid}
      email={auth.user === null ? null : auth.user.email}
      accountsAvailable={auth.available}
      startScreen={account.next}
      onOpenAccount={openAccount}
    />
  );
}

type Screen = 'menu' | 'ai' | 'online' | 'shop' | 'ranking' | 'friends' | 'pack' | 'tutorial';

/** Lo que la pantalla de cuenta necesita saber del jugador para enseñar sus estadísticas (se fija al abrirla: la partida no corre mientras tanto). */
interface AccountProfile {
  readonly stats: PlayerStats | undefined;
  readonly owned: OwnedCounts;
  readonly catalog: readonly Card[];
}

interface GameProps {
  readonly collection: readonly Card[] | null;
  readonly policyBlocked: boolean;
  /** Cuenta con la sesión iniciada (null = invitado). Cambiarla remonta `Game` con la colección de la otra cuenta. */
  readonly uid: string | null;
  readonly email: string | null;
  readonly accountsAvailable: boolean;
  /** Pantalla con la que arranca (al volver de iniciar sesión se sigue donde se estaba). */
  readonly startScreen: Screen;
  readonly onOpenAccount: (next: Screen, reason: string | null, profile?: AccountProfile) => void;
}

/** Elige entre el menú, el constructor de mazos y las dos modalidades de partida; el mazo propio se guarda en el navegador. */
function Game({ collection, policyBlocked, uid, email, accountsAvailable, startScreen, onOpenAccount }: GameProps) {
  setEvolutionCatalog(collection);
  const coll = useCollection(collection, uid);
  const profile = useProfile(uid, coll.state, coll.status === 'ready');
  const unlimitedPacks = uid !== null && profile.status === 'ready' && isTestAccount(profile.name);
  const friends = useFriends(uid, profile.status === 'ready' && profile.name !== null && isOnlineAvailable());
  const avatarApi = useAvatar(uid);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const seenInvites = useRef(new Set<string>());
  const { invites: friendInvites } = friends;
  useEffect(() => {
    let fresh = false;
    for (const invite of friendInvites) {
      const key = `${invite.uid}:${invite.code}`;
      if (!seenInvites.current.has(key)) {
        seenInvites.current.add(key);
        fresh = true;
      }
    }
    if (fresh) playSfx('newcard');
  }, [friendInvites]);
  const book = useMemo<DeckBook>(() => ({ decks: coll.state.decks ?? [], activeId: coll.state.activeDeck ?? null }), [coll.state.decks, coll.state.activeDeck]);
  const myDeck = useMemo(() => (collection === null ? null : activeDeckCards(book, collection, coll.state.owned)), [book, collection, coll.state.owned]);
  const activeDeck = findDeck(book, book.activeId);
  const { status: collStatus, setDecks: storeDecks } = coll;
  const owned = coll.state.owned;
  useEffect(() => {
    // el mazo de antes se guardaba solo en este navegador: la primera vez que se abre con la colección lista pasa a la cuenta como el primer mazo
    if (collection === null || collStatus !== 'ready' || book.decks.length > 0) return;
    const legacy = loadSavedDeck(collection, undefined, owned);
    const created = legacy === null ? null : addDeck(EMPTY_BOOK, legacy);
    if (created !== null) storeDecks(created.book.decks, created.id);
    clearSavedDeck();
  }, [collection, collStatus, book, owned, storeDecks]);
  const [building, setBuilding] = useState(false);
  const [round, setRound] = useState(0);
  const canTutorial = useMemo(() => collection !== null && canBuildTutorial(collection), [collection]);
  const [screen, setScreen] = useState<Screen>(() => {
    // la primera vez que se abre el juego se empieza por el tutorial; después, desde Ajustes
    if (startScreen === 'menu' && canTutorial && !wasTutorialOffered() && !hasSeenTutorial()) return 'tutorial';
    return startScreen === 'online' && uid === null ? 'menu' : startScreen;
  });
  useEffect(() => {
    if (screen === 'tutorial') markTutorialOffered();
  }, [screen]);
  const openDeckBuilder = collection === null ? undefined : () => setBuilding(true);
  const toMenu = useCallback(() => setScreen('menu'), []);
  const [naming, setNaming] = useState(false);
  const [onlineAfterName, setOnlineAfterName] = useState(false);
  const [menuNotice, setMenuNotice] = useState<string | null>(null);
  const canChooseName = uid !== null && profile.status === 'ready' && profile.name === null;
  const { status: profileStatus, name: profileName, error: profileError } = profile;
  const awaitingName = screen === 'online' && uid !== null && profileName === null;
  useEffect(() => {
    if (!awaitingName) return;
    if (profileStatus === 'ready') {
      setScreen('menu');
      setOnlineAfterName(true);
      setNaming(true);
      setMenuNotice(t('Para jugar online primero tienes que elegir tu nombre de entrenador.'));
    } else if (profileStatus === 'error') {
      setScreen('menu');
      setMenuNotice(profileError ?? t('No se pudo comprobar tu nombre de entrenador. Inténtalo de nuevo en unos segundos.'));
    }
  }, [awaitingName, profileStatus, profileError]);
  const chooseName = useCallback(
    async (input: string) => {
      const result = await profile.chooseName(input);
      if (result.ok) {
        setMenuNotice(null);
        if (onlineAfterName) {
          setOnlineAfterName(false);
          setScreen('online');
        }
      }
      return result;
    },
    [profile, onlineAfterName],
  );
  const nameDialog = naming ? <NameDialog onChoose={chooseName} onClose={() => { setNaming(false); setOnlineAfterName(false); }} /> : null;
  const playOnline = (): void => {
    if (accountsAvailable && uid === null) onOpenAccount('online', t('Para jugar online necesitas una cuenta: así tu colección y tus apuestas quedan ligadas a ti.'));
    else setScreen('online');
  };
  const openRanking = (): void => {
    if (accountsAvailable && uid === null) onOpenAccount('ranking', t('Para ver el ranking y aparecer en él necesitas una cuenta.'));
    else setScreen('ranking');
  };
  const openPack = (): void => {
    if (uid === null) onOpenAccount('menu', t('Para recibir sobres necesitas una cuenta: el reloj del servidor decide cuándo toca el siguiente.'));
    else setScreen('pack');
  };
  const openFriends = (): void => {
    if (accountsAvailable && uid === null) onOpenAccount('friends', t('Para tener amigos e invitarlos a una partida necesitas una cuenta.'));
    else if (profile.status === 'ready' && profile.name === null) {
      setMenuNotice(t('Para tener amigos primero tienes que elegir tu nombre de entrenador.'));
      setNaming(true);
    } else setScreen('friends');
  };
  const acceptInvite = (invite: InviteView): void => {
    friends.dismissInvite(invite.uid);
    setJoinCode(invite.code);
    if (screen === 'online') setRound((value) => value + 1);
    setScreen('online');
  };
  const [snoozed, setSnoozed] = useState<ReadonlySet<string>>(() => new Set());
  const waitInvite = (invite: InviteView): void => {
    const key = `${invite.uid}:${invite.code}`;
    friends.replyWait(invite.uid);
    setSnoozed((previous) => new Set(previous).add(key));
    window.setTimeout(
      () =>
        setSnoozed((previous) => {
          const next = new Set(previous);
          next.delete(key);
          return next;
        }),
      INVITE_SNOOZE_MS,
    );
  };
  const pendingInvite = friends.invites.find((invite) => !snoozed.has(`${invite.uid}:${invite.code}`));
  const leavesGame = screen === 'ai' || screen === 'online';
  const toast = pendingInvite === undefined || coll.status !== 'ready' || building ? null : <InviteToast invite={pendingInvite} more={friends.invites.length - 1} leavesGame={leavesGame} onAccept={() => acceptInvite(pendingInvite)} onDecline={() => friends.dismissInvite(pendingInvite.uid)} onWait={() => waitInvite(pendingInvite)} />;
  const pendingReply = friends.replies[0];
  const replyToast = pendingReply === undefined || coll.status !== 'ready' ? null : <ReplyToast reply={pendingReply} onClose={() => friends.dismissReply(pendingReply.uid)} />;
  const friendsAlerts = friends.requests.length + friends.invites.length;

  if (coll.status === 'loading' || awaitingName) {
    return (
      <main className="app-root app-bg flex w-full items-center justify-center text-slate-300">
        <p data-collection-loading role="status" className="animate-pulse text-sm">{t('Cargando tu colección…')}</p>
      </main>
    );
  }

  if (building && collection !== null) {
    return (
      <Suspense fallback={<ScreenLoading />}>
        <DeckBuilder
        collection={collection}
        owned={coll.state.owned}
        book={book}
        onSave={(next) => storeDecks(next.decks, next.activeId)}
        onClose={() => setBuilding(false)}
      />
      </Suspense>
    );
  }
  if (screen === 'pack' && uid !== null && collection !== null) {
    return (
      <>
        <Suspense fallback={<ScreenLoading />}>
          <PackOpening onOpen={() => coll.openPack(unlimitedPacks)} onClose={toMenu} />
        </Suspense>
        {replyToast}
      </>
    );
  }
  if (screen === 'shop' && collection !== null) {
    return (
      <>
        <Suspense fallback={<ScreenLoading />}>
          <Shop collection={collection} owned={coll.state.owned} coins={coll.state.coins ?? 0} deck={myDeck} onTrade={coll.trade} onClose={toMenu} />
        </Suspense>
        {toast}
        {replyToast}
      </>
    );
  }
  if (screen === 'ranking' && collection !== null) {
    return (
      <>
        <Suspense fallback={<ScreenLoading />}>
          <Ranking uid={uid} myName={profile.name} total={collection.length} onClose={toMenu} onChooseName={canChooseName ? () => setNaming(true) : undefined} />
        </Suspense>
        {nameDialog}
        {toast}
        {replyToast}
      </>
    );
  }
  if (screen === 'friends' && collection !== null) {
    return (
      <>
        <Suspense fallback={<ScreenLoading />}>
          <Friends friends={friends} onClose={toMenu} onAcceptInvite={acceptInvite} total={collection.length} />
        </Suspense>
        {replyToast}
      </>
    );
  }
  if (screen === 'tutorial' && collection !== null && canTutorial) {
    const leaveTutorial = (markSeen: boolean): void => {
      if (markSeen) markTutorialSeen();
      toMenu();
    };
    return <Tutorial catalog={collection} askToHide={!hasSeenTutorial()} onExit={leaveTutorial} />;
  }
  if (screen === 'ai') {
    return (
      <>
        <Duel key={round} collection={collection} playerCards={coll.cards} distinct={coll.distinct} claim={coll.claim} policyBlocked={policyBlocked} myDeck={myDeck} onExit={toMenu} />
        {toast}
        {replyToast}
      </>
    );
  }
  if (screen === 'online' && collection !== null) {
    return (
      <>
        <Suspense fallback={<ScreenLoading />}>
          <OnlineGame key={round} collection={coll.cards} catalog={collection} owned={coll.state.owned} debts={coll.state.owes ?? []} bets={coll} myDeck={myDeck} ensureSynced={coll.flush} claim={coll.claim} policyBlocked={policyBlocked} onOpenDeckBuilder={() => setBuilding(true)} accountName={profile.name} friends={friends.friends} onInviteFriend={friends.invite} onCancelInvites={friends.cancelInvites} autoJoinCode={joinCode} onAutoJoinHandled={() => setJoinCode(null)} onExit={toMenu} />
        </Suspense>
        {toast}
        {replyToast}
      </>
    );
  }
  return (
    <>
      <MainMenu
        hasCollection={collection !== null}
        onlineConfigured={isOnlineAvailable()}
        deckIsCustom={myDeck !== null}
        {...(activeDeck === undefined ? {} : { deckName: activeDeck.name, deckBroken: myDeck === null })}
        collectionProgress={collection === null ? undefined : { owned: coll.distinct, total: collection.length }}
        {...(accountsAvailable && collection !== null ? { account: { email: uid === null ? null : email ?? '', sync: coll.sync }, onOpenAccount: () => onOpenAccount('menu', null, { stats: coll.state.stats, owned: coll.state.owned, catalog: collection }), avatar: avatarApi.avatar, onChangeAvatar: avatarApi.change, onRemoveAvatar: avatarApi.remove, profile: { stats: coll.state.stats, owned: coll.state.owned, catalog: collection } } : {})}
        notice={menuNotice ?? coll.notice}
        onDismissNotice={() => {
          setMenuNotice(null);
          coll.dismissNotice();
        }}
        onPlayAi={() => setScreen('ai')}
        onPlayOnline={playOnline}
        onOpenTutorial={canTutorial ? () => setScreen('tutorial') : undefined}
        onOpenDeckBuilder={openDeckBuilder}
        onOpenShop={collection === null ? undefined : () => setScreen('shop')}
        trainerName={uid === null || profile.status !== 'ready' ? undefined : profile.name}
        onChooseName={canChooseName ? () => setNaming(true) : undefined}
        onOpenRanking={accountsAvailable && collection !== null ? openRanking : undefined}
        onOpenFriends={accountsAvailable && collection !== null && isOnlineAvailable() ? openFriends : undefined}
        friendsAlerts={friendsAlerts}
        pack={accountsAvailable && collection !== null ? { signedIn: uid !== null, packAt: coll.state.packAt, serverNow: coll.serverNow, onOpen: openPack, ...(unlimitedPacks ? { unlimited: true } : {}) } : undefined}
      />
      {nameDialog}
      {toast}
      {replyToast}
    </>
  );
}
