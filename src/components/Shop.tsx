import { useCallback, useMemo, useState } from 'react';
import { copiesOf } from '../game/deckbuilder.ts';
import type { DeckSelection } from '../game/deckbuilder.ts';
import { MAX_OWNED_COPIES } from '../game/collection.ts';
import { TRADE_CONFIG, basketPrice, buyPrice, euros, offeredValue, sellClass, sellValue, suggestPayment, validateTrade } from '../game/trade.ts';
import type { Basket, TradeRequest, TradeResult } from '../game/trade.ts';
import type { Card } from '../game/types.ts';
import { WIDE_LAYOUT_QUERY, useMediaQuery } from '../hooks/useMediaQuery.ts';
import { CardTip } from './CardTip.tsx';
import { AdvancedPanel, AdvancedToggle, FilterRow, NO_ADVANCED, advancedCount, matchesAdvanced, typeOptionsOf } from './CardFilters.tsx';
import type { AdvancedFilters } from './CardFilters.tsx';
import { CardImage, isLegendary, tierOf, typeColor, typeStyle } from './cardArt.tsx';
import { TooltipLayer } from './TooltipLayer.tsx';
import { t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';

interface ShopProps {
  /** La Pokédex completa: se puede comprar cualquier carta de aquí. */
  readonly collection: readonly Card[];
  /** Copias que tienes de cada carta (número de Pokédex -> copias). */
  readonly owned: Readonly<Record<string, number>>;
  /** Dinero (euros) del monedero: se puede gastar para pagar parte o todo el precio. */
  readonly coins?: number;
  /** Tu mazo guardado (si lo hay y es válido): sus cartas se avisan al darlas. */
  readonly deck: DeckSelection | null;
  /** Hace el cambio y lo guarda; devuelve el resultado, con el motivo si no se pudo. */
  readonly onTrade: (request: TradeRequest) => TradeResult;
  readonly onClose: () => void;
  /** Cartas que se compran al abrir, con sus copias (para las pruebas y para volver con la compra a medias). */
  readonly initialBasket?: Readonly<Record<string, number>>;
  /** Una sola carta elegida al abrir (forma antigua de `initialBasket`). */
  readonly initialTarget?: string | null;
  /** Oferta con la que se abre (para las pruebas). */
  readonly initialPay?: Readonly<Record<string, number>>;
}

type CostFilter = 'all' | '1' | '2' | '3';
type Notice = { readonly tone: 'ok' | 'error'; readonly text: string } | null;

const LOSS_PERCENT = Math.round((1 - TRADE_CONFIG.sellRate) * 100);

function Pawns({ cost }: { readonly cost: number }) {
  return (
    <span className="flex gap-[0.12rem]" data-cost={cost} title={t('Coste: {cost} {v2}', { cost: cost, v2: cost === 1 ? t('Pokéball') : t('Pokéballs') })} aria-hidden="true">
      {Array.from({ length: cost }, (_, index) => (
        <span key={index} className="h-2 w-2 rounded-full bg-gradient-to-b from-amber-100 to-amber-400 ring-1 ring-amber-200/70" />
      ))}
    </span>
  );
}

const TAGS: Readonly<Record<number, { readonly text: string; readonly tone: string }>> = {
  0: { get text() { return t('sobrante'); }, tone: 'bg-emerald-500/20 text-emerald-300' },
  2: { get text() { return t('rompe una pareja que evoluciona'); }, tone: 'bg-amber-500/20 text-amber-300' },
  3: { get text() { return t('está en tu mazo'); }, tone: 'bg-red-500/20 text-red-300' },
};

/**
 * El Rastro: eliges las cartas que quieres (cada una cuesta su valor en euros; puedes elegir varias y varias copias de la misma) y las pagas con cartas tuyas,
 * que valen un {100 - pérdida} % de su valor, y/o con el dinero del monedero (1 € = 1 €). Así, si tu carta vale mucho más que la que buscas, aprovechas el resto comprando
 * más cartas en el mismo cambio. No se puede ganar valor dando vueltas. No deja quedarte sin cartas suficientes para armar un mazo.
 */
export function Shop({ collection, owned, coins = 0, deck, onTrade, onClose, initialBasket, initialTarget = null, initialPay = {} }: ShopProps) {
  useBackHandler(true, onClose);
  const [basket, setBasket] = useState<Basket>(() => initialBasket ?? (initialTarget === null ? {} : { [initialTarget]: 1 }));
  const [pay, setPay] = useState<Readonly<Record<string, number>>>(initialPay);
  const [filter, setFilter] = useState<CostFilter>('all');
  const [useMoney, setUseMoney] = useState(true);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advanced, setAdvanced] = useState<AdvancedFilters>(NO_ADVANCED);
  /** El precio de la carta más cara de la tienda: tope por defecto del filtro de precio. */
  const topPrice = useMemo(() => collection.reduce((top, card) => Math.max(top, buyPrice(card)), 0), [collection]);
  const [priceMin, setPriceMin] = useState(0);
  const [priceMax, setPriceMax] = useState<number | null>(null);
  const upper = priceMax ?? topPrice;
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  /** En pantallas estrechas (móvil) el catálogo y la oferta no caben juntos: se ven de uno en uno con pestañas. */
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY, true);
  const [tab, setTab] = useState<'catalog' | 'offer'>(Object.keys(basket).length === 0 ? 'catalog' : 'offer');

  const byId = useMemo(() => new Map(collection.map((card) => [card.id, card])), [collection]);
  const reserved = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const id of deck ?? []) counts[id] = copiesOf(deck ?? [], id);
    return counts;
  }, [deck]);
  /** Las cartas que se compran, en el orden de la Pokédex, con sus copias. */
  const lines = useMemo(() => collection.filter((card) => (basket[card.id] ?? 0) > 0).map((card) => ({ card, count: basket[card.id] })), [collection, basket]);
  const copiesInBasket = lines.reduce((total, line) => total + line.count, 0);
  const price = basketPrice(basket, collection);
  /** El dinero que se gasta: lo que las cartas ofrecidas no cubren (hasta lo que haya en el monedero), si se quiere usar. Nunca sobra un euro. */
  const coinsUsed = useMoney ? Math.min(coins, Math.max(0, price - offeredValue(pay, collection))) : 0;
  const check = useMemo(() => (lines.length === 0 ? null : validateTrade(owned, collection, { buy: basket, pay, coins: coinsUsed }, coins)), [owned, collection, lines, basket, pay, coinsUsed, coins]);
  const offered = check === null ? 0 : check.offered;
  const surplus = check !== null && check.ok ? offered + coinsUsed - price : 0;
  const mine = useMemo(() => collection.filter((card) => (owned[card.id] ?? 0) > 0).length, [collection, owned]);
  const missing = useMemo(() => collection.filter((card) => (owned[card.id] ?? 0) === 0).length, [collection, owned]);

  const typeOptions = useMemo(() => typeOptionsOf(collection), [collection]);
  const priceActive = priceMin > 0 || upper < topPrice;
  const advancedActive = advancedCount(advanced) + (priceActive ? 1 : 0);
  const clearAdvanced = (): void => {
    setAdvanced(NO_ADVANCED);
    setPriceMin(0);
    setPriceMax(null);
  };
  const readPrice = (raw: string, fallback: number): number => {
    if (raw.trim() === '') return fallback;
    const value = Math.round(Number(raw));
    return Number.isFinite(value) ? Math.min(topPrice, Math.max(0, value)) : fallback;
  };

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    const low = Math.min(priceMin, upper);
    const high = Math.max(priceMin, upper);
    return collection.filter((card) => {
      if (onlyMissing && (owned[card.id] ?? 0) > 0) return false;
      if (filter !== 'all' && card.cost !== Number(filter)) return false;
      if (!matchesAdvanced(card, advanced)) return false;
      const price = buyPrice(card);
      if (price < low || price > high) return false;
      return text === '' || card.name.toLowerCase().includes(text) || card.id === text || (card.primaryType !== undefined && typeStyle(card.primaryType).label.toLowerCase().includes(text));
    });
  }, [collection, owned, onlyMissing, filter, query, advanced, priceMin, upper]);

  const offerable = useMemo(() => {
    const rows = collection.filter((card) => (basket[card.id] ?? 0) === 0 && (owned[card.id] ?? 0) > 0);
    const klass = (card: Card): number => sellClass(card, owned[card.id] ?? 0, 0, reserved[card.id] ?? 0);
    return rows.sort((a, b) => klass(a) - klass(b) || sellValue(b) - sellValue(a) || a.name.localeCompare(b.name, 'es'));
  }, [collection, owned, basket, reserved]);

  const deckBroken = useMemo(() => Object.entries(reserved).some(([id, used]) => (owned[id] ?? 0) - (pay[id] ?? 0) < used), [reserved, owned, pay]);

  /** Cambia las copias que se compran de una carta (0 la quita de la compra). Una carta que se compra ya no se puede dar como pago. */
  const buy = (card: Card, delta: number): void => {
    const next = Math.min(MAX_OWNED_COPIES - (owned[card.id] ?? 0), Math.max(0, (basket[card.id] ?? 0) + delta));
    if (next === (basket[card.id] ?? 0)) return;
    setNotice(null);
    const copy = { ...basket };
    if (next === 0) delete copy[card.id];
    else copy[card.id] = next;
    setBasket(copy);
    if (pay[card.id] !== undefined) {
      const rest = { ...pay };
      delete rest[card.id];
      setPay(rest);
    }
  };
  const clearBasket = (): void => {
    setNotice(null);
    setBasket({});
    setPay({});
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
    if (lines.length === 0) return;
    const proposal = suggestPayment(owned, collection, basket, reserved, useMoney ? Math.min(coins, price) : 0);
    if (proposal === null) {
      setNotice({ tone: 'error', text: t('Con tus cartas no llegas a {v1} sin quedarte sin mazo. Consigue más cartas ganando partidas o compra menos cartas.', { v1: euros(price - (useMoney ? Math.min(coins, price) : 0)) }) });
      return;
    }
    setNotice(null);
    setPay(proposal);
  };
  const confirm = (): void => {
    if (lines.length === 0) return;
    const result = onTrade({ buy: basket, pay, ...(coinsUsed > 0 ? { coins: coinsUsed } : {}) });
    if (result.ok) {
      const names = result.items.map((item) => (item.count > 1 ? `${item.card.name} ×${item.count}` : item.card.name)).join(', ');
      const text = result.coins === 0
        ? t('¡Cambio hecho! Has conseguido {names} por {v2} en cartas.', { names: names, v2: euros(result.offered) })
        : result.offered === 0
          ? t('¡Compra hecha! Has conseguido {names} pagando {v3} de tu dinero.', { names: names, v3: euros(result.coins) })
          : t('¡Cambio hecho! Has conseguido {names} por {v2} en cartas y {v3} de tu dinero.', { names: names, v2: euros(result.offered), v3: euros(result.coins) });
      setNotice({ tone: 'ok', text });
      setBasket({});
      setPay({});
    } else setNotice({ tone: 'error', text: result.message });
  };

  const resolveTip = useCallback((key: string) => {
    const card = key.startsWith('card:') ? byId.get(key.slice(5)) : undefined;
    return card === undefined ? null : <CardTip card={card} />;
  }, [byId]);

  const message = notice?.text ?? (check === null ? '' : check.ok ? (surplus > 0 ? t('Todo listo, pero te sobran {v1}: añade otra carta a la compra para aprovecharlos, o confirma el cambio.', { v1: euros(surplus) }) : t('Todo listo: confirma el cambio.')) : check.message);
  const tone = notice !== null ? (notice.tone === 'ok' ? 'text-emerald-300' : 'text-amber-300') : check !== null && check.ok ? (surplus > 0 ? 'text-amber-300' : 'text-emerald-300') : 'text-slate-300';

  return (
    <main data-shop className="app-root app-bg flex w-full flex-col items-center gap-2 overflow-hidden px-2 py-2 text-slate-100 sm:px-4">
      <TooltipLayer resolve={resolveTip} suspendBoard={false} />
      <header className="flex w-full max-w-[1100px] shrink-0 flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-extrabold leading-tight tracking-tight sm:text-xl">{t('El Rastro')}</h1>
          <p className="line-clamp-2 text-[0.7rem] leading-tight text-slate-400 min-[820px]:line-clamp-none">
            {t('Cambia cartas por las que te faltan. Pagas su precio en euros con tus cartas, que valen un {v1} % de su valor (pierdes un', { v1: 100 - LOSS_PERCENT })}{' '}<span data-shop-loss className="font-semibold text-amber-300">{LOSS_PERCENT} %</span>{' '}{t('en cada cambio). Puedes elegir varias cartas, y varias copias de la misma, para aprovechar el valor de una carta cara. Tienes {mine} de {length} cartas.', { mine: mine, length: collection.length })}
          </p>
        </div>
        <span data-shop-wallet={coins} title={t('Dinero que te dan las partidas contra la IA')} className="shrink-0 rounded-lg border border-amber-400/60 bg-amber-950/40 px-2.5 py-1 text-xs font-bold text-amber-200">
          <span aria-hidden="true">💰</span> {t('Tu dinero: {coins} €', { coins: coins })}
        </span>
        <button type="button" data-shop-close onClick={onClose} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          {t('Volver')}
        </button>
      </header>

      {message !== '' && <p role="status" data-shop-notice className={`w-full max-w-[1100px] shrink-0 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs ${tone}`}>{message}</p>}

      {!wide && (
        <div role="tablist" aria-label={t('Vista de la tienda')} className="flex w-full max-w-[1100px] shrink-0 gap-1.5">
          {([['catalog', t('Elegir cartas')], ['offer', lines.length === 0 ? t('Mi oferta') : t('Mi oferta: {copiesInBasket} {v2} · {v3}', { copiesInBasket: copiesInBasket, v2: copiesInBasket === 1 ? t('carta') : t('cartas'), v3: euros(price) })]] as const).map(([value, label]) => (
            <button key={value} type="button" role="tab" data-shop-tab={value} aria-selected={tab === value} onClick={() => setTab(value)} className={`min-w-0 flex-1 truncate rounded-lg border px-2 py-1.5 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${tab === value ? 'border-amber-400 bg-amber-900/40 text-amber-200' : 'border-slate-600 bg-slate-900 text-slate-300'}`}>
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="flex min-h-0 w-full max-w-[1100px] flex-1 flex-col gap-2 min-[820px]:flex-row">
        <section aria-label={t('Lo que quiero')} className={`flex min-h-0 flex-1 flex-col gap-1.5 min-[820px]:flex-[3] ${!wide && tab !== 'catalog' ? 'hidden' : ''}`}>
          <h2 className="shrink-0 text-[0.7rem] font-semibold uppercase tracking-wider text-slate-300">{t('Lo que quiero')}</h2>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <input type="search" data-shop-search value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('Buscar por nombre, número o tipo')} aria-label={t('Buscar carta')} className="min-w-0 flex-1 basis-full rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none min-[820px]:basis-0" />
            <button type="button" data-shop-missing aria-pressed={onlyMissing} onClick={() => setOnlyMissing((value) => !value)} className={`rounded-lg border px-2 py-1 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${onlyMissing ? 'border-amber-400 bg-amber-900/40 text-amber-200' : 'border-slate-600 bg-slate-900 text-slate-300 hover:border-slate-300'}`}>
              {onlyMissing ? t('Solo las que me faltan ({missing})', { missing: missing }) : t('Todas ({length})', { length: collection.length })}
            </button>
            {(['all', '1', '2', '3'] as const).map((value) => (
              <button key={value} type="button" data-shop-filter={value} aria-pressed={filter === value} onClick={() => setFilter(value)} className={`rounded-lg border px-2 py-1 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${filter === value ? 'border-sky-400 bg-sky-900/50 text-sky-200' : 'border-slate-600 bg-slate-900 text-slate-300 hover:border-slate-300'}`}>
                {value === 'all' ? t('Todas') : t('Coste {value}', { value: value })}
              </button>
            ))}
            <AdvancedToggle prefix="shop" open={advancedOpen} active={advancedActive} onToggle={() => setAdvancedOpen((open) => !open)} />
          </div>
          {advancedOpen && (
            <AdvancedPanel prefix="shop" filters={advanced} typeOptions={typeOptions} onChange={setAdvanced} active={advancedActive} onClear={clearAdvanced}>
              <FilterRow label={t('Precio')}>
                <label className="flex items-center gap-1 text-xs text-slate-300">
                  {t('Mín')}
                  <input type="number" inputMode="numeric" min={0} max={topPrice} step={1} data-shop-price-min value={priceMin} onChange={(event) => setPriceMin(readPrice(event.target.value, 0))} aria-label={t('Precio mínimo en euros')} className="w-16 rounded-lg border border-slate-600 bg-slate-900 px-2 py-1 text-xs tabular-nums text-slate-100 focus:border-sky-400 focus:outline-none" />
                </label>
                <label className="flex items-center gap-1 text-xs text-slate-300">
                  {t('Máx')}
                  <input type="number" inputMode="numeric" min={0} max={topPrice} step={1} data-shop-price-max value={upper} onChange={(event) => setPriceMax(readPrice(event.target.value, topPrice))} aria-label={t('Precio máximo en euros')} className="w-16 rounded-lg border border-slate-600 bg-slate-900 px-2 py-1 text-xs tabular-nums text-slate-100 focus:border-sky-400 focus:outline-none" />
                </label>
                <span className="text-xs text-slate-400">€</span>
              </FilterRow>
            </AdvancedPanel>
          )}
          <div data-shop-catalog className="grid min-h-0 flex-1 content-start gap-1.5 overflow-y-auto pr-1 [grid-template-columns:repeat(auto-fill,minmax(6.2rem,1fr))]">
            {shown.map((card) => {
              const have = owned[card.id] ?? 0;
              const style = typeStyle(card.primaryType);
              const maxed = have + (basket[card.id] ?? 0) >= MAX_OWNED_COPIES;
              const selected = (basket[card.id] ?? 0) > 0;
              const inBasket = basket[card.id] ?? 0;
              return (
                <div key={card.id} className="relative">
                <button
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
                  data-tip-tap
                  disabled={maxed}
                  onClick={() => buy(card, 1)}
                  aria-pressed={selected}
                  aria-label={t('{name}, coste {cost}, poder {power}. Cuesta {v4} euros. {v5}{v6} Pulsa para añadir una copia a la compra.', { name: card.name, cost: card.cost, power: card.power, v4: buyPrice(card), v5: inBasket > 0 ? t('En tu compra: {inBasket}. ', { inBasket: inBasket }) : '', v6: maxed ? t('No caben más copias (máximo {MAX_OWNED_COPIES}).', { MAX_OWNED_COPIES: MAX_OWNED_COPIES }) : have === 0 ? t('No la tienes.') : t('Tienes {have} {v2}.', { have: have, v2: have === 1 ? t('copia') : t('copias') }) })}
                  className={`tile-frame relative flex w-full flex-col gap-0.5 rounded-lg border-2 bg-slate-950 bg-gradient-to-b p-1 text-left ${style.tint} via-slate-900 to-slate-950 ${style.border} focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${selected ? 'ring-2 ring-amber-300' : ''} ${maxed ? 'cursor-not-allowed opacity-40 grayscale' : have === 0 ? 'hover:brightness-125' : 'opacity-90 hover:brightness-125'}`}
                >
                  <span className="flex items-center justify-between">
                    <Pawns cost={card.cost} />
                    <span className="text-sm font-black tabular-nums leading-none text-amber-300">{card.power}</span>
                  </span>
                  <span className="card-stage relative aspect-square w-full overflow-hidden rounded-md">
                    <CardImage key={card.id} card={card} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-2xl" />
                    {have > 0 && <span className="absolute left-0.5 top-0.5 rounded bg-slate-900/90 px-1 text-[0.55rem] font-bold leading-tight text-emerald-300">{have > 1 ? t('Tienes ×{have}', { have: have }) : t('La tienes')}</span>}
                    {inBasket > 0 && <span data-shop-in-basket={inBasket} className="absolute right-0.5 top-0.5 rounded bg-amber-400 px-1 text-[0.6rem] font-black leading-tight text-amber-950">×{inBasket}</span>}
                  </span>
                  <span className="truncate text-center text-[0.65rem] font-bold leading-tight">{card.name}</span>
                  <span data-shop-price className="rounded bg-amber-400 px-1 py-px text-center text-[0.65rem] font-extrabold leading-tight text-amber-950">{euros(buyPrice(card))}</span>
                </button>
                {inBasket > 0 && (
                  <button type="button" data-shop-remove={card.id} onClick={() => buy(card, -1)} aria-label={t('Comprar una copia menos de {name}', { name: card.name })} className="absolute bottom-[2.6rem] right-1.5 flex h-7 w-7 items-center justify-center rounded-full border border-amber-950/40 bg-slate-900/95 text-base font-black leading-none text-amber-200 shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                    −
                  </button>
                )}
                </div>
              );
            })}
            {shown.length === 0 && <p className="col-span-full rounded-lg border border-dashed border-slate-700 p-3 text-sm text-slate-400">{t('Ninguna carta coincide con la búsqueda.')}</p>}
          </div>
        </section>

        <section aria-label={t('Lo que doy')} className={`flex min-h-0 flex-1 flex-col gap-1.5 min-[820px]:flex-[2] ${!wide && tab !== 'offer' ? 'hidden' : ''}`}>
          <h2 className="shrink-0 text-[0.7rem] font-semibold uppercase tracking-wider text-slate-300">{t('Lo que doy')}</h2>
          {lines.length === 0 ? (
            <p data-shop-empty className="rounded-lg border border-dashed border-slate-700 p-3 text-sm text-slate-400">{t('Elige una o varias cartas para ver cuánto cuestan y con qué puedes pagarlas. Pulsa una carta varias veces para comprar varias copias.')}</p>
          ) : (
            <>
              <ul data-shop-basket aria-label={t('Cartas que compras')} className="flex max-h-[34%] shrink-0 flex-col gap-1 overflow-y-auto rounded-lg border border-amber-400/60 bg-slate-900/80 p-1.5">
                {lines.map(({ card, count }) => (
                  <li key={card.id} data-shop-target={card.id} data-buy={count} data-tip={`card:${card.id}`} className="flex items-center gap-2">
                    <span className="relative h-9 w-9 shrink-0 rounded bg-black/30">
                      <CardImage key={card.id} card={card} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-lg" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="truncate text-sm font-bold">{card.name}</span>
                      <span className="text-[0.65rem] text-slate-400">{t('Cuesta')}{' '}<span data-shop-target-price className="font-bold text-amber-300">{euros(buyPrice(card) * count)}</span>{count > 1 && <span>{' '}{t('({v1} cada una)', { v1: euros(buyPrice(card)) })}</span>}</span>
                    </span>
                    <button type="button" onClick={() => buy(card, -1)} aria-label={t('Comprar una copia menos de {name}', { name: card.name })} className="hit-compact h-6 w-6 rounded bg-slate-800 text-sm font-bold leading-none text-slate-200 hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                      −
                    </button>
                    <span data-shop-buy-count className="w-4 text-center text-xs font-bold tabular-nums text-amber-300">{count}</span>
                    <button type="button" onClick={() => buy(card, 1)} disabled={(owned[card.id] ?? 0) + count >= MAX_OWNED_COPIES} aria-label={t('Comprar una copia más de {name}', { name: card.name })} className="hit-compact h-6 w-6 rounded bg-amber-500 text-sm font-bold leading-none text-amber-950 hover:bg-amber-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-30">
                      +
                    </button>
                  </li>
                ))}
              </ul>
              <div data-shop-summary className="flex shrink-0 items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1">
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-[0.6rem] uppercase tracking-wider text-slate-400">{t('Total de la compra ({copiesInBasket} {v2})', { copiesInBasket: copiesInBasket, v2: copiesInBasket === 1 ? t('carta') : t('cartas') })}</span>
                  <span data-shop-total className="text-sm font-bold text-amber-300">{euros(price)}</span>
                </span>
                <span className="text-right leading-tight">
                  <span className="block text-[0.6rem] uppercase tracking-wider text-slate-400">{t('Ofreces')}</span>
                  <span data-shop-offered className={`text-lg font-black tabular-nums ${offered + coinsUsed >= price ? 'text-emerald-300' : 'text-slate-100'}`}>{offered + coinsUsed}<span className="text-xs font-semibold text-slate-400"> / {price}</span></span>
                  {coinsUsed > 0 && <span data-shop-coins-used={coinsUsed} className="block text-[0.6rem] font-semibold text-amber-300">{t('incluye {v1} de tu dinero', { v1: euros(coinsUsed) })}</span>}
                </span>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {coins > 0 && (
                  <button type="button" role="switch" aria-checked={useMoney} data-shop-use-money onClick={() => { setNotice(null); setUseMoney((value) => !value); }} className={`rounded-lg border px-2.5 py-1 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${useMoney ? 'border-amber-400 bg-amber-900/40 text-amber-200' : 'border-slate-600 bg-slate-900 text-slate-200 hover:border-slate-300'}`}>
                    <span aria-hidden="true">💰</span> {useMoney ? t('Usando mi dinero') : t('Usar mi dinero')}
                  </button>
                )}
                <button type="button" data-shop-suggest onClick={suggest} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                  {t('Sugerir pago')}
                </button>
                <button type="button" data-shop-clear onClick={() => { setNotice(null); setPay({}); }} disabled={Object.keys(pay).length === 0} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40">
                  {t('Vaciar')}
                </button>
                <button type="button" data-shop-clear-basket onClick={clearBasket} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                  {t('Quitar compra')}
                </button>
                <button type="button" data-shop-confirm onClick={confirm} disabled={check === null || !check.ok} className="ml-auto rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-emerald-950 hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40">
                  {t('Hacer el cambio')}
                </button>
              </div>
              {deckBroken && <p data-shop-deck-warning className="shrink-0 rounded-lg border border-amber-400/60 bg-amber-950/40 px-2 py-1 text-[0.7rem] text-amber-200">{t('Das cartas de tu mazo en uso: tendrás que rehacerlo en «Mazos» (mientras tanto juegas con uno aleatorio).')}</p>}
              <ul data-shop-offer className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900/60 p-1.5">
                {offerable.length === 0 && <li className="p-2 text-xs text-slate-400">{t('No tienes otras cartas que ofrecer.')}</li>}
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
                          <Pawns cost={card.cost} />{' '}{t('×{have} · da', { have: have })}{' '}<span data-shop-sell className="font-bold text-amber-300">{sellValue(card)}</span>
                          {tag !== undefined && <span data-shop-tag className={`rounded px-1 py-px text-[0.55rem] font-bold leading-none ${tag.tone}`}>{tag.text}</span>}
                        </span>
                      </span>
                      <button type="button" onClick={() => give(card, -1)} disabled={giving === 0} aria-label={t('Dar una copia menos de {name}', { name: card.name })} className="h-6 w-6 rounded bg-slate-800 text-sm font-bold leading-none text-slate-200 hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-30">
                        −
                      </button>
                      <span data-shop-give-count className="w-4 text-center text-xs font-bold tabular-nums text-emerald-300">{giving}</span>
                      <button type="button" onClick={() => give(card, 1)} disabled={giving >= have || offered >= price} aria-label={t('Dar una copia más de {name}', { name: card.name })} className="h-6 w-6 rounded bg-emerald-600 text-sm font-bold leading-none text-white hover:bg-emerald-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-30">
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
