import { useEffect, useState } from 'react';
import { localeTag, t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';
import { formatLastSeen } from '../online/friendsModel.ts';
import type { Presence } from '../online/friendsModel.ts';
import { gamesPlayed, winRate } from '../online/profile.ts';
import type { PublicProfile } from '../online/profile.ts';
import { UserAvatar } from './UserAvatar.tsx';

interface PlayerKpisProps {
  /** Cifras públicas del entrenador; `position` solo viene si se abre desde el ranking. */
  readonly row: PublicProfile & { readonly uid: string; readonly position?: number };
  /** Cartas de la Pokédex completa, para enseñar «23 / 493». */
  readonly total: number;
  /** Es la fila de quien está mirando. */
  readonly mine: boolean;
  /** Solo desde la lista de amigos: si está conectado y cuándo fue la última vez. */
  readonly presence?: Presence | null;
  readonly onClose: () => void;
}

interface KpiProps {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly tone?: 'win' | 'loss' | 'draw' | 'gold' | 'sky';
  readonly hint?: string;
}

const TONE: Readonly<Record<NonNullable<KpiProps['tone']>, string>> = {
  win: 'text-emerald-300',
  loss: 'text-red-300',
  draw: 'text-slate-200',
  gold: 'text-amber-300',
  sky: 'text-sky-200',
};

function Kpi({ id, label, value, tone, hint }: KpiProps) {
  return (
    <div data-player-kpi={id} className="flex min-w-0 flex-col rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2">
      <span className="text-[0.62rem] font-bold uppercase leading-tight tracking-wider text-slate-400">{label}</span>
      <span data-player-kpi-value className={`mt-0.5 truncate text-2xl font-black tabular-nums leading-tight ${tone === undefined ? 'text-slate-100' : TONE[tone]}`}>{value}</span>
      {hint !== undefined && hint !== '' && <span className="text-[0.68rem] leading-tight text-slate-400">{hint}</span>}
    </div>
  );
}

/**
 * Las cifras públicas de un entrenador del ranking: partidas, victorias, empates, derrotas, porcentaje de victorias y Pokédex. Son las únicas que
 * publica cada jugador; el resto de sus estadísticas (rachas, Pokémon favoritos...) solo las puede leer él.
 */
export function PlayerKpis({ row, total, mine, presence, onClose }: PlayerKpisProps) {
  const [zoom, setZoom] = useState<{ readonly src: string; readonly name: string } | null>(null);
  useBackHandler(true, onClose);
  useBackHandler(zoom !== null, () => setZoom(null));
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      if (zoom !== null) setZoom(null);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, zoom]);
  const number = (value: number): string => value.toLocaleString(localeTag());
  const games = gamesPlayed(row);
  const rate = winRate(row);
  const rateText = rate === null ? '—' : `${rate.toLocaleString(localeTag(), { minimumFractionDigits: 0, maximumFractionDigits: 1 })} %`;
  return (
    <div data-player-kpis role="dialog" aria-modal="true" aria-label={t('Estadísticas de {name}', { name: row.name })} onClick={onClose} className="fixed inset-0 z-40 flex items-center justify-center overflow-auto bg-black/70 p-4">
      <div onClick={(event) => event.stopPropagation()} className="w-full max-w-sm rounded-2xl border border-slate-600 bg-slate-900 p-4 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar uid={row.uid} name={row.name} onOpen={(src, name) => setZoom({ src, name })} className="h-14 w-14 ring-2 ring-slate-600" />
            <div className="min-w-0">
              <h2 data-player-name className="truncate text-lg font-extrabold">
                {row.name}
                {mine && <span className="ml-1.5 text-xs font-bold text-amber-300">{t('(tú)')}</span>}
              </h2>
              {row.position !== undefined && <p className="text-xs text-slate-400">{t('Puesto n.º {position} del ranking', { position: row.position })}</p>}
              {presence !== undefined && (
                <p data-player-presence={presence?.online === true ? 'online' : 'offline'} className="flex items-center gap-1.5 text-xs text-slate-400">
                  <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${presence?.online === true ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                  {presence?.online === true ? (
                    <span className="text-emerald-300">{t('Conectado')}</span>
                  ) : (
                    <span data-last-seen className="text-[0.68rem]">{presence?.at != null ? t('Últ. conexión: {date}', { date: formatLastSeen(presence.at) }) : t('Últ. conexión: sin datos')}</span>
                  )}
                </p>
              )}
            </div>
          </div>
          <button type="button" data-player-kpis-close onClick={onClose} aria-label={t('Cerrar')} className="shrink-0 rounded px-2 text-xl font-bold leading-none text-slate-300 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
            ×
          </button>
        </div>

        {games === 0 ? (
          <p data-player-kpis-empty className="mt-3 rounded-lg border border-dashed border-slate-600 bg-slate-950/60 px-3 py-3 text-sm text-slate-300">{t('Todavía no tiene partidas registradas.')}</p>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Kpi id="games" label={t('Partidas jugadas')} value={number(games)} />
            <Kpi id="winrate" label={t('% de victorias')} value={rateText} tone="gold" hint={t('{wins} de {games}', { wins: number(row.wins), games: number(games) })} />
            <Kpi id="wins" label={t('Victorias')} value={number(row.wins)} tone="win" />
            <Kpi id="losses" label={t('Derrotas')} value={number(row.losses)} tone="loss" />
            <Kpi id="draws" label={t('Empates')} value={number(row.draws)} tone="draw" />
          </div>
        )}
        <div className="mt-2">
          <Kpi id="dex" label={t('Pokédex')} value={`${number(row.dex)} / ${number(total)}`} tone="sky" hint={t('Cartas que ha tenido alguna vez')} />
        </div>
        <p className="mt-3 text-[0.68rem] leading-tight text-slate-500">{t('Solo se ven las cifras que cada jugador publica en el ranking; el resto de sus estadísticas son privadas.')}</p>
      </div>
      {zoom !== null && (
        <div data-avatar-zoom-view role="dialog" aria-modal="true" aria-label={t('Foto de {name}', { name: zoom.name })} onClick={(event) => { event.stopPropagation(); setZoom(null); }} className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/85 p-4">
          <img src={zoom.src} alt={zoom.name} draggable={false} className="aspect-square w-[min(88vw,88vh,28rem)] rounded-full border-4 border-slate-500 object-cover shadow-2xl" />
        </div>
      )}
    </div>
  );
}
