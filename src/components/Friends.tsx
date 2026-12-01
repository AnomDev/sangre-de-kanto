import { useState } from 'react';
import type { FormEvent } from 'react';
import type { FriendAction, FriendsApi, InviteView } from '../hooks/useFriends.ts';
import { t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';
import { NAME_MAX } from '../online/profile.ts';
import { FriendKpis } from './FriendKpis.tsx';
import { inviteBetText } from './InviteToast.tsx';
import { UserAvatar } from './UserAvatar.tsx';

interface FriendsProps {
  readonly friends: FriendsApi;
  readonly onClose: () => void;
  /** Acepta una invitación: lleva al lobby y entra en la sala. */
  readonly onAcceptInvite: (invite: InviteView) => void;
  /** Cartas de la Pokédex completa, para el detalle de un amigo. */
  readonly total: number;
}

const BUTTON = 'shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-50';
const OUTLINE = `${BUTTON} border border-slate-600 bg-slate-950 text-slate-200 hover:border-slate-300`;
const SECTION = 'w-full max-w-md rounded-xl border border-slate-700 bg-slate-900/80 p-3';

/** Pantalla de amigos: añadir por nombre de entrenador, contestar solicitudes, ver las invitaciones a partida y quitar amigos. */
export function Friends({ friends, onClose, onAcceptInvite, total }: FriendsProps) {
  useBackHandler(true, onClose);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<FriendAction | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [detailUid, setDetailUid] = useState<string | null>(null);
  const detail = friends.friends.find((friend) => friend.uid === detailUid) ?? null;

  const act = async (job: () => Promise<FriendAction>): Promise<void> => {
    setBusy(true);
    const outcome = await job();
    setBusy(false);
    setResult(outcome.ok && outcome.message === undefined ? null : outcome);
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (name.trim() === '' || busy) return;
    void act(async () => {
      const outcome = await friends.sendRequest(name);
      if (outcome.ok) setName('');
      return outcome;
    });
  };

  return (
    <main data-friends className="app-root app-bg flex w-full flex-col items-center gap-3 overflow-auto px-4 py-5 text-slate-100">
      <header className="flex w-full max-w-md items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-extrabold tracking-tight">{t('Amigos')}</h1>
          <p className="text-xs text-slate-400">{t('Añade a otros entrenadores y invítalos a una partida. Si tienen el juego abierto, les saltará un aviso.')}</p>
        </div>
        <button type="button" data-friends-close onClick={onClose} className="shrink-0 rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          {t('Volver')}
        </button>
      </header>

      {friends.status === 'error' && friends.error !== null && <p data-friends-error role="alert" className="w-full max-w-md rounded-lg border border-red-400/60 bg-red-950/50 px-3 py-2 text-sm text-red-200">{friends.error}</p>}
      {friends.status === 'loading' && <p data-friends-loading role="status" className="animate-pulse text-sm text-slate-300">{t('Cargando tus amigos…')}</p>}
      {friends.status === 'off' && <p data-friends-off role="status" className="w-full max-w-md rounded-lg border border-amber-400/60 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">{t('Para usar los amigos necesitas iniciar sesión y elegir tu nombre de entrenador.')}</p>}

      <form onSubmit={submit} className={SECTION}>
        <label htmlFor="friend-name" className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('Añadir un amigo')}</label>
        <div className="mt-1 flex gap-2">
          <input
            id="friend-name"
            data-friend-name
            value={name}
            maxLength={NAME_MAX + 4}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t('Nombre de entrenador')}
            disabled={busy}
            onChange={(event) => {
              setName(event.target.value);
              setResult(null);
            }}
            className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          />
          <button type="submit" data-friend-send disabled={busy || name.trim() === '' || friends.status !== 'ready'} className="shrink-0 rounded-lg bg-sky-500 px-3 py-2 text-sm font-bold text-sky-950 hover:bg-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-50">
            {t('Enviar solicitud')}
          </button>
        </div>
        {result !== null && result.message !== undefined && <p data-friend-result role="status" className={`mt-2 text-xs ${result.ok ? 'text-emerald-300' : 'text-amber-300'}`}>{result.message}</p>}
      </form>

      {friends.invites.length > 0 && (
        <section data-friend-invites className={SECTION}>
          <h2 className="text-sm font-bold">{t('Invitaciones a una partida')}</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {friends.invites.map((invite) => (
              <li key={invite.uid} data-friend-invite={invite.uid} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5">
                <UserAvatar uid={invite.uid} className="h-9 w-9" />
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-sm font-bold">{invite.name}</span>
                  <span className="text-[0.7rem] text-slate-400">{inviteBetText(invite.bet)}</span>
                </span>
                <button type="button" data-invite-accept disabled={busy} onClick={() => onAcceptInvite(invite)} className={`${BUTTON} bg-sky-500 text-sky-950 hover:bg-sky-400`}>{t('Aceptar')}</button>
                <button type="button" data-invite-decline disabled={busy} onClick={() => friends.dismissInvite(invite.uid)} className={OUTLINE}>{t('Rechazar')}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {friends.requests.length > 0 && (
        <section data-friend-requests className={SECTION}>
          <h2 className="text-sm font-bold">{t('Solicitudes de amistad')}</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {friends.requests.map((request) => (
              <li key={request.uid} data-friend-request={request.uid} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5">
                <UserAvatar uid={request.uid} className="h-9 w-9" />
                <span className="min-w-0 flex-1 truncate text-sm font-bold">{request.name}</span>
                <button type="button" data-request-accept disabled={busy} onClick={() => void act(() => friends.accept(request.uid))} className={`${BUTTON} bg-emerald-500 text-emerald-950 hover:bg-emerald-400`}>{t('Aceptar')}</button>
                <button type="button" data-request-decline disabled={busy} onClick={() => void act(() => friends.decline(request.uid))} className={OUTLINE}>{t('Rechazar')}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section data-friend-list className={SECTION}>
        <h2 className="text-sm font-bold">{t('Mis amigos')}</h2>
        {friends.friends.length === 0 ? (
          <p data-no-friends className="mt-1 text-xs text-slate-400">{t('Todavía no tienes amigos. Escribe arriba el nombre de un entrenador para pedirle la amistad.')}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1.5">
            {friends.friends.map((friend) => (
              <li key={friend.uid} data-friend={friend.uid} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5">
                <button type="button" data-friend-open aria-label={t('Ver estadísticas de {name}', { name: friend.name })} onClick={() => setDetailUid(friend.uid)} className="flex min-w-0 flex-1 items-center gap-2 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                  <span className="relative shrink-0">
                    <UserAvatar uid={friend.uid} className="h-9 w-9" />
                    <span
                      data-friend-status={friend.presence?.online === true ? 'online' : 'offline'}
                      role="img"
                      aria-label={friend.presence?.online === true ? t('Conectado') : t('Desconectado')}
                      className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-slate-950 ${friend.presence?.online === true ? 'bg-emerald-400' : 'bg-slate-500'}`}
                    />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-bold">{friend.name}</span>
                </button>
                {confirming === friend.uid ? (
                  <>
                    <button type="button" data-friend-remove-yes disabled={busy} onClick={() => { setConfirming(null); void act(() => friends.remove(friend.uid)); }} className={`${BUTTON} bg-red-500 text-white hover:bg-red-400`}>{t('Sí, quitar')}</button>
                    <button type="button" data-friend-remove-no onClick={() => setConfirming(null)} className={OUTLINE}>{t('Cancelar')}</button>
                  </>
                ) : (
                  <button type="button" data-friend-remove disabled={busy} onClick={() => setConfirming(friend.uid)} className={OUTLINE}>{t('Quitar')}</button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[0.7rem] text-slate-500">{t('Para invitar a un amigo, crea una sala en el modo multijugador: mientras esperas rival verás el botón Invitar junto a cada amigo.')}</p>
      </section>
      {detail !== null && <FriendKpis friend={detail} total={total} onClose={() => setDetailUid(null)} />}
    </main>
  );
}
