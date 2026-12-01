import { useEffect, useState } from 'react';
import { ONLINE_TIMEOUT_MS, withTimeout } from '../online/connection.ts';
import { lazyProfile } from '../online/lazyProfile.ts';
import type { ProfileBackend } from '../online/lazyProfile.ts';
import { prepareLazy } from '../online/lazyCloud.ts';
import { parseProfile } from '../online/profile.ts';
import type { PublicProfile } from '../online/profile.ts';
import type { FriendView } from '../hooks/useFriends.ts';
import { t } from '../i18n/index.ts';
import { PlayerKpis } from './PlayerKpis.tsx';

interface FriendKpisProps {
  readonly friend: FriendView;
  readonly total: number;
  readonly onClose: () => void;
  readonly backend?: ProfileBackend;
}

type State = { readonly status: 'loading' } | { readonly status: 'error' } | { readonly status: 'ready'; readonly profile: PublicProfile };

/** Vista detalle de un amigo: las mismas cifras p\u00fablicas que en el ranking, m\u00e1s si est\u00e1 conectado y su \u00faltima conexi\u00f3n. */
export function FriendKpis({ friend, total, onClose, backend = lazyProfile }: FriendKpisProps) {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    prepareLazy()
      .then(() => withTimeout(backend.read(friend.uid), ONLINE_TIMEOUT_MS))
      .then((raw) => {
        if (cancelled) return;
        const profile = parseProfile(raw);
        setState(profile === null ? { status: 'error' } : { status: 'ready', profile });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [friend.uid, backend]);

  if (state.status === 'ready') return <PlayerKpis row={{ ...state.profile, uid: friend.uid }} total={total} mine={false} presence={friend.presence ?? null} onClose={onClose} />;
  return (
    <div data-player-kpis role="dialog" aria-modal="true" aria-label={friend.name} onClick={onClose} className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <p role={state.status === 'error' ? 'alert' : 'status'} onClick={(event) => event.stopPropagation()} className={`rounded-xl border border-slate-600 bg-slate-900 px-4 py-3 text-sm ${state.status === 'error' ? 'text-amber-300' : 'animate-pulse text-slate-300'}`}>
        {state.status === 'error' ? t('No se pudieron cargar las estad\u00edsticas de {name}.', { name: friend.name }) : t('Cargando estad\u00edsticas\u2026')}
      </p>
    </div>
  );
}
