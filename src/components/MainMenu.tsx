import { useEffect, useState } from 'react';
import type { OwnedCounts } from '../game/drops.ts';
import { canOpenPack, formatClock, formatRemaining, packReadyAt, packRemainingMs } from '../game/packs.ts';
import type { PlayerStats } from '../game/stats.ts';
import type { Card } from '../game/types.ts';
import type { AvatarResult } from '../hooks/useAvatar.ts';
import { AccountMenu } from './AccountMenu.tsx';
import { AvatarBadge } from './AvatarBadge.tsx';
import { Logo } from './Logo.tsx';
import { Settings } from './Settings.tsx';
import { t } from '../i18n/index.ts';

interface MainMenuProps {
  /** Hay Pokédex descargada: hace falta para el constructor de mazos y para jugar online. */
  readonly hasCollection: boolean;
  /** Las credenciales de Firebase están rellenas. */
  readonly onlineConfigured: boolean;
  readonly deckIsCustom: boolean;
  /** Nombre del mazo marcado como «en uso», si lo hay (aunque ahora no se pueda jugar). */
  readonly deckName?: string | undefined;
  /** El mazo en uso ya no se puede jugar (incompleto o con cartas que ya no tienes): se juega con uno aleatorio. */
  readonly deckBroken?: boolean | undefined;
  /** Cartas distintas que tienes y total de la Pokédex, para mostrar el avance de la colección. */
  readonly collectionProgress?: { readonly owned: number; readonly total: number } | undefined;
  /**
   * Cuenta del jugador: ausente = no hay cuentas en esta versión; `{ email: null }` = invitado (sin sesión); `{ email }` = sesión iniciada.
   * `sync` es el estado de la copia de la colección en la nube.
   */
  readonly account?: { readonly email: string | null; readonly sync?: 'local' | 'saving' | 'synced' | 'error' } | undefined;
  /** Abre la pantalla de cuenta (iniciar sesión si es invitado; cerrar sesión si ya la tiene). */
  readonly onOpenAccount?: (() => void) | undefined;
  /** Foto de perfil de la cuenta (ya validada), o null si no tiene. */
  readonly avatar?: string | null | undefined;
  readonly onChangeAvatar?: ((file: File) => Promise<AvatarResult>) | undefined;
  readonly onRemoveAvatar?: (() => Promise<AvatarResult>) | undefined;
  /** Datos del jugador para sus estadísticas (dentro de «Mi cuenta»). */
  readonly profile?: { readonly stats: PlayerStats | undefined; readonly owned: OwnedCounts; readonly catalog: readonly Card[] } | undefined;
  /** Aviso sobre la colección en la nube (se subió la del navegador, cambió en otro dispositivo, sin conexión...). */
  readonly notice?: string | null | undefined;
  readonly onDismissNotice?: (() => void) | undefined;
  readonly onPlayAi: () => void;
  readonly onPlayOnline: () => void;
  /** Abre el tutorial del Profesor Oak desde Ajustes (ausente = no hay tutorial en esta versión). */
  readonly onOpenTutorial?: (() => void) | undefined;
  readonly onOpenDeckBuilder: (() => void) | undefined;
  /** Abre El Rastro (solo con la Pokédex descargada). */
  readonly onOpenShop?: (() => void) | undefined;
  /** Nombre de entrenador de la cuenta; null si todavía no lo ha elegido (y entonces se le invita a elegirlo). */
  readonly trainerName?: string | null | undefined;
  readonly onChooseName?: (() => void) | undefined;
  /** Abre el ranking de entrenadores. */
  readonly onOpenRanking?: (() => void) | undefined;
  /** Abre la pantalla de amigos (se llega desde «Mi cuenta»). */
  readonly onOpenFriends?: (() => void) | undefined;
  /** Solicitudes de amistad e invitaciones a partida que esperan respuesta. */
  readonly friendsAlerts?: number | undefined;
  /**
   * Sobre diario: `packAt` es la hora (del servidor) del último sobre abierto y `serverNow` la hora actual del servidor (null mientras no se conoce). Ausente = no hay sobres en
   * esta versión. Con `signedIn` falso el botón invita a iniciar sesión (el reloj del servidor solo se usa con cuenta).
   */
  readonly pack?: { readonly signedIn: boolean; readonly packAt: number | undefined; readonly serverNow: () => number | null; readonly onOpen: () => void; readonly unlimited?: boolean } | undefined;
}

const BUTTON = 'menu-btn w-full px-4 py-3 text-left text-base font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-50';

/** Iconos de los botones del menú (trazo, sin imágenes ni fuentes: pesan lo que una línea de texto). */
const ICONS = {
  duel: <path d="M5 19 19 5M14 5h5v5M5 5l14 14M5 10V5h5" />,
  online: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0c2.5 2.4 3.8 5.4 3.8 9S14.5 18.6 12 21m0-18C9.5 5.4 8.2 8.4 8.2 12S9.5 18.6 12 21M3.5 9h17M3.5 15h17" />,
  deck: <path d="M8 4h9a2 2 0 0 1 2 2v11M5 7h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />,
  shop: <path d="M7 8h10l1 12H6L7 8Zm2 0a3 3 0 0 1 6 0M9 13h6" />,
  ranking: <path d="M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H5v1a3 3 0 0 0 3 3m8-4h3v1a3 3 0 0 1-3 3M12 13v4m-3 3h6" />,
  pack: <path d="M4 8h16v12H4V8Zm-1-4h18v4H3V4Zm9 0v16M12 4C9 0 6 3 9 4m3 0c3-4 6-1 3 0" />,
} as const;

function MenuIcon({ name }: { readonly name: keyof typeof ICONS }) {
  return (
    <span className="menu-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        {ICONS[name]}
      </svg>
    </span>
  );
}

const SYNC_TEXT: Readonly<Record<'saving' | 'synced' | 'error', { readonly text: string; readonly tone: string }>> = {
  saving: { get text() { return t('Guardando en tu cuenta…'); }, tone: 'text-sky-300' },
  synced: { get text() { return t('Colección guardada en tu cuenta'); }, tone: 'text-emerald-300' },
  error: { get text() { return t('Sin sincronizar: se guardará en cuanto haya conexión'); }, tone: 'text-amber-300' },
};

const unavailableAvatar = (): Promise<AvatarResult> => Promise.resolve({ ok: false, message: t('No disponible ahora mismo.') });

/** Botón del sobre diario. Lleva su propio contador de un segundo para que solo se repinte él, no todo el menú. */
function PackButton({ pack }: { readonly pack: NonNullable<MainMenuProps['pack']> }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const now = pack.signedIn ? pack.serverNow() : null;
  const unlimited = pack.signedIn && pack.unlimited === true;
  const ready = now !== null && canOpenPack(pack.packAt, now, unlimited);
  const note = !pack.signedIn
    ? t('Inicia sesión para recibir un sobre de 5 cartas cada 8 horas.')
    : now === null
      ? t('Conectando con el servidor…')
      : ready
        ? unlimited ? t('Sin espera: abre todos los sobres que quieras.') : t('¡Tienes un sobre listo! Ábrelo y descubre 5 cartas.')
        : t('Próximo sobre en {time} (a las {clock}, hora de España).', { time: formatRemaining(packRemainingMs(pack.packAt, now)), clock: formatClock(packReadyAt(pack.packAt)) });
  return (
    <button
      type="button"
      data-menu-pack
      data-pack-ready={ready ? 'true' : 'false'}
      disabled={pack.signedIn && !ready}
      onClick={pack.onOpen}
      style={{ '--i': 2 } as React.CSSProperties}
      className={`${BUTTON} menu-btn-shop text-slate-100 ${ready ? 'ring-2 ring-amber-300/80' : ''}`}
    >
      <MenuIcon name="pack" />
      <span className="min-w-0 flex-1">
        {t('Sobre diario')}
        <span data-pack-note className={`block text-xs font-medium ${ready ? 'text-amber-300' : 'text-slate-400'}`}>{note}</span>
      </span>
    </button>
  );
}

/**
 * Pantalla inicial: elegir entre jugar contra la IA o en modo multijugador. Arriba a la derecha, dos botones: Ajustes (solo el icono: idioma y sonido) y
 * «Mi cuenta» (foto, nombre, correo, estadísticas y amigos; sin sesión lleva a iniciarla).
 */
export function MainMenu({ hasCollection, onlineConfigured, deckIsCustom, deckName, deckBroken = false, collectionProgress, account, onOpenAccount, avatar, onChangeAvatar, onRemoveAvatar, profile, notice, onDismissNotice, onPlayAi, onPlayOnline, onOpenTutorial, onOpenDeckBuilder, onOpenShop, trainerName, onChooseName, onOpenRanking, onOpenFriends, friendsAlerts = 0, pack }: MainMenuProps) {
  const needsAccount = account !== undefined && account.email === null;
  const onlineNote = !hasCollection
    ? t('Necesita la Pokédex descargada (ahora juegas con el mazo básico).')
    : !onlineConfigured
      ? t('Multijugador no configurado: faltan las credenciales de Firebase.')
      : needsAccount
        ? t('Necesitas una cuenta para jugar online: inicia sesión o créala (es gratis).')
        : account !== undefined && trainerName === null
          ? t('Para jugar online primero elige tu nombre de entrenador.')
          : t('Entra en una sala abierta, crea la tuya o pasa el código a tu rival.');
  const sync = account !== undefined && account.email !== null && account.sync !== undefined && account.sync !== 'local' ? SYNC_TEXT[account.sync] : null;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const signedIn = account !== undefined && account.email !== null;
  const openAccountButton = (): void => {
    if (signedIn) setAccountOpen(true);
    else onOpenAccount?.();
  };
  const closeThen = (action: (() => void) | undefined): (() => void) | undefined =>
    action === undefined
      ? undefined
      : () => {
          setAccountOpen(false);
          action();
        };
  return (
    <main data-main-menu className="app-root app-bg menu-bg flex w-full flex-col items-center justify-center gap-4 overflow-auto px-4 pb-6 pt-16 text-slate-100">
      <div className="fixed right-2 top-2 z-30 flex items-center gap-1.5" style={{ top: 'max(0.5rem, env(safe-area-inset-top))' }}>
        <button
          type="button"
          data-menu-settings
          aria-label={t('Ajustes')}
          title={t('Ajustes')}
          onClick={() => setSettingsOpen(true)}
          className="shrink-0 rounded-lg border border-slate-600 bg-slate-900 p-2 text-slate-300 hover:border-slate-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-5 w-5">
            <path d="M4 7h9m4 0h3M4 17h3m4 0h9" />
            <circle cx="15" cy="7" r="2" />
            <circle cx="9" cy="17" r="2" />
          </svg>
        </button>
        {account !== undefined && onOpenAccount !== undefined && (
          <button
            type="button"
            data-menu-account
            aria-label={t('Mi cuenta')}
            title={signedIn ? t('Mi cuenta') : t('Iniciar sesión')}
            onClick={openAccountButton}
            className="relative flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900 py-1 pl-1 pr-2 text-[0.75rem] font-semibold text-slate-200 hover:border-slate-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <AvatarBadge src={signedIn ? (avatar ?? null) : null} className="h-7 w-7" />
            <span className="hidden min-[380px]:inline">{t('Mi cuenta')}</span>
            {friendsAlerts > 0 && <span data-friends-alerts aria-label={t('{count} pendientes', { count: friendsAlerts })} className="absolute -right-1.5 -top-1.5 rounded-full bg-red-500 px-1.5 text-[0.65rem] font-extrabold leading-4 text-white">{friendsAlerts}</span>}
          </button>
        )}
      </div>
      {settingsOpen && (
        <Settings
          onClose={() => setSettingsOpen(false)}
          onOpenTutorial={
            onOpenTutorial === undefined
              ? undefined
              : () => {
                  setSettingsOpen(false);
                  onOpenTutorial();
                }
          }
        />
      )}
      {accountOpen && signedIn && account.email !== null && (
        <AccountMenu
          email={account.email}
          trainerName={trainerName ?? null}
          avatar={avatar ?? null}
          sync={sync}
          friendsAlerts={friendsAlerts}
          profile={profile}
          onChangeAvatar={onChangeAvatar ?? unavailableAvatar}
          onRemoveAvatar={onRemoveAvatar ?? unavailableAvatar}
          onChooseName={closeThen(trainerName === null ? onChooseName : undefined)}
          onOpenFriends={closeThen(onOpenFriends)}
          onManageAccount={() => {
            setAccountOpen(false);
            onOpenAccount?.();
          }}
          onClose={() => setAccountOpen(false)}
        />
      )}
      <div className="text-center">
        <Logo />
        <h1 className="menu-title text-4xl sm:text-5xl">{t('Sangre de Kanto')}</h1>
        {collectionProgress !== undefined && (
          <>
            <p data-collection-progress className="mt-2 text-xs font-semibold text-amber-300">{t('Colección: {owned} de {total} cartas. Gana partidas para conseguir más.', { owned: collectionProgress.owned, total: collectionProgress.total })}</p>
            <div className="menu-meter" role="presentation" aria-hidden="true">
              <span style={{ width: `${Math.min(100, Math.round((collectionProgress.owned / Math.max(1, collectionProgress.total)) * 100))}%` }} />
            </div>
          </>
        )}
        {needsAccount && <p data-guest-note className="mt-2 text-[0.7rem] text-slate-400">{t('Jugando como invitado')} · {t('Tu colección solo está en este navegador.')}</p>}
      </div>
      {account !== undefined && account.email !== null && trainerName === null && onChooseName !== undefined && (
        <button type="button" data-choose-name onClick={onChooseName} className="flex w-full max-w-sm items-center gap-2 rounded-lg border border-amber-400/60 bg-amber-950/40 px-3 py-2 text-left text-xs text-amber-200 hover:border-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          <span className="min-w-0 flex-1">{t('Elige tu nombre de entrenador para aparecer en el ranking.')}</span>
          <span className="shrink-0 rounded bg-amber-400 px-2 py-1 font-bold text-amber-950">{t('Elegir nombre')}</span>
        </button>
      )}
      {notice !== null && notice !== undefined && (
        <p data-collection-notice role="status" className="flex w-full max-w-sm items-center gap-2 rounded-lg border border-sky-400/50 bg-sky-950/40 px-3 py-2 text-xs text-sky-200">
          <span className="min-w-0 flex-1">{notice}</span>
          {onDismissNotice !== undefined && (
            <button type="button" data-notice-dismiss onClick={onDismissNotice} aria-label={t('Cerrar aviso')} className="shrink-0 rounded px-1.5 font-bold hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">×</button>
          )}
        </p>
      )}
      <nav aria-label={t('Modos de juego')} className="flex w-full max-w-sm flex-col gap-3">
        <button type="button" data-play-ai onClick={onPlayAi} style={{ '--i': 0 } as React.CSSProperties} className={`${BUTTON} menu-btn-ai text-emerald-950`}>
          <MenuIcon name="duel" />
          <span className="min-w-0 flex-1">
            {t('Jugar contra la IA')}
            <span className="block text-xs font-medium opacity-80">{t('Una partida rápida contra el ordenador.')}</span>
          </span>
        </button>
        <button type="button" data-play-online disabled={!hasCollection} onClick={onPlayOnline} style={{ '--i': 1 } as React.CSSProperties} className={`${BUTTON} menu-btn-online text-sky-950`}>
          <MenuIcon name="online" />
          <span className="min-w-0 flex-1">
            {t('Jugar en modo multijugador')}
            <span data-online-note className="block text-xs font-medium opacity-80">{onlineNote}</span>
          </span>
        </button>
        {pack !== undefined && <PackButton pack={pack} />}
        {onOpenDeckBuilder !== undefined && (
          <button type="button" data-menu-deck onClick={onOpenDeckBuilder} style={{ '--i': 2 } as React.CSSProperties} className={`${BUTTON} menu-btn-deck text-slate-100`}>
            <MenuIcon name="deck" />
            <span className="min-w-0 flex-1">
              {t('Mazos')}
              <span data-deck-note className={`block text-xs font-medium ${deckBroken ? 'text-amber-300' : 'text-slate-400'}`}>{deckIsCustom && deckName !== undefined ? t('Mazo en uso: {name}. Lo usas en las dos modalidades.', { name: deckName }) : deckBroken && deckName !== undefined ? t('Tu mazo «{name}» no está completo o tiene cartas que ya no tienes: se usa uno aleatorio.', { name: deckName }) : t('Ahora juegas con un mazo aleatorio de tus cartas. Crea tus mazos y elige uno.')}</span>
            </span>
          </button>
        )}
        {onOpenShop !== undefined && (
          <button type="button" data-menu-shop onClick={onOpenShop} style={{ '--i': 3 } as React.CSSProperties} className={`${BUTTON} menu-btn-shop text-slate-100`}>
            <MenuIcon name="shop" />
            <span className="min-w-0 flex-1">
              {t('El Rastro')}
              <span className="block text-xs font-medium text-slate-400">{t('Cambia cartas o gasta tu dinero en la que te falta.')}</span>
            </span>
          </button>
        )}
        {onOpenRanking !== undefined && (
          <button type="button" data-menu-ranking onClick={onOpenRanking} style={{ '--i': 4 } as React.CSSProperties} className={`${BUTTON} menu-btn-shop text-slate-100`}>
            <MenuIcon name="ranking" />
            <span className="min-w-0 flex-1">
              {t('Ranking')}
              <span className="block text-xs font-medium text-slate-400">{t('Los mejores entrenadores, ordenados por victorias.')}</span>
            </span>
          </button>
        )}
      </nav>
    </main>
  );
}
