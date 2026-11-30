import { useState } from 'react';
import { COMPACT_ART_QUERY, useMediaQuery } from '../hooks/useMediaQuery.ts';
import { pokedexId, spriteUrl } from '../game/pokemonCards.ts';
import { LEGENDARY_NUMBERS, MYTHICAL_NUMBERS } from '../game/pokedexData.ts';
import { typeLabel } from '../game/elements.ts';
import type { Card } from '../game/types.ts';
import { t } from '../i18n/index.ts';

interface TypeStyle {
  readonly label: string;
  /** Borde del marco de la carta. */
  readonly border: string;
  /** Degradado sutil de la cabecera. */
  readonly tint: string;
  /** Etiqueta del tipo. */
  readonly chip: string;
}

const TYPE_STYLES: Readonly<Record<string, TypeStyle>> = {
  normal: { get label() { return t('Normal'); }, border: 'border-slate-400/70', tint: 'from-slate-500/25', chip: 'bg-slate-500/80 text-white' },
  fire: { get label() { return t('Fuego'); }, border: 'border-orange-500/80', tint: 'from-orange-500/25', chip: 'bg-orange-500/90 text-orange-950' },
  water: { get label() { return t('Agua'); }, border: 'border-sky-500/80', tint: 'from-sky-500/25', chip: 'bg-sky-500/90 text-sky-950' },
  electric: { get label() { return t('Eléctrico'); }, border: 'border-yellow-400/80', tint: 'from-yellow-400/25', chip: 'bg-yellow-400/90 text-yellow-950' },
  grass: { get label() { return t('Planta'); }, border: 'border-green-500/80', tint: 'from-green-500/25', chip: 'bg-green-500/90 text-green-950' },
  ice: { get label() { return t('Hielo'); }, border: 'border-cyan-300/80', tint: 'from-cyan-300/25', chip: 'bg-cyan-300/90 text-cyan-950' },
  fighting: { get label() { return t('Lucha'); }, border: 'border-red-700/80', tint: 'from-red-700/30', chip: 'bg-red-700/90 text-white' },
  poison: { get label() { return t('Veneno'); }, border: 'border-purple-500/80', tint: 'from-purple-500/25', chip: 'bg-purple-500/90 text-white' },
  ground: { get label() { return t('Tierra'); }, border: 'border-amber-600/80', tint: 'from-amber-600/25', chip: 'bg-amber-600/90 text-amber-950' },
  flying: { get label() { return t('Volador'); }, border: 'border-indigo-300/80', tint: 'from-indigo-300/25', chip: 'bg-indigo-300/90 text-indigo-950' },
  psychic: { get label() { return t('Psíquico'); }, border: 'border-pink-400/80', tint: 'from-pink-400/25', chip: 'bg-pink-400/90 text-pink-950' },
  bug: { get label() { return t('Bicho'); }, border: 'border-lime-500/80', tint: 'from-lime-500/25', chip: 'bg-lime-500/90 text-lime-950' },
  rock: { get label() { return t('Roca'); }, border: 'border-stone-400/80', tint: 'from-stone-400/25', chip: 'bg-stone-400/90 text-stone-950' },
  ghost: { get label() { return t('Fantasma'); }, border: 'border-violet-600/80', tint: 'from-violet-600/30', chip: 'bg-violet-600/90 text-white' },
  dragon: { get label() { return t('Dragón'); }, border: 'border-indigo-500/80', tint: 'from-indigo-500/30', chip: 'bg-indigo-500/90 text-white' },
  fairy: { get label() { return t('Hada'); }, border: 'border-pink-300/80', tint: 'from-pink-300/25', chip: 'bg-pink-300/90 text-pink-950' },
  steel: { get label() { return t('Acero'); }, border: 'border-slate-300/80', tint: 'from-slate-300/25', chip: 'bg-slate-300/90 text-slate-950' },
  dark: { get label() { return t('Siniestro'); }, border: 'border-neutral-600/80', tint: 'from-neutral-600/35', chip: 'bg-neutral-700/95 text-white' },
};

const DEFAULT_STYLE: TypeStyle = { label: '', border: 'border-slate-600', tint: 'from-slate-600/20', chip: 'bg-slate-600 text-white' };

export function typeStyle(type: string | undefined): TypeStyle {
  const style = (type !== undefined ? TYPE_STYLES[type] : undefined) ?? DEFAULT_STYLE;
  return { ...style, label: typeLabel(type) || style.label };
}

const TYPE_HEX: Readonly<Record<string, string>> = {
  normal: '#8a8f98', fire: '#f08030', water: '#3b8fe0', electric: '#f5c518', grass: '#4caf50', ice: '#5fcfdc', fighting: '#c0392b', poison: '#a040c0',
  ground: '#c9953a', flying: '#8f9fe6', psychic: '#ec5fa0', bug: '#9bbf1f', rock: '#a8985a', ghost: '#6a4c93', dragon: '#5a45d6', fairy: '#ee8fc4', steel: '#9aa9b8', dark: '#4a4350',
};

/** Rareza visual de una carta: su coste (1 = bronce, 2 = plata, 3 = oro). Se usa como `data-tier` para los marcos. */
export const tierOf = (card: Pick<Card, 'cost'>): 1 | 2 | 3 => (card.cost >= 3 ? 3 : card.cost <= 1 ? 1 : 2);

/** Los legendarios y singulares (aves, perros, golems, bestias, Mewtwo, Mew, Celebi, Jirachi, Deoxys...) llevan un marco holográfico propio. */
export const LEGENDARY_IDS: ReadonlySet<number> = new Set([...LEGENDARY_NUMBERS, ...MYTHICAL_NUMBERS]);
export const isLegendary = (card: Pick<Card, 'id'>): boolean => {
  const id = pokedexId(card);
  return id !== null && LEGENDARY_IDS.has(id);
};

/** Color del tipo (para tintar el fondo de la carta en el tablero). */
export function typeColor(type: string | undefined): string {
  return (type !== undefined ? TYPE_HEX[type] : undefined) ?? '#64748b';
}

/** Clase de fondo del color del tipo (para el puntito de tipo de las casillas). */
export function typeDotClass(type: string | undefined): string {
  return typeStyle(type).chip.split(' ')[0];
}

/**
 * - `thumb`: miniatura (rejillas, listas, resumen). Siempre el sprite de 96 px: pesa ~1 KB frente a ~130 KB del arte oficial, y se pinta a 40-100 px.
 * - `auto`: tablero y mano. Arte oficial en pantallas grandes con ratón y sprite en móviles y tabletas (COMPACT_ART_QUERY).
 * - `art`: siempre el arte oficial.
 */
export type ArtQuality = 'thumb' | 'auto' | 'art';

interface CardImageProps {
  readonly card: Card;
  readonly className?: string;
  readonly quality?: ArtQuality;
}

type Stage = 'art' | 'sprite';

/**
 * Ilustración de una carta. Prueba primero la imagen que toca según `quality` y, si falla al cargar, la otra; si tampoco hay, muestra la inicial del nombre.
 * Usar con `key={card.id}` para reiniciar el estado al cambiar de carta.
 */
export function CardImage({ card, className = '', quality = 'auto' }: CardImageProps) {
  const id = card.copyId === undefined ? pokedexId(card) : Number(card.copyId);
  const compact = useMediaQuery(COMPACT_ART_QUERY);
  const wantSprite = quality === 'thumb' || (quality === 'auto' && compact);
  const order: readonly Stage[] = wantSprite ? ['sprite', 'art'] : ['art', 'sprite'];
  const available = order.filter((stage) => (stage === 'sprite' ? id !== null : card.imageUrl !== undefined));
  const key = `${card.id}|${card.copyId ?? ''}|${available.join()}`;
  const [failed, setFailed] = useState<{ readonly key: string; readonly count: number }>({ key, count: 0 });
  const count = failed.key === key ? failed.count : 0;
  const stage = available[count];

  if (stage === undefined) {
    return (
      <span data-card-image="none" className={`flex items-center justify-center font-black text-white/40 ${className}`} aria-hidden="true">
        {card.name.slice(0, 1)}
      </span>
    );
  }
  const source = stage === 'art' ? (card.imageUrl as string) : spriteUrl(id as number);
  if (stage === 'sprite') {
    /* El sprite de 96 px deja casi la mitad del lienzo vacío: se amplía y se recorta dentro de su marco para que el Pokémon se vea grande y nítido en pantallas pequeñas. */
    return (
      <span data-sprite-frame className={`block overflow-hidden ${className}`}>
        <img
          src={source}
          alt={card.name}
          data-card-image="sprite"
          draggable={false}
          decoding="async"
          loading="lazy"
          onError={() => setFailed({ key, count: count + 1 })}
          style={{ imageRendering: 'pixelated' }}
          className="sprite-zoom h-full w-full select-none object-contain"
        />
      </span>
    );
  }
  return (
    <img
      src={source}
      alt={card.name}
      data-card-image={stage}
      draggable={false}
      decoding="async"
      loading="lazy"
      onError={() => setFailed({ key, count: count + 1 })}
      className={`select-none object-contain ${className}`}
    />
  );
}
