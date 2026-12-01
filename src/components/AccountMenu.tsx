import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { OwnedCounts } from '../game/drops.ts';
import type { PlayerStats } from '../game/stats.ts';
import type { Card } from '../game/types.ts';
import type { AvatarResult } from '../hooks/useAvatar.ts';
import { t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';
import { AvatarBadge } from './AvatarBadge.tsx';
import { StatsPanel } from './StatsPanel.tsx';

interface AccountMenuProps {
  readonly email: string;
  /** Nombre de entrenador de la cuenta; null si todavía no lo ha elegido. */
  readonly trainerName: string | null;
  readonly avatar: string | null;
  /** Estado de la copia de la colección en la nube. */
  readonly sync: { readonly text: string; readonly tone: string } | null;
  /** Solicitudes de amistad e invitaciones a partida que esperan respuesta. */
  readonly friendsAlerts: number;
  /** Datos para las estadísticas (las mismas que enseña la pantalla de cuenta). */
  readonly profile: { readonly stats: PlayerStats | undefined; readonly owned: OwnedCounts; readonly catalog: readonly Card[] } | undefined;
  readonly onChangeAvatar: (file: File) => Promise<AvatarResult>;
  readonly onRemoveAvatar: () => Promise<AvatarResult>;
  readonly onChooseName?: (() => void) | undefined;
  readonly onOpenFriends?: (() => void) | undefined;
  /** Abre la pantalla de cuenta (cerrar sesión). */
  readonly onManageAccount: () => void;
  readonly onClose: () => void;
}

const ACTION = 'flex w-full items-center gap-2 rounded-xl border border-slate-600 bg-slate-950 px-3 py-2.5 text-left text-sm font-bold text-slate-100 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white';
const SMALL = 'rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-50';

/**
 * «Mi cuenta»: foto de perfil (se puede cambiar), nombre de entrenador, correo, estadísticas y amigos. Es un panel sobre el menú; las estadísticas se
 * abren dentro del mismo panel y el botón «atrás» las cierra primero.
 */
export function AccountMenu({ email, trainerName, avatar, sync, friendsAlerts, profile, onChangeAvatar, onRemoveAvatar, onChooseName, onOpenFriends, onManageAccount, onClose }: AccountMenuProps) {
  const [view, setView] = useState<'main' | 'stats'>('main');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AvatarResult | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const closeOrBack = (): void => (view === 'stats' ? setView('main') : onClose());
  useBackHandler(true, closeOrBack);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') closeOrBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const run = async (job: () => Promise<AvatarResult>): Promise<void> => {
    setBusy(true);
    setResult(null);
    const outcome = await job();
    setBusy(false);
    setResult(outcome.ok && outcome.message === undefined ? null : outcome);
  };

  const picked = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file !== undefined) void run(() => onChangeAvatar(file));
  };

  return (
    <div data-account-menu role="dialog" aria-modal="true" aria-label={t('Mi cuenta')} onClick={onClose} className="fixed inset-0 z-40 flex items-center justify-center overflow-auto bg-black/70 p-4">
      <div onClick={(event) => event.stopPropagation()} className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-auto rounded-2xl border border-slate-600 bg-slate-900 p-4 text-slate-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold">{view === 'stats' ? t('Mis estadísticas') : t('Mi cuenta')}</h2>
          <button type="button" data-account-menu-close onClick={onClose} aria-label={t('Cerrar')} className="rounded px-2 text-xl font-bold leading-none text-slate-300 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
            ×
          </button>
        </div>

        {view === 'stats' ? (
          <>
            <button type="button" data-account-menu-back onClick={() => setView('main')} className={`${SMALL} mb-3`}>
              {t('← Volver a mi cuenta')}
            </button>
            {profile === undefined ? (
              <p className="text-sm text-slate-300">{t('Todavía no hay estadísticas que enseñar.')}</p>
            ) : (
              <StatsPanel stats={profile.stats} owned={profile.owned} catalog={profile.catalog} />
            )}
          </>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <AvatarBadge src={avatar} className="h-20 w-20 shrink-0 ring-2 ring-slate-600" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" data-avatar-change disabled={busy} onClick={() => input.current?.click()} className={SMALL}>
                    {busy ? t('Guardando…') : avatar === null ? t('Subir foto') : t('Cambiar foto')}
                  </button>
                  {avatar !== null && (
                    <button type="button" data-avatar-remove disabled={busy} onClick={() => void run(onRemoveAvatar)} className={SMALL}>
                      {t('Quitar foto')}
                    </button>
                  )}
                </div>
                <input ref={input} type="file" data-avatar-input accept="image/*" onChange={picked} className="hidden" />
                <p className="text-[0.68rem] leading-tight text-slate-500">{t('Se recorta en cuadrado. Tu foto y tu nombre los ven todos los jugadores; tu correo, nadie.')}</p>
              </div>
            </div>
            {result !== null && result.message !== undefined && <p data-avatar-result role="status" className={`mt-2 text-xs ${result.ok ? 'text-amber-300' : 'text-red-300'}`}>{result.message}</p>}

            <dl className="mt-4 flex flex-col gap-2.5">
              <div>
                <dt className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">{t('Nombre de la cuenta')}</dt>
                <dd data-account-menu-name className="flex flex-wrap items-center gap-2 text-base font-bold">
                  {trainerName !== null ? (
                    <span className="truncate">{trainerName}</span>
                  ) : (
                    <>
                      <span className="text-slate-400">{t('Sin nombre de entrenador')}</span>
                      {onChooseName !== undefined && (
                        <button type="button" data-account-menu-choose-name onClick={onChooseName} className="rounded bg-amber-400 px-2 py-1 text-xs font-bold text-amber-950 hover:bg-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                          {t('Elegir nombre')}
                        </button>
                      )}
                    </>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">{t('Correo electrónico')}</dt>
                <dd data-account-menu-email className="truncate text-sm text-slate-200">{email === '' ? t('Cuenta sin correo') : email}</dd>
              </div>
            </dl>
            {sync !== null && <p data-sync-status className={`mt-2 text-[0.7rem] ${sync.tone}`}>{sync.text}</p>}

            <div className="mt-4 flex flex-col gap-2">
              <button type="button" data-account-menu-stats onClick={() => setView('stats')} className={ACTION}>
                <span className="min-w-0 flex-1">
                  {t('Estadísticas')}
                  <span className="block text-xs font-medium text-slate-400">{t('Tus partidas, rachas y Pokémon favoritos.')}</span>
                </span>
              </button>
              {onOpenFriends !== undefined && (
                <button type="button" data-account-menu-friends onClick={onOpenFriends} className={ACTION}>
                  <span className="min-w-0 flex-1">
                    {t('Amigos')}
                    <span className="block text-xs font-medium text-slate-400">{t('Tu lista de amigos, solicitudes e invitaciones.')}</span>
                  </span>
                  {friendsAlerts > 0 && <span data-friends-alerts aria-label={t('{count} pendientes', { count: friendsAlerts })} className="shrink-0 rounded-full bg-red-500 px-2 py-0.5 text-xs font-extrabold text-white">{friendsAlerts}</span>}
                </button>
              )}
              <button type="button" data-account-menu-manage onClick={onManageAccount} className={`${ACTION} text-slate-300`}>
                <span className="min-w-0 flex-1">
                  {t('Sesión')}
                  <span className="block text-xs font-medium text-slate-400">{t('Cerrar sesión o revisar tu cuenta.')}</span>
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
