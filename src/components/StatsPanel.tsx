import { useMemo } from 'react';
import type { OwnedCounts } from '../game/drops.ts';
import { EMPTY_STATS, averagePoints, cardsPlayed, formatDate, mostUsed, percent, totalGames } from '../game/stats.ts';
import type { BestMatch, PlayerStats } from '../game/stats.ts';
import type { Card } from '../game/types.ts';
import { CardImage, isLegendary, tierOf, typeColor, typeStyle } from './cardArt.tsx';
import { localeTag, t } from '../i18n/index.ts';

interface StatsPanelProps {
  /** Estadísticas del jugador, o undefined si todavía no se ha registrado ninguna partida. */
  readonly stats: PlayerStats | undefined;
  /** Las cartas que tiene (número de Pokédex -> copias). */
  readonly owned: OwnedCounts;
  /** Las 151 cartas, para poner nombre e ilustración al Pokémon más usado. */
  readonly catalog: readonly Card[];
}

const fmt = (value: number): string => value.toLocaleString(localeTag());
const pct = (value: number | null): string => (value === null ? '—' : `${String(value).replace('.', ',')} %`);
const avg = (value: number | null): string => (value === null ? '—' : String(value).replace('.', ','));

interface KpiProps {
  readonly id: string;
  readonly icon: string;
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
  readonly tone?: 'win' | 'loss' | 'draw' | 'gold';
  /** Ocupa las dos columnas de la cuadrícula. */
  readonly wide?: boolean;
}

const TONE: Record<NonNullable<KpiProps['tone']>, string> = {
  win: 'text-emerald-300',
  loss: 'text-red-300',
  draw: 'text-slate-200',
  gold: 'text-amber-300',
};

function Kpi({ id, icon, label, value, hint, tone, wide = false }: KpiProps) {
  return (
    <div data-kpi={id} className={`kpi flex min-w-0 flex-col rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2 ${wide ? 'col-span-2' : ''}`}>
      <span className="flex items-start gap-1.5 text-[0.62rem] font-bold uppercase tracking-wider text-slate-400">
        <span aria-hidden="true">{icon}</span>
        <span className="min-w-0 leading-tight">{label}</span>
      </span>
      <span data-kpi-value className={`mt-0.5 truncate text-2xl font-black tabular-nums leading-tight ${tone === undefined ? 'text-slate-100' : TONE[tone]}`}>{value}</span>
      {hint !== undefined && hint !== '' && <span data-kpi-hint className="text-[0.68rem] leading-tight text-slate-400">{hint}</span>}
    </div>
  );
}

function bestText(match: BestMatch | null): { readonly value: string; readonly hint: string } {
  if (match === null) return { value: '—', hint: t('Aún no hay ninguna') };
  const date = formatDate(match.at);
  return { value: `${match.mine} – ${match.rival}`, hint: t('{margin} de diferencia{v2}{v3}', { margin: match.margin, v2: date === '' ? '' : ` · ${date}`, v3: match.mode === 'online' ? t(' · online') : '' }) };
}

function SectionTitle({ children }: { readonly children: string }) {
  return <h3 className="mt-3 mb-1.5 text-[0.7rem] font-extrabold uppercase tracking-widest text-sky-300">{children}</h3>;
}

/** Texto de la racha actual: lo que significa el número y qué hacer si es cero. */
export function currentStreakHint(streak: number): string {
  if (streak <= 0) return t('Gana la próxima para empezar una');
  return t('{v1} · un empate no la rompe', { v1: streak === 1 ? t('victoria seguida') : t('victorias seguidas') });
}

/** Texto del récord de racha: avisa cuando la racha actual lo está igualando. */
export function bestStreakHint(streak: number, best: number): string {
  if (best <= 0) return t('Aún no has ganado ninguna partida');
  return streak >= best ? t('¡La estás igualando ahora!') : t('{v1} · tu récord', { v1: best === 1 ? t('victoria seguida') : t('victorias seguidas') });
}

/**
 * Panel de estadísticas de la cuenta: partidas, resultados, rachas, partidas destacadas, cartas más usadas, apuestas y colección. Todo sale de
 * `PlayerStats` (que se guarda en la nube con la colección) y de las copias que tienes; no calcula nada que no se pueda comprobar con esos datos.
 */
export function StatsPanel({ stats, owned, catalog }: StatsPanelProps) {
  const data = stats ?? EMPTY_STATS;
  const games = totalGames(data);
  const byId = useMemo(() => new Map(catalog.map((card) => [card.id, card])), [catalog]);
  const top = useMemo(() => mostUsed(data, 3), [data]);
  const collection = useMemo(() => {
    const ids = Object.keys(owned).filter((id) => (owned[id] ?? 0) > 0);
    const copies = ids.reduce((sum, id) => sum + (owned[id] ?? 0), 0);
    const legendary = catalog.filter((card) => isLegendary(card) && (owned[card.id] ?? 0) > 0).length;
    const gold = catalog.filter((card) => tierOf(card) === 3 && (owned[card.id] ?? 0) > 0).length;
    const duplicates = ids.filter((id) => (owned[id] ?? 0) > 1).length;
    return { distinct: ids.length, copies, legendary, gold, duplicates };
  }, [owned, catalog]);

  const win = bestText(data.biggestWin);
  const loss = bestText(data.biggestLoss);
  const first = top[0];
  const favourite = first === undefined ? undefined : byId.get(first.id);
  const totalLegendary = catalog.filter((card) => isLegendary(card)).length;

  return (
    <section data-stats aria-label={t('Estadísticas')} className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900/80 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-extrabold tracking-tight">{t('Tus estadísticas')}</h2>
        {games > 0 && <span data-stats-since className="truncate text-[0.68rem] text-slate-400">{t('desde el {v1}', { v1: formatDate(data.since) })}</span>}
      </div>

      {games === 0 ? (
        <p data-stats-empty className="mt-2 rounded-lg border border-dashed border-slate-600 bg-slate-950/60 px-3 py-3 text-sm text-slate-300">
          {t('Aún no hay partidas registradas. Juega una partida (contra la IA o en línea) y aquí aparecerán tus resultados, tus rachas y tus Pokémon favoritos.')}
        </p>
      ) : (
        <>
          <SectionTitle>{t('Resultados')}</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            <Kpi id="games" icon="🎮" label={t('Partidas jugadas')} value={fmt(games)} hint={data.last > 0 ? t('última: {date}', { date: formatDate(data.last) }) : ''} />
            <Kpi id="winrate" icon="📈" label={t('% de victorias')} value={pct(percent(data.wins, games))} tone="gold" hint={t('{wins} de {games}', { wins: fmt(data.wins), games: fmt(games) })} />
            <Kpi id="wins" icon="🏆" label={t('Victorias')} value={fmt(data.wins)} tone="win" />
            <Kpi id="losses" icon="💥" label={t('Derrotas')} value={fmt(data.losses)} tone="loss" />
            <Kpi id="draws" icon="🤝" label={t('Empates')} value={fmt(data.draws)} tone="draw" wide hint={t('{v1} de las partidas', { v1: pct(percent(data.draws, games)) })} />
          </div>

          <SectionTitle>{t('Rachas')}</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            <Kpi id="streak" icon="🔥" label={t('Racha actual de victorias')} value={fmt(data.streak)} hint={currentStreakHint(data.streak)} tone="gold" />
            <Kpi id="best-streak" icon="🏅" label={t('Mayor racha de victorias conseguida')} value={fmt(data.bestStreak)} hint={bestStreakHint(data.streak, data.bestStreak)} tone="gold" />
          </div>

          <SectionTitle>{t('Partidas destacadas')}</SectionTitle>
          <div className="grid grid-cols-1 gap-2">
            <Kpi id="biggest-win" icon="🥇" label={t('Victoria más abultada')} value={win.value} hint={win.hint} tone="win" />
            <Kpi id="biggest-loss" icon="🥀" label={t('Derrota más abultada')} value={loss.value} hint={loss.hint} tone="loss" />
          </div>

          <SectionTitle>{t('Tus cartas')}</SectionTitle>
          {favourite !== undefined && first !== undefined ? (
            <div
              data-kpi="favourite"
              data-tier={tierOf(favourite)}
              data-legendary={isLegendary(favourite) ? 'true' : undefined}
              style={{ '--type-color': typeColor(favourite.primaryType) } as React.CSSProperties}
              className={`tile-frame flex items-center gap-3 rounded-xl border-2 bg-slate-950 bg-gradient-to-b p-2 ${typeStyle(favourite.primaryType).tint} via-slate-900 to-slate-950 ${typeStyle(favourite.primaryType).border}`}
            >
              <span className="card-stage relative h-16 w-16 shrink-0 overflow-hidden rounded-lg">
                <CardImage key={favourite.id} card={favourite} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-3xl" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[0.62rem] font-bold uppercase tracking-wider text-slate-400"><span aria-hidden="true">⭐ </span>{t('Pokémon más utilizado')}</span>
                <span data-kpi-value className="block truncate text-xl font-black leading-tight">{favourite.name}</span>
                <span className="block text-[0.7rem] text-slate-300">{fmt(first.uses)} {first.uses === 1 ? t('vez jugado') : t('veces jugado')}</span>
              </span>
            </div>
          ) : (
            <Kpi id="favourite" icon="⭐" label={t('Pokémon más utilizado')} value="—" hint={t('Aún no has jugado ninguna carta')} />
          )}
          {top.length > 1 && (
            <ol data-kpi="podium" className="mt-2 grid grid-cols-2 gap-2">
              {top.slice(1).map((entry, index) => {
                const card = byId.get(entry.id);
                return (
                  <li key={entry.id} className="flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/70 px-2 py-1.5">
                    <span aria-hidden="true" className="text-lg">{index === 0 ? '🥈' : '🥉'}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{card === undefined ? t('Pokémon {id}', { id: entry.id }) : card.name}</span>
                      <span className="block text-[0.68rem] text-slate-400">{fmt(entry.uses)} {entry.uses === 1 ? t('vez') : t('veces')}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Kpi id="cards-played" icon="🃏" label={t('Cartas jugadas')} value={fmt(cardsPlayed(data))} hint={t('{v1} Pokémon distintos', { v1: fmt(Object.keys(data.cardUse).length) })} />
            <Kpi id="evolutions" icon="✨" label={t('Evoluciones')} value={fmt(data.evolutions)} hint={games > 0 ? t('{v1} por partida', { v1: avg(averagePoints(data.evolutions, games)) }) : ''} />
          </div>

          <SectionTitle>{t('Puntos')}</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            <Kpi id="points-for" icon="➕" label={t('Puntos a favor')} value={fmt(data.pointsFor)} hint={t('{v1} por partida', { v1: avg(averagePoints(data.pointsFor, games)) })} tone="win" />
            <Kpi id="points-against" icon="➖" label={t('Puntos en contra')} value={fmt(data.pointsAgainst)} hint={t('{v1} por partida', { v1: avg(averagePoints(data.pointsAgainst, games)) })} tone="loss" />
          </div>

          <SectionTitle>{t('Modalidades')}</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            <Kpi id="ai" icon="🤖" label={t('Contra la IA')} value={fmt(data.aiGames)} hint={data.aiGames > 0 ? t('{v1} victorias · {v2}', { v1: fmt(data.aiWins), v2: pct(percent(data.aiWins, data.aiGames)) }) : t('Sin partidas')} />
            <Kpi id="online" icon="🌐" label={t('En línea')} value={fmt(data.onlineGames)} hint={data.onlineGames > 0 ? t('{v1} victorias · {v2}', { v1: fmt(data.onlineWins), v2: pct(percent(data.onlineWins, data.onlineGames)) }) : t('Sin partidas')} />
          </div>

          {(data.betsWon > 0 || data.betsLost > 0) && (
            <>
              <SectionTitle>{t('Apuestas')}</SectionTitle>
              <div className="grid grid-cols-2 gap-2">
                <Kpi id="bets-won" icon="💰" label={t('Apuestas ganadas')} value={fmt(data.betsWon)} tone="win" hint={`${fmt(data.betCardsWon)} ${data.betCardsWon === 1 ? t('carta ganada') : t('cartas ganadas')}`} />
                <Kpi id="bets-lost" icon="💸" label={t('Apuestas perdidas')} value={fmt(data.betsLost)} tone="loss" hint={`${fmt(data.betCardsLost)} ${data.betCardsLost === 1 ? t('carta perdida') : t('cartas perdidas')}`} />
              </div>
            </>
          )}
        </>
      )}

      <SectionTitle>{t('Colección')}</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        <Kpi id="collection" icon="📚" label={t('Cartas distintas')} value={`${fmt(collection.distinct)} / ${fmt(catalog.length)}`} hint={t('{pct} completado', { pct: pct(percent(collection.distinct, catalog.length)) })} tone="gold" />
        <Kpi id="copies" icon="🗂️" label={t('Copias en total')} value={fmt(collection.copies)} hint={t('{n} repetidas', { n: fmt(collection.duplicates) })} />
        <Kpi id="gold" icon="👑" label={t('Cartas de oro')} value={fmt(collection.gold)} hint={t('las de coste 3')} />
        <Kpi id="legendary" icon="🌈" label={t('Legendarios')} value={`${fmt(collection.legendary)} / ${fmt(totalLegendary)}`} hint={t('legendarios y singulares')} />
      </div>
      {games > 0 && <p className="mt-3 text-[0.65rem] leading-snug text-slate-500">{t('Las estadísticas se guardan con tu cuenta y empiezan a contar desde tu primera partida registrada.')}</p>}
    </section>
  );
}
