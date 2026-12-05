import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { playSfx } from '../audio/sfx.ts';
import type { PackCard, PackResult } from '../game/packs.ts';
import { t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';
import cardBackUrl from '../assets/card-back.png';
import logoUrl from '../assets/logo.png';
import { CardImage, isLegendary, tierOf, typeColor, typeStyle } from './cardArt.tsx';

interface PackOpeningProps {
  /** Abre el sobre de verdad (lo comprueba con el servidor y suma las cartas). Se llama una sola vez, cuando el jugador termina de cortar el sobre. */
  readonly onOpen: () => Promise<PackResult>;
  readonly onClose: () => void;
}

type Stage = 'sealed' | 'opening' | 'reveal' | 'summary' | 'error';

/** Lo que dura la animación de apertura (la petición al servidor corre a la vez, y no se enseña nada hasta que acaban las dos). */
const TEAR_MS = 1300;
/** Parte del ancho del sobre que hay que recorrer con el dedo por el borde de arriba para que se corte del todo. */
const CUT_TARGET = 0.8;
/** Si el dedo toca a menos de esta distancia (en fracción del ancho) del corte ya hecho, el corte continúa desde ahí. */
const CUT_REACH = 0.18;
/** Margen vertical (px) que se perdona al dedo mientras desliza por el borde de arriba. */
const CUT_SLACK = 44;

/** Una carta es «poderosa» (se celebra al abrirla) si es de coste 3 o legendaria. */
export const isPowerful = (entry: PackCard): boolean => entry.card.cost >= 3 || isLegendary(entry.card);

/** Lo que dura la «carga» de una carta poderosa antes de empezar a girarse (la carta tiembla y se ilumina). */
const CHARGE_MS = 1000;
/** Lo que tarda en terminar de enseñarse una carta tras tocarla (el giro de una normal, 0,7 s) y una poderosa (el giro lento y la cortinilla que la desvela, hasta 1,85 s): hasta entonces no se pinta abajo. */
const FLIP_MS = 750;
const POWERFUL_REVEAL_MS = 1950;
/** Cuánto hay que esperar, desde que se da la vuelta a una carta, para que aparezca en la tira de abajo. */
export const stripDelayMs = (entry: PackCard): number => (isPowerful(entry) ? POWERFUL_REVEAL_MS : FLIP_MS);
const CONFETTI_COLORS = ['#fde68a', '#f472b6', '#60a5fa', '#34d399', '#f87171', '#c4b5fd'] as const;

/** Confeti que cae al desvelar una carta poderosa. Valores fijos derivados del índice (sin azar en el render) para que no cambie al repintar. */
function Confetti({ count }: { readonly count: number }) {
  return (
    <span aria-hidden="true" data-pack-confetti className="pack-confetti pointer-events-none absolute inset-0">
      {Array.from({ length: count }, (_, piece) => {
        const spread = ((piece * 37) % 100) - 50;
        const style = {
          '--x': `${spread * 3.2}px`,
          '--rise': `${70 + ((piece * 53) % 110)}px`,
          '--fall': `${190 + ((piece * 29) % 150)}px`,
          '--spin': `${((piece * 83) % 720) - 360}deg`,
          '--delay': `${(piece % 7) * 0.05}s`,
          '--dur': `${1.5 + ((piece * 13) % 10) / 10}s`,
          background: CONFETTI_COLORS[piece % CONFETTI_COLORS.length],
        } as React.CSSProperties;
        return <i key={piece} className="pack-confetti-piece" style={style} />;
      })}
    </span>
  );
}

function Pawns({ cost }: { readonly cost: number }) {
  return (
    <span className="flex shrink-0 gap-[0.12rem]" data-cost={cost} aria-hidden="true">
      {Array.from({ length: cost }, (_, index) => (
        <span key={index} className="h-2 w-2 rounded-full bg-gradient-to-b from-amber-100 to-amber-400 ring-1 ring-amber-200/70" />
      ))}
    </span>
  );
}

/** La cara de una carta del sobre: el mismo marco (bronce, plata u oro; holográfico si es legendaria) que en el constructor de mazos. `mini` es la de la tira de cartas ya vistas: nombre, foto, coste y poder en poco sitio. */
function CardFace({ entry, compact = false, mini = false }: { readonly entry: PackCard; readonly compact?: boolean; readonly mini?: boolean }) {
  const { card } = entry;
  const style = typeStyle(card.primaryType);
  if (mini) {
    return (
      <div
        data-pack-card={card.id}
        data-tier={tierOf(card)}
        data-legendary={isLegendary(card) ? 'true' : undefined}
        style={{ '--type-color': typeColor(card.primaryType) } as React.CSSProperties}
        className={`tile-frame relative flex h-full w-full flex-col overflow-hidden rounded-lg border-2 bg-slate-950 bg-gradient-to-b ${style.tint} via-slate-900 to-slate-950 ${style.border}`}
      >
        <span data-pack-mini-name className="block truncate px-1 pt-0.5 text-center text-[0.55rem] font-extrabold leading-tight text-white min-[480px]:text-[0.65rem]">{card.name}</span>
        <div className="flex min-h-0 flex-1 items-center justify-center px-0.5">
          <CardImage key={card.id} card={card} quality="thumb" className="h-full w-full" />
        </div>
        <div className="flex items-center justify-between gap-0.5 px-1 pb-0.5">
          <Pawns cost={card.cost} />
          <span data-pack-mini-power className="text-xs font-black leading-none text-amber-300 min-[480px]:text-sm">{card.power}</span>
        </div>
        {entry.isNew && <span className="absolute left-0.5 top-4 rotate-[-8deg] rounded bg-emerald-400 px-0.5 text-[0.5rem] font-black uppercase leading-tight text-emerald-950 shadow">{t('¡Nueva!')}</span>}
      </div>
    );
  }
  return (
    <div
      data-pack-card={card.id}
      data-tier={tierOf(card)}
      data-legendary={isLegendary(card) ? 'true' : undefined}
      style={{ '--type-color': typeColor(card.primaryType) } as React.CSSProperties}
      className={`tile-frame relative flex h-full w-full flex-col overflow-hidden rounded-xl border-2 bg-slate-950 bg-gradient-to-b ${style.tint} via-slate-900 to-slate-950 ${style.border}`}
    >
      <div className={`flex items-center justify-between gap-1 ${compact ? 'px-1.5 pt-1' : 'px-2.5 pt-2'}`}>
        <span className={`min-w-0 truncate font-extrabold text-white ${compact ? 'text-[0.7rem]' : 'text-base'}`}>{card.name}</span>
        <Pawns cost={card.cost} />
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-1">
        <CardImage key={card.id} card={card} quality={compact ? 'thumb' : 'art'} className="h-full w-full" />
      </div>
      <div className={`flex items-center justify-between gap-1 ${compact ? 'px-1.5 pb-1' : 'px-2.5 pb-2'}`}>
        {!compact && <span className={`rounded px-1.5 py-0.5 text-[0.7rem] font-bold ${style.chip}`}>{style.label}</span>}
        <span className={`font-black text-amber-300 ${compact ? 'text-[0.65rem]' : 'text-sm'}`}>{t('Poder {power}', { power: card.power })}</span>
      </div>
      {!entry.isNew && !compact && <p className="pb-1.5 text-center text-[0.65rem] text-slate-400">{t('Repetida: ya tienes {copies}', { copies: entry.copies })}</p>}
      {entry.isNew && (
        <span className={`absolute rotate-[-8deg] rounded bg-emerald-400 font-black uppercase text-emerald-950 shadow ${compact ? 'left-0.5 top-5 px-1 text-[0.55rem]' : 'left-1 top-9 px-1.5 py-0.5 text-[0.7rem]'}`}>{t('¡Nueva!')}</span>
      )}
    </div>
  );
}

/** Ancho de cada carta de la tira: crece hasta 5,5 rem, pero siempre caben las cinco en una fila (en un móvil estrecho, hasta el 16 % del ancho) y no se come la altura de una pantalla baja. */
const MINI_WIDTH = 'min(16vw, 5.5rem, 11vh)';

/**
 * La tira de cartas que ya has visto, bajo la grande: un hueco por cada carta del sobre (los que faltan, vacíos y apagados) y en los ocupados la carta con su nombre, foto, coste y poder.
 * Los cinco huecos se reservan desde el principio para que la carta grande no se mueva cuando aparece la primera.
 */
export function SeenStrip({ cards, seen }: { readonly cards: readonly PackCard[]; readonly seen: number }) {
  return (
    <div data-pack-seen className="flex items-end justify-center gap-1.5" style={{ height: `calc(${MINI_WIDTH} * 1.4)` }} aria-hidden="true">
      {cards.map((entry, position) => (
        <div key={position} data-pack-slot={position < seen ? 'full' : 'empty'} className="shrink-0" style={{ width: MINI_WIDTH, aspectRatio: '5 / 7' }}>
          {position < seen ? <CardFace entry={entry} mini /> : <div className="h-full w-full rounded-lg border border-dashed border-slate-700/70" />}
        </div>
      ))}
    </div>
  );
}

/** El dibujo del sobre «Sangre de Kanto»: título arriba, el logotipo (Porygon con sus cartas) en el centro y la cinta «Booster pack» abajo. */
function PackArt() {
  return (
    <div data-pack-art className="relative flex h-full flex-col items-center justify-between px-3 pb-6 pt-[19%] text-center">
      <span className="pack-title text-[1.05rem] font-black uppercase leading-none tracking-[0.14em]">{t('Sangre de Kanto')}</span>
      <div className="pack-emblem relative flex min-h-0 w-full flex-1 items-center justify-center">
        <img src={logoUrl} alt="" aria-hidden="true" draggable={false} data-pack-logo className="relative z-10 h-[96%] w-auto max-w-full select-none object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.6)]" />
      </div>
      <span className="pack-ribbon px-3 py-0.5 text-[0.8rem] font-black uppercase tracking-[0.22em]">{t('Booster pack')}</span>
    </div>
  );
}

/** La contraportada de las cartas del sobre: el logotipo pasado a línea (solo trazos, sin relleno) sobre un fondo liso con un marco fino. */
function CardBack({ className = '' }: { readonly className?: string }) {
  return (
    <div data-pack-back-art className={`pack-card-back relative ${className}`.trim()}>
      <img src={cardBackUrl} alt="" aria-hidden="true" draggable={false} className="pack-card-back-logo select-none" />
    </div>
  );
}

/**
 * La franja de arriba del sobre. El jugador desliza el dedo (o el ratón) en horizontal por ella y va «cortando» el borde del sobre: el corte se dibuja como una línea
 * luminosa que crece con el dedo y, al recorrer buena parte del ancho, el sobre se abre. Soltar a medias deja el corte donde estaba; se puede seguir desde ahí.
 * Quien no pueda deslizar tiene el botón «Abrir sin cortar».
 */
function CutStrip({ disabled, onCut }: { readonly disabled: boolean; readonly onCut: () => void }) {
  const [span, setSpan] = useState<{ readonly lo: number; readonly hi: number } | null>(null);
  const cut = useRef<{ lo: number; hi: number } | null>(null);
  const pressing = useRef(false);
  const done = useRef(false);

  const fractionOf = (event: PointerEvent<HTMLDivElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width)));
  };

  const extend = (x: number): void => {
    const current = cut.current;
    if (current === null || done.current) return;
    if (x < current.lo - CUT_REACH || x > current.hi + CUT_REACH) return;
    const next = { lo: Math.min(current.lo, x), hi: Math.max(current.hi, x) };
    if (next.lo === current.lo && next.hi === current.hi) return;
    cut.current = next;
    setSpan(next);
    if (next.hi - next.lo >= CUT_TARGET) {
      done.current = true;
      pressing.current = false;
      onCut();
    }
  };

  return (
    <>
      {span !== null && (
        <span
          aria-hidden="true"
          data-pack-cut
          className="pack-cut-line pointer-events-none absolute"
          style={{ left: `${span.lo * 100}%`, width: `${(span.hi - span.lo) * 100}%` }}
        />
      )}
      <div
        data-pack-strip
        aria-hidden="true"
        className="pack-strip absolute inset-x-0 top-0"
        style={disabled ? { pointerEvents: 'none' } : undefined}
        onPointerDown={(event) => {
          if (done.current) return;
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // sin captura del puntero se sigue cortando mientras no salga de la franja
          }
          pressing.current = true;
          const x = fractionOf(event);
          const current = cut.current;
          if (current === null || x < current.lo - CUT_REACH || x > current.hi + CUT_REACH) {
            cut.current = { lo: x, hi: x };
            setSpan({ lo: x, hi: x });
          }
        }}
        onPointerMove={(event) => {
          if (!pressing.current) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (event.clientY < rect.top - CUT_SLACK || event.clientY > rect.bottom + CUT_SLACK) return;
          extend(fractionOf(event));
        }}
        onPointerUp={() => {
          pressing.current = false;
        }}
        onPointerCancel={() => {
          pressing.current = false;
        }}
      />
    </>
  );
}

/**
 * Apertura del sobre diario: el sobre llega cerrado, el jugador desliza el dedo por su borde superior, el sobre se corta, la tira se va volando y las cartas salen
 * apiladas, boca abajo. Cada toque da la vuelta a la de arriba (con un giro en 3D) y el siguiente la aparta; al final hay un resumen con las cinco. Las cartas ya están en
 * la colección cuando se enseñan: esto es solo la presentación, así que cerrar a mitad no pierde nada.
 */
export function PackOpening({ onOpen, onClose }: PackOpeningProps) {
  useBackHandler(true, onClose);
  const [stage, setStage] = useState<Stage>('sealed');
  const [cards, setCards] = useState<readonly PackCard[]>([]);
  const [message, setMessage] = useState('');
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  /** Cartas que ya salen en la tira de abajo: va por detrás de lo que se ve arriba, para que la miniatura no se adelante a la animación de la carta grande. */
  const [revealed, setRevealed] = useState(0);
  const [charging, setCharging] = useState(false);
  const chargeTimer = useRef<number | null>(null);
  const started = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (chargeTimer.current !== null) window.clearTimeout(chargeTimer.current);
    };
  }, []);

  const start = useCallback(() => {
    if (started.current) return;
    started.current = true;
    setStage('opening');
    playSfx('click');
    void Promise.all([onOpen(), new Promise<void>((resolve) => window.setTimeout(resolve, TEAR_MS))]).then(([result]) => {
      if (!alive.current) return;
      if (result.ok) {
        setCards(result.cards);
        setIndex(0);
        setRevealed(0);
        setFlipped(false);
        setStage('reveal');
        playSfx('reward');
      } else {
        setMessage(result.message);
        setStage('error');
      }
    });
  }, [onOpen]);

  const current: PackCard | undefined = cards[index];
  useEffect(() => {
    if (!flipped || current === undefined) return undefined;
    const timer = window.setTimeout(() => setRevealed((value) => Math.max(value, index + 1)), stripDelayMs(current));
    return () => window.clearTimeout(timer);
  }, [flipped, index, current]);
  const advance = (): void => {
    if (current === undefined || charging) return;
    if (!flipped) {
      if (isPowerful(current)) {
        setCharging(true);
        playSfx('select');
        chargeTimer.current = window.setTimeout(() => {
          chargeTimer.current = null;
          if (!alive.current) return;
          setCharging(false);
          setFlipped(true);
          playSfx('reward');
        }, CHARGE_MS);
        return;
      }
      setFlipped(true);
      playSfx(current.isNew ? 'newcard' : 'draw');
    } else if (index < cards.length - 1) {
      setRevealed((value) => Math.max(value, index + 1));
      setIndex(index + 1);
      setFlipped(false);
      playSfx('select');
    } else {
      setStage('summary');
    }
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      advance();
    }
  };

  const skipToSummary = (): void => {
    if (chargeTimer.current !== null) window.clearTimeout(chargeTimer.current);
    chargeTimer.current = null;
    setCharging(false);
    setStage('summary');
  };

  const button = 'rounded-lg border border-slate-500 bg-slate-900 px-4 py-2 text-sm font-bold text-slate-100 hover:border-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white';
  const cardBox = { width: 'min(68vw, 15rem)', aspectRatio: '5 / 7' } as const;
  const opening = stage === 'opening';

  return (
    <main data-pack-screen className="app-root app-bg menu-bg relative flex w-full flex-col items-center justify-center gap-4 overflow-auto px-4 py-6 text-slate-100">
      <button type="button" data-pack-back onClick={onClose} className={`${button} absolute left-3 top-3`} style={{ top: 'max(0.75rem, env(safe-area-inset-top))' }}>
        {stage === 'summary' ? t('Cerrar') : t('Volver')}
      </button>

      {(stage === 'sealed' || opening) && (
        <>
          <h1 className="menu-title text-3xl">{t('Sobre diario')}</h1>
          <div className={stage === 'sealed' ? 'pack-float' : ''}>
            <div data-pack-sealed className={`pack-wrap relative ${opening ? 'pack-shake' : ''}`} style={{ width: 'min(62vw, 15rem)', aspectRatio: '5 / 7' }}>
              {opening && (
                <div aria-hidden="true" data-pack-stack className="pack-stack absolute inset-x-[9%] top-[8%] bottom-[10%]">
                  {[0, 1, 2].map((slot) => (
                    <span key={slot} className="pack-rise absolute inset-0 rounded-[0.7rem]" style={{ '--slot': slot } as React.CSSProperties}>
                      <CardBack className="h-full w-full rounded-[0.7rem]" />
                    </span>
                  ))}
                </div>
              )}
              <div className={`pack-body pack-part-body ${opening ? 'pack-body-out' : ''}`}>
                <PackArt />
                <span className="pack-sheen" aria-hidden="true" />
              </div>
              <div aria-hidden="true" className={`pack-body pack-flap ${opening ? 'pack-flap-off' : ''}`} />
              {stage === 'sealed' && <span aria-hidden="true" className="pack-dash pointer-events-none absolute" />}
              <CutStrip disabled={opening} onCut={start} />
            </div>
          </div>
          {stage === 'sealed' ? (
            <>
              <p className="max-w-xs text-center text-sm text-slate-300">{t('Desliza el dedo (o el ratón) de lado a lado por el borde de arriba del sobre para cortarlo.')}</p>
              <button type="button" data-pack-skip onClick={start} className={button}>{t('Abrir sin cortar')}</button>
            </>
          ) : (
            <p role="status" className="animate-pulse text-sm text-slate-300">{t('Abriendo el sobre…')}</p>
          )}
        </>
      )}

      {stage === 'error' && (
        <div data-pack-error role="alert" className="flex max-w-sm flex-col items-center gap-3 text-center">
          <h1 className="text-xl font-extrabold text-amber-300">{t('No se pudo abrir el sobre')}</h1>
          <p className="text-sm text-slate-300">{message}</p>
          <button type="button" onClick={onClose} className={button}>{t('Volver')}</button>
        </div>
      )}

      {stage === 'reveal' && current !== undefined && (
        <>
          <p data-pack-counter className="text-sm font-semibold text-slate-300">{t('Carta {current} de {total}', { current: index + 1, total: cards.length })}</p>
          <div className="relative isolate" style={cardBox}>
            {Array.from({ length: Math.min(2, cards.length - index - 1) }, (_, behind) => (
              <div key={behind} aria-hidden="true" className="absolute inset-0" style={{ transform: `translate(${(behind + 1) * 7}px, ${(behind + 1) * 7}px)`, zIndex: -behind - 1 }}>
                <CardBack className="h-full w-full rounded-[0.9rem]" />
              </div>
            ))}
            <div
              key={index}
              role="button"
              tabIndex={0}
              data-pack-flip
              aria-label={flipped ? t('Siguiente carta') : t('Dar la vuelta a la carta')}
              onClick={advance}
              onKeyDown={onKey}
              className="pack-card animate-rise relative h-full w-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {(charging || (flipped && isPowerful(current))) && <span className="pack-glow" data-charging={charging ? 'true' : undefined} aria-hidden="true" />}
              {charging && <span className="pack-rays" aria-hidden="true" />}
              <div className={`pack-card-inner ${isPowerful(current) ? 'pack-card-slow' : ''} ${charging ? 'pack-charge' : ''}`} data-flipped={flipped} data-powerful={isPowerful(current) ? 'true' : undefined}>
                <div className="pack-card-face pack-card-back-face">
                  <CardBack className="h-full w-full" />
                </div>
                <div className="pack-card-face pack-card-front">
                  <CardFace entry={current} />
                  {flipped && isPowerful(current) && <span className="pack-unveil" aria-hidden="true" />}
                </div>
              </div>
              {flipped && isPowerful(current) && (
                <>
                  <span className="pack-burst" aria-hidden="true" />
                  <Confetti count={isLegendary(current.card) ? 48 : 30} />
                </>
              )}
            </div>
          </div>
          <p className="h-5 text-center text-sm font-bold text-amber-300">{flipped && isPowerful(current) ? t('¡Carta poderosa!') : ''}</p>
          <p className="text-xs text-slate-400">{charging ? t('¡Algo grande se acerca!') : flipped ? (index < cards.length - 1 ? t('Toca para ver la siguiente.') : t('Toca para ver el resumen.')) : t('Toca la carta para darle la vuelta.')}</p>
          <SeenStrip cards={cards} seen={revealed} />
          <button type="button" data-pack-skip-all onClick={skipToSummary} className="text-xs font-semibold text-slate-400 underline hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
            {t('Saltar al resumen')}
          </button>
        </>
      )}

      {stage === 'summary' && (
        <>
          <h1 data-pack-summary className="menu-title text-2xl">{t('Resumen del sobre')}</h1>
          <ul className="flex max-w-md flex-wrap items-center justify-center gap-3">
            {cards.map((entry, position) => (
              <li key={position} className="relative isolate h-36 w-[6.4rem]">
                {isPowerful(entry) && <span className="pack-glow" aria-hidden="true" />}
                <CardFace entry={entry} compact />
              </li>
            ))}
          </ul>
          <button type="button" data-pack-done onClick={onClose} className={`${button} bg-emerald-600 text-emerald-50 hover:bg-emerald-500`}>{t('Cerrar')}</button>
        </>
      )}
    </main>
  );
}
