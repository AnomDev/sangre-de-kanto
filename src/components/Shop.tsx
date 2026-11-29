import { useCallback, useMemo, useState } from 'react';
import { copiesOf } from '../game/deckbuilder.ts';
import type { DeckSelection } from '../game/deckbuilder.ts';
import { MAX_OWNED_COPIES } from '../game/collection.ts';
import { TRADE_CONFIG, buyPrice, sellClass, sellValue, suggestPayment, validateTrade } from '../game/trade.ts';
import type { TradeRequest, TradeResult } from '../game/trade.ts';
import type { Card } from '../game/types.ts';
import { WIDE_LAYOUT_QUERY, useMediaQuery } from '../hooks/useMediaQuery.ts';
import { CardTip } from './CardTip.tsx';
import { CardImage, isLegendary, tierOf, typeColor, typeStyle } from './cardArt.tsx';
import { TooltipLayer } from './TooltipLayer.tsx';

interface ShopProps {
  /** La Pokédex completa: se puede comprar cualquier carta de aquí. */
  readonly collection: readonly Card[];
  /** Copias que tienes de cada carta (número de Pokédex -> copias). */
  readonly owned: Readonly<Record<string, number>>;
  /** Tu mazo guardado (si lo hay y es válido): sus cartas se avisan al darlas. */
  readonly deck: DeckSelection | null;
  /** Hace el cambio y lo guarda; devuelve el resultado, con el motivo si no se pudo. */
  readonly onTrade: (request: TradeRequest) => TradeResult;
  readonly onClose: () => void;
  /** Carta elegida al abrir (para las pruebas y para volver con la compra a medias). */
  readonly initialTarget?: string | null;
  /** Oferta con la que se abre (para las pruebas). */
  readonly initialPay?: Readonly<Record<string, number>>;
}

type CostFilter = 'all' | '1' | '2' | '3';
type Notice = { readonly tone: 'ok' | 'error'; readonly text: string } | null;

const LOSS_PERCENT = Math.round((1 - TRADE_CONFIG.sellRate) * 100);

function Pawns({ cost }: { readonly cost: number }) {
  return (
    <span className="flex gap-[0.12rem]" data-cost={cost} title={`Coste: ${cost} ${cost === 1 ? 'peón' : 'peones'}`} aria-hidden="true">
      {Array.from({ length: cost }, (_, index) => (
        <span key={index} className="h-2 w-2 rounded-full bg-gradient-to-b from-amber-100 to-amber-400 ring-1 ring-amber-200/70" />
      ))}
    </span>
  );
}

const TAGS: Readonly<Record<number, { readonly text: string; readonly tone: string }>> = {
  0: { text: 'sobrante', tone: 'bg-emerald-500/20 text-emerald-300' },
  2: { text: 'rompe una pareja que evoluciona', tone: 'bg-amber-500/20 text-amber-300' },
  3: { text: 'está en tu mazo', tone: 'bg-red-500/20 text-red-300' },
};

/**
 * Tienda de trueque: eliges la carta que quieres (cuesta su valor en puntos) y ofreces cartas tuyas, que valen un {100 - pérdida} % de
 * su valor. No hay dinero ni se puede ganar valor dando vueltas. No deja quedarte sin cartas suficientes para armar un mazo.
 */
export function Shop({ collection, owned, deck, onTrade, onClose, initialTarget = null, initialPay = {} }: ShopProps) {
  const [target, setTarget] = useState<string | null>(initialTarget);
  const [pay, setPay] = useState<Readonly<Record<string, number>>>(initialPay);
  const [filter, setFilter] = useState<CostFilter>('all');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  /** En pantallas estrechas (móvil) el catálogo y la oferta no caben juntos: se ven de uno en uno con pestañas. */
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY, true);
  const [tab, setTab] = useState<'catalog' | 'offer'>(initialTarget === null ? 'catalog' : 'offer');

  const byId = useMemo(() => new Map(collection.map((card) => [card.id, card])), [collection]);
  const reserved = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const id of deck ?? []) counts[id] = copiesOf(deck ?? [], id);
    return counts;
  }, [deck]);
  const targetCard = target === null ? undefined : byId.get(target);
  const check = useMemo(() => (target === null ? null : validateTrade(owned, collection, { buyId: target, pay })), [owned, collection, target, pay]);
  const price = targetCard === undefined ? 0 : buyPrice(targetCard);
  const offered = check === null ? 0 : check.offered;
  const mine = useMemo(() => collection.filter((card) => (owned[card.id] ?? 0) > 0).length, [collection, owned]);
  const missing = useMemo(() => collection.filter((card) => (owned[card.id] ?? 0) === 0).length, [collection, owned]);

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return collection.filter((card) => (!onlyMissing || (owned[card.id] ?? 0) === 0) && (filter === 'all' || card.cost === Number(filter)) && (text === '' || card.name.toLowerCase().includes(text) || card.id === text || (card.primaryType !== undefined && typeStyle(card.primaryType).label.toLowerCase().includes(text))));
  }, [collection, owned, onlyMissing, filter, query]);

  const offerable = useMemo(() => {
    const rows = collection.filter((card) => card.id !== target && (owned[card.id] ?? 0) > 0);
    const klass = (card: Card): number => sellClass(card, owned[card.id] ?? 0, 0, reserved[card.id] ?? 0);
    return rows.sort((a, b) => klass(a) - klass(b) || sellValue(b) - sellValue(a) || a.name.localeCompare(b.name, 'es'));
  }, [collection, owned, target, reserved]);

  const deckBroken = useMemo(() => Object.entries(reserved).some(([id, used]) => (owned[id] ?? 0) - (pay[id] ?? 0) < used), [reserved, owned, pay]);

  const choose = (card: Card): void => {
    setNotice(null);
    setPay({});
    setTarget(card.id);
    setTab('offer');
  };
  const give = (card: Card, delta: number): void => {
    setNotice(null);
    const next = Math.min(owned[card.id] ?? 0, Math.max(0, (pay[card.id] ?? 0) + delta));
    const copy = { ...pay };
    if (next === 0) delete copy[card.id];
    else copy[card.id] = next;
    setPay(copy);
  };
  const suggest = (): void => {
    if (target === null) return;
    const proposal = suggestPayment(owned, collection, target, reserved);
    if (proposal === null) {
      setNotice({ tone: 'error', text: `Con tus cartas no llegas a ${price} puntos sin quedarte sin mazo. Consigue más cartas ganando partidas.` });
      return;
    }
    setNotice(null);
    setPay(proposal);
  };
  const confirm = (): void => {
    if (target === null) return;
    const result = onTrade({ buyId: target, pay });
    if (result.ok) {
      setNotice({ tone: 'ok', text: `¡Cambio hecho! Has conseguido ${result.bought.name} por ${result.offered} puntos de cartas.` });
      setTarget(null);
      setPay({});
    } else setNotice({ tone: 'error', text: result.message });
  };

  const resolveTip = useCallback((key: string) => {
    const card = key.startsWith('card:') ? byId.get(key.slice(5)) : undefined;
    return card === undefined ? null : <CardTip card={card} />;
  }, [byId]);

  const message = notice?.text ?? (check === null ? 'Elige la carta que quieres a la izquierda.' : check.ok ? 'Todo listo: confirma el cambio.' : check.message);
  const tone = notice !== null ? (notice.tone === 'ok' ? 'text-emerald-300' : 'text-amber-300') : check !== null && check.ok ? 'text-emerald-300' : 'text-slate-300';

  return (
    <main data-shop className="app-root app-bg flex w-full flex-col items-center gap-2 overflow-hidden px-2 py-2 text-slate-100 sm:px-4">
      <TooltipLayer resolve={resolveTip} suspendBoard={false} />
      <header className="flex w-full max-w-[1100px] shrink-0 flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-extrabold leading-tight tracking-tight sm:text-xl">Tienda de trueque</h1>
          <p className="line-clamp-2 text-[0.7rem] leading-tight text-slate-400 min-[820px]:line-clamp-none">
            Cambia cartas por la que te falta. Pagas su precio en puntos con tus cartas, que valen un {100 - LOSS_PERCENT} % de su valor (pierdes un <span data-shop-loss className="font-semibold text-amber-300">{LOSS_PERCENT} %</span> en cada cambio). Tienes {mine} de {collection.length} cartas.
          </p>
        </div>
        <button type="button" data-shop-close onClick={onClose} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          Volver
        </button>
      </header>

      <p role="status" data-shop-notice className={`w-full max-w-[1100px] shrink-0 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs ${tone}`}>{message}</p>

      {!wide && (
        <div role="tablist" aria-label="Vista de la tienda" className="flex w-full max-w-[1100px] shrink-0 gap-1.5">
          {([['catalog', 'Elegir carta'], ['offer', targetCard === undefined ? 'Mi oferta' : `Mi oferta: ${targetCard.name}`]] as const).map(([value, label]) => (
            <button key={value} type="button" role="tab" data-shop-tab={value} aria-selected={tab === value} onClick={() => setTab(value)} className={`min-w-0 flex-1 truncate rounded-lg border px-2 py-1.5 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${tab === value ? 'border-amber-400 bg-amber-900/40 text-amber-200' : 'border-slate-600 bg-slate-900 text-slate-300'}`}>
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="flex min-h-0 w-full max-w-[1100px] flex-1 flex-col gap-2 min-[820px]:flex-row">
        <section aria-label="Lo que quiero" className={`flex min-h-0 flex-1 flex-col gap-1.5 min-[820px]:flex-[3] ${!wide && tab !== 'catalog' ? 'hidden' : ''}`}>
          <h2 className="shrink-0 text-[0.7rem] font-semibold uppercase tracking-wider text-slate-300">Lo que quiero</h2>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <input type="search" data-shop-search value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre, número o tipo" aria-label="Buscar carta" className="min-w-0 flex-1 basis-full rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none min-[820px]:basis-0" />
            <button type="button" data-shop-missing aria-pressed={onlyMissing} onClick={() => setOnlyMissing((value) => !value)} className={`rounded-lg border px-2 py-1 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${onlyMissing ? 'border-amber-400 bg-amber-900/40 text-amber-200' : 'border-slate-600 bg-slate-900 text-slate-300 hover:border-slate-300'}`}>
              {onlyMissing ? `Solo las que me faltan (${missing})` : `Todas (${collection.length})`}
            </button>
            {(['all', '1', '2', '3'] as const).map((value) => (
              <button key={value} type="button" data-shop-filter={value} aria-pressed={filter === value} onClick={() => setFilter(value)} className={`rounded-lg border px-2 py-1 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${filter === value ? 'border-sky-400 bg-sky-900/50 text-sky-200' : 'border-slate-600 bg-slate-900 text-slate-300 hover:border-slate-300'}`}>
                {value === 'all' ? 'Todas' : `Coste ${value}`}
              </button>
            ))}
          </div>
          <div data-shop-catalog className="grid min-h-0 flex-1 content-start gap-1.5 overflow-y-auto pr-1 [grid-template-columns:repeat(auto-fill,minmax(6.2rem,1fr))]">
            {shown.map((card) => {
              const have = owned[card.id] ?? 0;
              const style = typeStyle(card.primaryType);
              const maxed = have >= MAX_OWNED_COPIES;
              const selected = target === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  data-shop-card={card.id}
                  data-tile
                  data-tier={tierOf(card)}
                  data-legendary={isLegendary(card) ? 'true' : undefined}
                  style={{ '--type-color': typeColor(card.primaryType) } as React.CSSProperties}
                  data-price={buyPrice(card)}
                  data-have={have}
                  data-selected={selected}
                  data-tip={`card:${card.id}`}
                  disabled={maxed}
                  onClick={() => choose(card)}
                  aria-pressed={selected}
                  aria-label={`${card.name}, coste ${card.cost}, poder ${card.power}. Cuesta ${buyPrice(card)} puntos. ${maxed ? `Ya tienes el máximo de copias (${MAX_OWNED_COPIES}).` : have === 0 ? 'No la tienes.' : `Tienes ${have} ${have === 1 ? 'copia' : 'copias'}.`}`}
                  className={`tile-frame relative flex flex-col gap-0.5 rounded-lg border-2 bg-slate-950 bg-gradient-to-b p-1 text-left ${style.tint} via-slate-900 to-slate-950 ${style.border} focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${selected ? 'ring-2 ring-amber-300' : ''} ${maxed ? 'cursor-not-allowed opacity-40 grayscale' : have === 0 ? 'hover:brightness-125' : 'opacity-90 hover:brightness-125'}`}
                >
                  <span className="flex items-center justify-between">
                    <Pawns cost={card.cost} />
                    <span className="text-sm font-black tabular-nums leading-none text-amber-300">{card.power}</span>
                  </span>
                  <span className="card-stage relative aspect-square w-full overflow-hidden rounded-md">
                    <CardImage key={card.id} card={card} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-2xl" />
                    {have > 0 && <span className="absolute left-0.5 top-0.5 rounded bg-slate-900/90 px-1 text-[0.55rem] font-bold leading-tight text-emerald-300">{have > 1 ? `Tienes ×${have}` : 'La tienes'}</span>}
                  </span>
                  <span className="truncate text-center text-[0.65rem] font-bold leading-tight">{card.name}</span>
                  <span data-shop-price className="rounded bg-amber-400 px-1 py-px text-center text-[0.65rem] font-extrabold leading-tight text-amber-950">{buyPrice(card)} pts</span>
                </button>
              );
            })}
            {shown.length === 0 && <p className="col-span-full rounded-lg border border-dashed border-slate-700 p-3 text-sm text-slate-400">Ninguna carta coincide con la búsqueda.</p>}
          </div>
        </section>

        <section aria-label="Lo que doy" className={`flex min-h-0 flex-1 flex-col gap-1.5 min-[820px]:flex-[2] ${!wide && tab !== 'offer' ? 'hidden' : ''}`}>
          <h2 className="shrink-0 text-[0.7rem] font-semibold uppercase tracking-wider text-slate-300">Lo que doy</h2>
          {targetCard === undefined ? (
            <p data-shop-empty className="rounded-lg border border-dashed border-slate-700 p-3 text-sm text-slate-400">Elige una carta para ver cuánto cuesta y con qué puedes pagarla.</p>
          ) : (
            <>
              <div data-shop-target={targetCard.id} className="flex shrink-0 items-center gap-2 rounded-lg border border-amber-400/60 bg-slate-900/80 p-1.5">
                <span className="relative h-10 w-10 shrink-0 rounded bg-black/30">
                  <CardImage key={targetCard.id} card={targetCard} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-lg" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-sm font-bold">{targetCard.name}</span>
                  <span className="text-[0.65rem] text-slate-400">Cuesta <span data-shop-target-price className="font-bold text-amber-300">{price} puntos</span></span>
                </span>
                <span className="text-right leading-tight">
                  <span className="block text-[0.6rem] uppercase tracking-wider text-slate-400">Ofreces</span>
                  <span data-shop-offered className={`text-lg font-black tabular-nums ${offered >= price ? 'text-emerald-300' : 'text-slate-100'}`}>{offered}<span className="text-xs font-semibold text-slate-400"> / {price}</span></span>
                </span>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button type="button" data-shop-suggest onClick={suggest} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                  Sugerir pago
                </button>
                <button type="button" data-shop-clear onClick={() => { setNotice(null); setPay({}); }} disabled={Object.keys(pay).length === 0} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40">
                  Vaciar
                </button>
                <button type="button" data-shop-confirm onClick={confirm} disabled={check === null || !check.ok} className="ml-auto rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-emerald-950 hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40">
                  Hacer el cambio
                </button>
              </div>
              {deckBroken && <p data-shop-deck-warning className="shrink-0 rounded-lg border border-amber-400/60 bg-amber-950/40 px-2 py-1 text-[0.7rem] text-amber-200">Das cartas de tu mazo guardado: tendrás que rehacerlo en «Mi mazo» (mientras tanto juegas con uno aleatorio).</p>}
              <ul data-shop-offer className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900/60 p-1.5">
                {offerable.length === 0 && <li className="p-2 text-xs text-slate-400">No tienes otras cartas que ofrecer.</li>}
                {offerable.map((card) => {
                  const have = owned[card.id] ?? 0;
                  const giving = pay[card.id] ?? 0;
                  const tag = TAGS[sellClass(card, have, giving, reserved[card.id] ?? 0)];
                  const style = typeStyle(card.primaryType);
                  return (
                    <li key={card.id} data-shop-give={card.id} data-give={giving} data-tip={`card:${card.id}`} className={`flex items-center gap-2 rounded-lg border bg-slate-950 px-1.5 py-1 ${style.border} ${giving > 0 ? 'ring-2 ring-emerald-400/70' : ''}`}>
                      <span className="relative h-8 w-8 shrink-0 rounded bg-black/30">
                        <CardImage key={card.id} card={card} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-sm" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="truncate text-xs font-bold">{card.name}</span>
                        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[0.6rem] text-slate-400">
                          <Pawns cost={card.cost} /> ×{have} · da <span data-shop-sell className="font-bold text-amber-300">{sellValue(card)}</span>
                          {tag !== undefined && <span data-shop-tag className={`rounded px-1 py-px text-[0.55rem] font-bold leading-none ${tag.tone}`}>{tag.text}</span>}
                        </span>
                      </span>
                      <button type="button" onClick={() => give(card, -1)} disabled={giving === 0} aria-label={`Dar una copia menos de ${card.name}`} className="h-6 w-6 rounded bg-slate-800 text-sm font-bold leading-none text-slate-200 hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-30">
                        −
                      </button>
                      <span data-shop-give-count className="w-4 text-center text-xs font-bold tabular-nums text-emerald-300">{giving}</span>
                      <button type="button" onClick={() => give(card, 1)} disabled={giving >= have || offered >= price} aria-label={`Dar una copia más de ${card.name}`} className="h-6 w-6 rounded bg-emerald-600 text-sm font-bold leading-none text-white hover:bg-emerald-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-30">
                        +
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
