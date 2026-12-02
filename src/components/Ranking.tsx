import { useCallback, useEffect, useState } from 'react';
import { ONLINE_TIMEOUT_MS, withTimeout } from '../online/connection.ts';
import { lazyProfile } from '../online/lazyProfile.ts';
import type { ProfileBackend } from '../online/lazyProfile.ts';
import { prepareLazy } from '../online/lazyCloud.ts';
import { rankProfiles, winRate } from '../online/profile.ts';
import type { RankRow } from '../online/profile.ts';
import { isPermissionDenied } from '../game/cloudSync.ts';
import { localeTag, t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';
import { PlayerKpis } from './PlayerKpis.tsx';
import { UserAvatar } from './UserAvatar.tsx';

/** Cuántos jugadores se enseñan. */
export const RANKING_LIMIT = 100;

interface RankingProps {
  /** Cuenta de quien mira (para marcar su fila); null si no hay sesión. */
  readonly uid: string | null;
  /** Nombre de entrenador de quien mira; null si aún no lo ha elegido (y entonces no aparece en la lista). */
  readonly myName: string | null;
  /** Cartas de la Pokédex completa, para enseñar «23 / 151». */
  readonly total: number;
  readonly onClose: () => void;
  /** Abre el diálogo para elegir nombre (solo si aún no hay). */
  readonly onChooseName?: (() => void) | undefined;
  readonly backend?: ProfileBackend;
  /** Filas con las que abrir (para las pruebas). */
  readonly initialRows?: readonly RankRow[];
}

type View = { readonly status: 'loading' } | { readonly status: 'error'; readonly message: string } | { readonly status: 'ready'; readonly rows: readonly RankRow[] };

const MEDALS: Readonly<Record<number, string>> = { 1: '🥇', 2: '🥈', 3: '🥉' };

/** Ranking de los mejores entrenadores según sus victorias: posición, nombre, victorias, empates, derrotas, Pokédex (cartas que ha tenido alguna vez) y euros gastados en trueques. */
export function Ranking({ uid, myName, total, onClose, onChooseName, backend = lazyProfile, initialRows }: RankingProps) {
  useBackHandler(true, onClose);
  const [view, setView] = useState<View>(initialRows === undefined ? { status: 'loading' } : { status: 'ready', rows: initialRows });
  const [selected, setSelected] = useState<RankRow | null>(null);
  const number = (value: number): string => value.toLocaleString(localeTag());
  const rate = (row: RankRow): string => {
    const value = winRate(row);
    return value === null ? '—' : `${value.toLocaleString(localeTag(), { minimumFractionDigits: 0, maximumFractionDigits: 1 })} %`;
  };

  const load = useCallback(async (): Promise<void> => {
    setView({ status: 'loading' });
    try {
      await prepareLazy();
      const raw = await withTimeout(backend.ranking(RANKING_LIMIT + 1), ONLINE_TIMEOUT_MS);
      setView({ status: 'ready', rows: rankProfiles(raw).slice(0, RANKING_LIMIT) });
    } catch (cause) {
      setView({
        status: 'error',
        message: isPermissionDenied(cause)
          ? t('Firebase no deja leer el ranking: faltan por publicar las reglas nuevas (database.rules.json) en Realtime Database > Reglas.')
          : t('No se pudo cargar el ranking. Comprueba tu conexión e inténtalo de nuevo.'),
      });
    }
  }, [backend]);

  useEffect(() => {
    if (initialRows === undefined) void load();
  }, [load, initialRows, myName]);

  const HEAD = 'px-1.5 py-1.5 text-right text-[0.65rem] font-bold uppercase tracking-wider text-slate-400';
  return (
    <main data-ranking className="app-root app-bg flex w-full flex-col items-center gap-2 overflow-hidden px-2 py-2 text-slate-100 sm:px-4">
      <header className="flex w-full max-w-[860px] shrink-0 flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-extrabold leading-tight tracking-tight sm:text-xl">{t('Ranking')}</h1>
          <p className="line-clamp-2 text-[0.7rem] leading-tight text-slate-400">{t('Los mejores entrenadores, ordenados por victorias.')}</p>
        </div>
        <button type="button" data-ranking-refresh onClick={() => void load()} disabled={view.status === 'loading'} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50">
          {t('Actualizar')}
        </button>
        <button type="button" data-ranking-close onClick={onClose} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          {t('Volver')}
        </button>
      </header>

      {uid !== null && myName === null && onChooseName !== undefined && (
        <p data-ranking-noname className="flex w-full max-w-[860px] shrink-0 flex-wrap items-center gap-2 rounded-lg border border-amber-400/60 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
          <span className="min-w-0 flex-1">{t('Todavía no tienes nombre de entrenador, así que no apareces en el ranking.')}</span>
          <button type="button" data-ranking-choose-name onClick={onChooseName} className="shrink-0 rounded-lg bg-amber-400 px-2.5 py-1 font-bold text-amber-950 hover:bg-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
            {t('Elegir nombre')}
          </button>
        </p>
      )}

      <section aria-label={t('Clasificación')} className="min-h-0 w-full max-w-[860px] flex-1 overflow-auto rounded-xl border border-slate-700 bg-slate-900/70">
        {view.status === 'loading' && <p data-ranking-loading role="status" className="animate-pulse p-4 text-sm text-slate-300">{t('Cargando el ranking…')}</p>}
        {view.status === 'error' && <p data-ranking-error role="alert" className="p-4 text-sm text-amber-300">{view.message}</p>}
        {view.status === 'ready' && view.rows.length === 0 && <p data-ranking-empty className="p-4 text-sm text-slate-300">{t('Todavía no hay nadie en el ranking. Elige tu nombre y juega para ser el primero.')}</p>}
        {view.status === 'ready' && view.rows.length > 0 && (
          <table data-ranking-table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-slate-900">
              <tr>
                <th scope="col" className={`${HEAD} w-10 text-center`}>{t('Pos.')}</th>
                <th scope="col" className={`${HEAD} text-left`}>{t('Entrenador')}</th>
                <th scope="col" className={HEAD} title={t('Victorias')}><span className="hidden sm:inline">{t('Victorias')}</span><span className="sm:hidden">{t('V')}</span></th>
                <th scope="col" className={HEAD} title={t('Empates')}><span className="hidden sm:inline">{t('Empates')}</span><span className="sm:hidden">{t('E')}</span></th>
                <th scope="col" className={HEAD} title={t('Derrotas')}><span className="hidden sm:inline">{t('Derrotas')}</span><span className="sm:hidden">{t('D')}</span></th>
                <th scope="col" className={HEAD} title={t('% de victorias')}><span className="hidden sm:inline">{t('% de victorias')}</span><span className="sm:hidden">{t('% V')}</span></th>
                <th scope="col" className={HEAD} title={t('Cartas que ha tenido alguna vez')}>{t('Pokédex')}</th>
              </tr>
            </thead>
            <tbody>
              {view.rows.map((row) => {
                const mine = uid !== null && row.uid === uid;
                return (
                  <tr key={row.uid} data-rank-row={row.position} data-rank-mine={mine ? 'true' : undefined} aria-current={mine ? 'true' : undefined} onClick={() => setSelected(row)} className={`cursor-pointer border-t border-slate-800 hover:bg-slate-800/60 ${mine ? 'bg-amber-900/30' : ''}`}>
                    <td className="px-1.5 py-1.5 text-center font-extrabold tabular-nums text-amber-300">{MEDALS[row.position] ?? row.position}</td>
                    <td data-rank-name className="max-w-[10rem] px-1.5 py-1.5">
                      <button type="button" data-rank-open aria-label={t('Ver estadísticas de {name}', { name: row.name })} className={`flex w-full items-center gap-1.5 rounded text-left font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${mine ? 'text-amber-200' : ''}`}>
                        <UserAvatar uid={row.uid} className="h-6 w-6" />
                        <span className="min-w-0 truncate">{row.name}</span>
                      </button>
                    </td>
                    <td data-rank-wins className="px-1.5 py-1.5 text-right font-bold tabular-nums text-emerald-300">{number(row.wins)}</td>
                    <td data-rank-draws className="px-1.5 py-1.5 text-right tabular-nums text-slate-300">{number(row.draws)}</td>
                    <td data-rank-losses className="px-1.5 py-1.5 text-right tabular-nums text-red-300">{number(row.losses)}</td>
                    <td data-rank-winrate className="whitespace-nowrap px-1.5 py-1.5 text-right font-bold tabular-nums text-amber-300">{rate(row)}</td>
                    <td data-rank-dex className="px-1.5 py-1.5 text-right tabular-nums">{number(row.dex)}<span className="text-slate-500"> / {number(total)}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <p className="w-full max-w-[860px] shrink-0 text-[0.65rem] leading-tight text-slate-500">
        {t('Salen los {limit} con más victorias. Cada jugador publica sus propias cifras desde su dispositivo. La Pokédex cuenta las cartas que has tenido alguna vez, aunque ya las hayas cambiado.', { limit: RANKING_LIMIT })}
        {' '}
        {t('El % de victorias es sobre todas las partidas jugadas. Toca un entrenador para ver sus estadísticas.')}
      </p>
      {selected !== null && <PlayerKpis row={selected} total={total} mine={uid !== null && selected.uid === uid} onClose={() => setSelected(null)} />}
    </main>
  );
}
