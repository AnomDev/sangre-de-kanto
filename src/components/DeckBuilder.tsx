import { useCallback, useMemo, useState } from 'react';
import { DECK_COMPOSITION, DECK_SIZE } from '../game/pokemonCards.ts';
import { MAX_COPIES, addCard, autoComplete, canAdd, copiesOf, curveOf, removeCard, validateDeck } from '../game/deckbuilder.ts';
import type { DeckSelection, OwnedLimits } from '../game/deckbuilder.ts';
import { WIDE_LAYOUT_QUERY, useMediaQuery } from '../hooks/useMediaQuery.ts';
import type { Card } from '../game/types.ts';
import { abilityBadge } from './abilityText.ts';
import { CardTip } from './CardTip.tsx';
import { CardImage, isLegendary, tierOf, typeColor, typeStyle } from './cardArt.tsx';
import { PatternGrid } from './PatternGrid.tsx';
import { TooltipLayer } from './TooltipLayer.tsx';
import { t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';

interface DeckBuilderProps {
  /** La Pokédex completa: las cartas que no tienes se ven bloqueadas para que sepas qué te falta. */
  readonly collection: readonly Card[];
  /** Copias que tienes de cada carta (número de Pokédex -> copias). Solo se pueden meter en el mazo las que tienes. */
  readonly owned: OwnedLimits;
  /** Abre el constructor mostrando también las cartas que no tienes (por defecto solo las tuyas). */
  readonly showAllAtStart?: boolean;
  /** Mazo con el que se abre el constructor (el guardado, o vacío). */
  readonly initial: DeckSelection;
  /** Se pulsó «Jugar con este mazo»: el mazo ya está completo y es válido. */
  readonly onPlay: (selection: DeckSelection) => void;
  /** Olvida el mazo guardado y vuelve a la partida con mazos aleatorios. */
  readonly onRandom: () => void;
  readonly onClose: () => void;
}

type CostFilter = 'all' | '1' | '2' | '3';

const COSTS = Object.keys(DECK_COMPOSITION).map(Number);

function Pawns({ cost }: { readonly cost: number }) {
  return (
    <span className="flex gap-[0.12rem]" data-cost={cost} title={t('Coste: {cost} {v2}', { cost: cost, v2: cost === 1 ? t('peón') : t('peones') })} aria-hidden="true">
      {Array.from({ length: cost }, (_, index) => (
        <span key={index} className="h-2 w-2 rounded-full bg-gradient-to-b from-amber-100 to-amber-400 ring-1 ring-amber-200/70" />
      ))}
    </span>
  );
}

interface CollectionTileProps {
  readonly card: Card;
  readonly copies: number;
  /** Copias que tienes de esta carta (0 = aún no la has conseguido). */
  readonly have: number;
  readonly blockedMessage: string | null;
  readonly onAdd: () => void;
  readonly onRemove: () => void;
}

function CollectionTile({ card, copies, have, blockedMessage, onAdd, onRemove }: CollectionTileProps) {
  const style = typeStyle(card.primaryType);
  const blocked = blockedMessage !== null;
  const locked = have === 0;
  const limit = Math.min(MAX_COPIES, have);
  return (
    <div data-collection-card={card.id} data-copies={copies} data-owned={have} data-locked={locked} data-tier={tierOf(card)} data-legendary={isLegendary(card) ? 'true' : undefined} style={{ '--type-color': typeColor(card.primaryType) } as React.CSSProperties} data-tip={`card:${card.id}`} className={`tile-frame relative flex flex-col rounded-lg border-2 bg-slate-950 bg-gradient-to-b ${style.tint} via-slate-900 to-slate-950 ${style.border} ${copies > 0 ? 'ring-2 ring-emerald-400/70' : ''} ${locked ? 'opacity-45 grayscale' : ''}`}>
      {locked && <span data-lock aria-hidden="true" className="absolute left-1 top-1 z-10 rounded bg-slate-900/90 px-1 text-[0.65rem] leading-tight">🔒</span>}
      {!locked && have > 1 && <span data-have className="absolute left-1 top-1 z-10 rounded bg-slate-900/90 px-1 text-[0.6rem] font-bold leading-tight text-amber-300">{t('Tienes ×{have}', { have: have })}</span>}
      <button
        type="button"
        data-tile
        onClick={onAdd}
        disabled={blocked}
        title={blocked ? blockedMessage : t('Añadir {name} al mazo', { name: card.name })}
        aria-label={t('{name}, coste {cost}, poder {power}. {v4}{v5}', { name: card.name, cost: card.cost, power: card.power, v4: locked ? t('No la tienes todavía.') : t('Tienes {have} {v2}, {copies} de {limit} en el mazo.', { have: have, v2: have === 1 ? t('copia') : t('copias'), copies: copies, limit: limit }), v5: blocked ? ' ' + blockedMessage : t(' Pulsa para añadir.') })}
        className={`flex flex-col gap-0.5 rounded-t-md p-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${blocked ? 'cursor-not-allowed opacity-50' : 'hover:brightness-125'}`}
      >
        <span className="flex items-center justify-between">
          <Pawns cost={card.cost} />
          <span data-card-power className="text-sm font-black tabular-nums leading-none text-amber-300">{card.power}</span>
        </span>
        <span className="card-stage relative aspect-square w-full overflow-hidden rounded-md">
          <CardImage key={card.id} card={card} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-2xl" />
          <PatternGrid pattern={card.influencePattern} size={2.1} className="absolute bottom-0.5 right-0.5 rounded bg-slate-950/80 p-0.5" />
        </span>
        <span className="truncate text-center text-[0.65rem] font-bold leading-tight">{card.name}</span>
        <span className="flex items-center justify-center gap-0.5">
          {style.label !== '' && <span className={`rounded px-1 py-px text-[0.5rem] font-extrabold uppercase leading-none ${style.chip}`}>{style.label}</span>}
          {card.ability !== undefined && <span data-ability={card.ability.type} className="rounded bg-violet-400 px-1 py-px text-[0.5rem] font-extrabold uppercase leading-none text-violet-950">{abilityBadge(card.ability)}</span>}
        </span>
      </button>
      <div className="flex items-center justify-between gap-1 border-t border-white/10 px-1 py-0.5">
        <button
          type="button"
          onClick={onRemove}
          disabled={copies === 0}
          aria-label={t('Quitar una copia de {name}', { name: card.name })}
          className="h-5 w-5 rounded bg-slate-800 text-xs font-bold leading-none text-slate-200 hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-30"
        >
          −
        </button>
        <span data-copy-count className={`text-[0.65rem] font-bold tabular-nums ${copies > 0 ? 'text-emerald-300' : 'text-slate-500'}`}>{copies}/{limit}</span>
        <button
          type="button"
          onClick={onAdd}
          disabled={blocked}
          aria-label={t('Añadir una copia de {name}', { name: card.name })}
          className="h-5 w-5 rounded bg-emerald-600 text-xs font-bold leading-none text-white hover:bg-emerald-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-30"
        >
          +
        </button>
      </div>
    </div>
  );
}

/**
 * Constructor de mazos: elige 15 cartas de la colección con la curva 7/5/3 (7 de coste 1, 5 de coste 2 y 3 de coste 3) y un máximo de
 * `MAX_COPIES` copias iguales. El mazo se guarda en el navegador y la IA sigue jugando con uno aleatorio.
 */
export function DeckBuilder({ collection, owned, showAllAtStart = false, initial, onPlay, onRandom, onClose }: DeckBuilderProps) {
  useBackHandler(true, onClose);
  const [selection, setSelection] = useState<DeckSelection>(initial);
  const [filter, setFilter] = useState<CostFilter>('all');
  const [onlyMine, setOnlyMine] = useState(!showAllAtStart);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  /** En pantallas estrechas (móvil) la colección y el mazo no caben juntos: se ven de uno en uno con pestañas. */
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY, true);
  const [tab, setTab] = useState<'collection' | 'deck'>('collection');

  const byId = useMemo(() => new Map(collection.map((card) => [card.id, card])), [collection]);
  const curve = useMemo(() => curveOf(selection, collection), [selection, collection]);
  const problems = useMemo(() => validateDeck(selection, collection, owned), [selection, collection, owned]);
  const complete = problems.length === 0;
  const mine = useMemo(() => collection.filter((card) => (owned[card.id] ?? 0) > 0).length, [collection, owned]);

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return collection.filter((card) => (!onlyMine || (owned[card.id] ?? 0) > 0) && (filter === 'all' || card.cost === Number(filter)) && (text === '' || card.name.toLowerCase().includes(text) || card.id === text || (card.primaryType !== undefined && typeStyle(card.primaryType).label.toLowerCase().includes(text))));
  }, [collection, owned, onlyMine, filter, query]);

  const chosen = useMemo(() => {
    const unique = [...new Set(selection)].map((id) => byId.get(id)).filter((card): card is Card => card !== undefined);
    return unique.sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'es'));
  }, [selection, byId]);

  const add = (card: Card): void => {
    const check = canAdd(selection, card, collection, owned);
    if (!check.ok) {
      setNotice(check.message);
      return;
    }
    setNotice(null);
    setSelection(addCard(selection, card, collection, owned));
  };
  const remove = (card: Card): void => {
    setNotice(null);
    setSelection(removeCard(selection, card.id));
  };

  const resolveTip = useCallback((key: string) => {
    const card = key.startsWith('card:') ? byId.get(key.slice(5)) : undefined;
    return card === undefined ? null : <CardTip card={card} />;
  }, [byId]);

  return (
    <main data-deckbuilder className="app-root app-bg flex w-full flex-col items-center gap-2 overflow-hidden px-2 py-2 text-slate-100 sm:px-4">
      <TooltipLayer resolve={resolveTip} suspendBoard={false} />
      <header className="flex w-full max-w-[1100px] shrink-0 flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-extrabold leading-tight tracking-tight sm:text-xl">{t('Constructor de mazos')}</h1>
          <p className="line-clamp-2 text-[0.7rem] leading-tight text-slate-400 min-[820px]:line-clamp-none">{t('Elige {DECK_SIZE} cartas: 7 de coste 1, 5 de coste 2 y 3 de coste 3. El mazo lleva como máximo {MAX_COPIES} copias iguales (en tu colección puedes tener todas las que quieras) y solo cartas que tienes (', { DECK_SIZE: DECK_SIZE, MAX_COPIES: MAX_COPIES })}<span data-collection-count className="font-semibold text-amber-300">{t('{mine} de {total}', { mine: mine, total: collection.length })}</span>{t('). Gana partidas para conseguir más.')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" data-deck-fill onClick={() => { setNotice(null); setSelection(autoComplete(selection, collection, undefined, owned)); }} disabled={selection.length >= DECK_SIZE && complete} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40">
            {t('Completar al azar')}
          </button>
          <button type="button" data-deck-clear onClick={() => { setNotice(null); setSelection([]); }} disabled={selection.length === 0} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40">
            {t('Vaciar')}
          </button>
          <button type="button" data-deck-random onClick={onRandom} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white" title={t('Olvida tu mazo y juega con uno aleatorio')}>
            {t('Mazo aleatorio')}
          </button>
          <button type="button" data-deck-close onClick={onClose} className="rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
            {t('Volver')}
          </button>
          <button type="button" data-deck-play onClick={() => onPlay(selection)} disabled={!complete} title={complete ? t('Guardar el mazo y empezar una partida') : problems.join(' ')} className="w-full rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold min-[820px]:w-auto text-emerald-950 hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40">
            {t('Jugar con este mazo')}
          </button>
        </div>
      </header>

      <div data-deck-status className="flex w-full max-w-[1100px] shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs">
        <span data-deck-total className={`font-bold tabular-nums ${complete ? 'text-emerald-300' : 'text-slate-200'}`}>{t('{length}/{DECK_SIZE} cartas', { length: selection.length, DECK_SIZE: DECK_SIZE })}</span>
        {COSTS.map((cost) => {
          const have = curve[cost] ?? 0;
          const need = DECK_COMPOSITION[cost];
          return (
            <span key={cost} data-deck-curve={cost} className={`flex items-center gap-1 tabular-nums ${have === need ? 'text-emerald-300' : 'text-slate-300'}`}>
              <Pawns cost={cost} /> {have}/{need}
            </span>
          );
        })}
        <span role="status" data-deck-notice className={`min-w-0 flex-1 truncate text-right ${notice === null ? (complete ? 'text-emerald-300' : 'text-slate-400') : 'text-amber-300'}`}>
          {notice ?? (complete ? t('Mazo completo. ¡Listo para jugar!') : problems[0])}
        </span>
      </div>

      {!wide && (
        <div role="tablist" aria-label={t('Vista del constructor')} className="flex w-full max-w-[1100px] shrink-0 gap-1.5">
          {([['collection', t('Colección')], ['deck', t('Mi mazo {length}/{DECK_SIZE}', { length: selection.length, DECK_SIZE: DECK_SIZE })]] as const).map(([value, label]) => (
            <button key={value} type="button" role="tab" data-deck-tab={value} aria-selected={tab === value} onClick={() => setTab(value)} className={`flex-1 rounded-lg border px-2 py-1.5 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${tab === value ? 'border-sky-400 bg-sky-900/50 text-sky-200' : 'border-slate-600 bg-slate-900 text-slate-300'}`}>
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="flex min-h-0 w-full max-w-[1100px] flex-1 flex-col gap-2 min-[820px]:flex-row">
        <section aria-label={t('Colección')} className={`flex min-h-0 flex-1 flex-col gap-1.5 min-[820px]:flex-[2] ${!wide && tab !== 'collection' ? 'hidden' : ''}`}>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <input
              type="search"
              data-deck-search
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('Buscar por nombre, número o tipo')}
              aria-label={t('Buscar en la colección')}
              className="min-w-0 flex-1 basis-full rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none min-[820px]:basis-0"
            />
            <button type="button" data-deck-owned aria-pressed={onlyMine} onClick={() => setOnlyMine((value) => !value)} className={`rounded-lg border px-2 py-1 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${onlyMine ? 'border-amber-400 bg-amber-900/40 text-amber-200' : 'border-slate-600 bg-slate-900 text-slate-300 hover:border-slate-300'}`}>
              {onlyMine ? t('Solo las mías ({mine})', { mine: mine }) : t('Todas ({length})', { length: collection.length })}
            </button>
            {(['all', '1', '2', '3'] as const).map((value) => (
              <button
                key={value}
                type="button"
                data-deck-filter={value}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={`rounded-lg border px-2 py-1 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${filter === value ? 'border-sky-400 bg-sky-900/50 text-sky-200' : 'border-slate-600 bg-slate-900 text-slate-300 hover:border-slate-300'}`}
              >
                {value === 'all' ? t('Todas') : t('Coste {value}', { value: value })}
              </button>
            ))}
          </div>
          <div data-deck-collection className="grid min-h-0 flex-1 content-start gap-1.5 overflow-y-auto pr-1 [grid-template-columns:repeat(auto-fill,minmax(6.2rem,1fr))]">
            {shown.map((card) => {
              const check = canAdd(selection, card, collection, owned);
              return <CollectionTile key={card.id} card={card} copies={copiesOf(selection, card.id)} have={owned[card.id] ?? 0} blockedMessage={check.ok ? null : check.message} onAdd={() => add(card)} onRemove={() => remove(card)} />;
            })}
            {shown.length === 0 && <p className="col-span-full rounded-lg border border-dashed border-slate-700 p-3 text-sm text-slate-400">{t('Ninguna carta coincide con la búsqueda.')}</p>}
          </div>
        </section>

        <section aria-label={t('Tu mazo')} className={`flex min-h-0 flex-1 flex-col gap-1.5 ${!wide && tab !== 'deck' ? 'hidden' : ''}`}>
          <h2 className="shrink-0 text-[0.7rem] font-semibold uppercase tracking-wider text-slate-300">{t('Tu mazo ({length})', { length: selection.length })}</h2>
          <ul data-deck-list className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900/60 p-1.5">
            {chosen.length === 0 && <li className="p-2 text-xs text-slate-400">{t('Vacío. Pulsa una carta de la colección para añadirla.')}</li>}
            {chosen.map((card) => {
              const copies = copiesOf(selection, card.id);
              const style = typeStyle(card.primaryType);
              return (
                <li key={card.id} data-deck-card={card.id} data-copies={copies} data-tip={`card:${card.id}`} className={`flex items-center gap-2 rounded-lg border bg-slate-950 px-1.5 py-1 ${style.border}`}>
                  <span className="relative h-8 w-8 shrink-0 rounded bg-black/30">
                    <CardImage key={card.id} card={card} quality="thumb" className="absolute inset-0 h-full w-full p-0.5 text-sm" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="truncate text-xs font-bold">{card.name}</span>
                    <span className="flex items-center gap-1.5 text-[0.6rem] text-slate-400"><Pawns cost={card.cost} /> {t('poder {power}', { power: card.power })}{card.ability !== undefined && <span data-ability={card.ability.type} className="rounded bg-violet-400 px-1 py-px text-[0.5rem] font-extrabold uppercase leading-none text-violet-950">{abilityBadge(card.ability)}</span>}</span>
                  </span>
                  <PatternGrid pattern={card.influencePattern} size={2} />
                  <span data-copy-count className="rounded bg-slate-800 px-1.5 py-0.5 text-xs font-bold tabular-nums text-emerald-300">×{copies}</span>
                  <button type="button" onClick={() => remove(card)} aria-label={t('Quitar una copia de {name}', { name: card.name })} className="h-6 w-6 rounded bg-slate-800 text-sm font-bold leading-none text-slate-200 hover:bg-red-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                    −
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </main>
  );
}
