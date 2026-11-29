import { useMemo } from 'react';
import type { OwnedCounts } from '../game/drops.ts';
import { EMPTY_STATS, averagePoints, cardsPlayed, formatDate, mostUsed, percent, totalGames } from '../game/stats.ts';
import type { BestMatch, PlayerStats } from '../game/stats.ts';
import type { Card } from '../game/types.ts';
import { CardImage, isLegendary, tierOf, typeColor, typeStyle } from './cardArt.tsx';

interface StatsPanelProps {
  /** Estadísticas del jugador, o undefined si todavía no se ha registrado ninguna partida. */
  readonly stats: PlayerStats | undefined;
  /** Las cartas que tiene (número de Pokédex -> copias). */
  readonly owned: OwnedCounts;
  /** Las 151 cartas, para poner nombre e ilustración al Pokémon más usado. */
  readonly catalog: readonly Card[];
}

const fmt = (value: number): string => value.toLocaleString('es-ES');
const pct = (value: number | null): string => (value === null ? '—' : `${String(value).replace('.', ',')} %`);
const avg = (value: number | null): string => (value === null ? '—' : String(value).replace('.', ','));

interface KpiProps {
  readonly id: string;
  readonly icon: string;
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
  readonly tone?: 'win' | 'loss' | 'draw' | 'gold';
}

const TONE: Record<NonNullable<KpiProps['tone']>, string> = {
  win: 'text-emerald-300',
  loss: 'text-red-300',
  draw: 'text-slate-200',
  gold: 'text-amber-300',
};

function Kpi({ id, icon, label, value, hint, tone }: KpiProps) {
  return (
    <div data-kpi={id} className="kpi flex min-w-0 flex-col rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2">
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
  if (match === null) return { value: '—', hint: 'Aún no hay ninguna' };
  const date = formatDate(match.at);
  return { value: `${match.mine} – ${match.rival}`, hint: `${match.margin} de diferencia${date === '' ? '' : ` · ${date}`}${match.mode === 'online' ? ' · online' : ''}` };
}

function SectionTitle({ children }: { readonly children: string }) {
  return <h3 className="mt-3 mb-1.5 text-[0.7rem] font-extrabold uppercase tracking-widest text-sky-300">{children}</h3>;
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
    <section data-stats aria-label="Estadísticas" className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900/80 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-extrabold tracking-tight">Tus estadísticas</h2>
        {games > 0 && <span data-stats-since className="truncate text-[0.68rem] text-slate-400">desde el {formatDate(data.since)}</span>}
      </div>

      {games === 0 ? (
        <p data-stats-empty className="mt-2 rounded-lg border border-dashed border-slate-600 bg-slate-950/60 px-3 py-3 text-sm text-slate-300">
          Aún no hay partidas registradas. Juega una partida (contra la IA o en línea) y aquí aparecerán tus resultados, tus rachas y tus Pokémon favoritos.
        </p>
      ) : (
        <>
          <SectionTitle>Resultados</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            <Kpi id="games" icon="🎮" label="Partidas jugadas" value={fmt(games)} hint={data.last > 0 ? `última: ${formatDate(data.last)}` : ''} />
            <Kpi id="winrate" icon="📈" label="% de victorias" value={pct(percent(data.wins, games))} tone="gold" hint={`${fmt(data.wins)} de ${fmt(games)}`} />
            <Kpi id="wins" icon="🏆" label="Victorias" value={fmt(data.wins)} tone="win" />
            <Kpi id="losses" icon="💥" label="Derrotas" value={fmt(data.losses)} tone="loss" />
            <Kpi id="draws" icon="🤝" label="Empates" value={fmt(data.draws)} tone="draw" />
            <Kpi id="streak" icon="🔥" label="Racha de victorias" value={fmt(data.streak)} hint={`mejor racha: ${fmt(data.bestStreak)}`} tone="gold" />
          </div>

          <SectionTitle>Partidas destacadas</SectionTitle>
          <div className="grid grid-cols-1 gap-2">
            <Kpi id="biggest-win" icon="🥇" label="Victoria más abultada" value={win.value} hint={win.hint} tone="win" />
            <Kpi id="biggest-loss" icon="🥀" label="Derrota más abultada" value={loss.value} hint={loss.hint} tone="loss" />
          </div>

          <SectionTitle>Tus cartas</SectionTitle>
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
                <span className="block text-[0.62rem] font-bold uppercase tracking-wider text-slate-400"><span aria-hidden="true">⭐ </span>Pokémon más utilizado</span>
                <span data-kpi-value className="block truncate text-xl font-black leading-tight">{favourite.name}</span>
                <span className="block text-[0.7rem] text-slate-300">{fmt(first.uses)} {first.uses === 1 ? 'vez jugado' : 'veces jugado'}</span>
              </span>
            </div>
          ) : (
            <Kpi id="favourite" icon="⭐" label="Pokémon más utilizado" value="—" hint="Aún no has jugado ninguna carta" />
          )}
          {top.length > 1 && (
            <ol data-kpi="podium" className="mt-2 grid grid-cols-2 gap-2">
              {top.slice(1).map((entry, index) => {
                const card = byId.get(entry.id);
                return (
                  <li key={entry.id} className="flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/70 px-2 py-1.5">
                    <span aria-hidden="true" className="text-lg">{index === 0 ? '🥈' : '🥉'}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{card === undefined ? `Pokémon ${entry.id}` : card.name}</span>
                      <span className="block text-[0.68rem] text-slate-400">{fmt(entry.uses)} {entry.uses === 1 ? 'vez' : 'veces'}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Kpi id="cards-played" icon="🃏" label="Cartas jugadas" value={fmt(cardsPlayed(data))} hint={`${fmt(Object.keys(data.cardUse).length)} Pokémon distintos`} />
            <Kpi id="evolutions" icon="✨" label="Evoluciones" value={fmt(data.evolutions)} hint={games > 0 ? `${avg(averagePoints(data.evolutions, games))} por partida` : ''} />
          </div>

          <SectionTitle>Puntos</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            <Kpi id="points-for" icon="➕" label="Puntos a favor" value={fmt(data.pointsFor)} hint={`${avg(averagePoints(data.pointsFor, games))} por partida`} tone="win" />
            <Kpi id="points-against" icon="➖" label="Puntos en contra" value={fmt(data.pointsAgainst)} hint={`${avg(averagePoints(data.pointsAgainst, games))} por partida`} tone="loss" />
          </div>

          <SectionTitle>Modalidades</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            <Kpi id="ai" icon="🤖" label="Contra la IA" value={fmt(data.aiGames)} hint={data.aiGames > 0 ? `${fmt(data.aiWins)} victorias · ${pct(percent(data.aiWins, data.aiGames))}` : 'Sin partidas'} />
            <Kpi id="online" icon="🌐" label="En línea" value={fmt(data.onlineGames)} hint={data.onlineGames > 0 ? `${fmt(data.onlineWins)} victorias · ${pct(percent(data.onlineWins, data.onlineGames))}` : 'Sin partidas'} />
          </div>

          {(data.betsWon > 0 || data.betsLost > 0) && (
            <>
              <SectionTitle>Apuestas</SectionTitle>
              <div className="grid grid-cols-2 gap-2">
                <Kpi id="bets-won" icon="💰" label="Apuestas ganadas" value={fmt(data.betsWon)} tone="win" hint={`${fmt(data.betCardsWon)} ${data.betCardsWon === 1 ? 'carta ganada' : 'cartas ganadas'}`} />
                <Kpi id="bets-lost" icon="💸" label="Apuestas perdidas" value={fmt(data.betsLost)} tone="loss" hint={`${fmt(data.betCardsLost)} ${data.betCardsLost === 1 ? 'carta perdida' : 'cartas perdidas'}`} />
              </div>
            </>
          )}
        </>
      )}

      <SectionTitle>Colección</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        <Kpi id="collection" icon="📚" label="Cartas distintas" value={`${fmt(collection.distinct)} / ${fmt(catalog.length)}`} hint={`${pct(percent(collection.distinct, catalog.length))} completado`} tone="gold" />
        <Kpi id="copies" icon="🗂️" label="Copias en total" value={fmt(collection.copies)} hint={`${fmt(collection.duplicates)} repetidas`} />
        <Kpi id="gold" icon="👑" label="Cartas de oro" value={fmt(collection.gold)} hint="las de coste 3" />
        <Kpi id="legendary" icon="🌈" label="Legendarios" value={`${fmt(collection.legendary)} / ${fmt(totalLegendary)}`} hint="aves, Mewtwo y Mew" />
      </div>
      {games > 0 && <p className="mt-3 text-[0.65rem] leading-snug text-slate-500">Las estadísticas se guardan con tu cuenta y empiezan a contar desde tu primera partida registrada.</p>}
    </section>
  );
}
