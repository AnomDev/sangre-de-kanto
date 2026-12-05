import { DECK_SIZE } from './pokemonCards.ts';
import { isDeckComplete } from './deckbuilder.ts';
import type { DeckSelection, OwnedLimits } from './deckbuilder.ts';
import type { Card } from './types.ts';
import { t } from '../i18n/index.ts';

/** Cuántos mazos propios puede guardar un jugador. */
export const MAX_DECKS = 5;

/** Longitud máxima del nombre de un mazo. */
export const MAX_DECK_NAME = 20;

/** Un mazo guardado. `cards` son números de Pokédex con repeticiones (puede estar a medias: solo se puede usar uno completo). */
export interface SavedDeck {
  readonly id: string;
  readonly name: string;
  readonly cards: DeckSelection;
}

/** Los mazos del jugador y cuál usa en sus partidas (`null`: ninguno, se juega con uno aleatorio). */
export interface DeckBook {
  readonly decks: readonly SavedDeck[];
  readonly activeId: string | null;
}

export const EMPTY_BOOK: DeckBook = { decks: [], activeId: null };

/** El mazo se puede usar tal cual (`complete`), le faltan cartas (`incomplete`) o tiene 15 pero alguna ya no es válida, por ejemplo porque la cambiaste en la tienda (`invalid`). */
export type DeckHealth = 'complete' | 'incomplete' | 'invalid';

export function deckHealth(cards: DeckSelection, catalog: readonly Card[], owned?: OwnedLimits): DeckHealth {
  if (isDeckComplete(cards, catalog, owned)) return 'complete';
  return cards.length < DECK_SIZE ? 'incomplete' : 'invalid';
}

/** Nombre limpio: sin caracteres de control, espacios colapsados y recortado a `MAX_DECK_NAME`. Puede quedar vacío. */
export function cleanDeckName(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_DECK_NAME);
}

/** «Mazo 1», «Mazo 2»...: el primero que no usa ya ningún mazo. */
export function defaultDeckName(decks: readonly SavedDeck[]): string {
  const taken = new Set(decks.map((deck) => deck.name.toLowerCase()));
  for (let number = 1; number <= MAX_DECKS + 1; number++) {
    const name = t('Mazo {n}', { n: number });
    if (!taken.has(name.toLowerCase())) return name;
  }
  return t('Mazo {n}', { n: decks.length + 1 });
}

/** Identificador libre más pequeño ('1', '2'...). No se reutiliza el de un mazo vivo, pero sí el de uno ya borrado. */
export function newDeckId(decks: readonly SavedDeck[]): string {
  const used = new Set(decks.map((deck) => deck.id));
  let number = 1;
  while (used.has(String(number))) number++;
  return String(number);
}

export const canCreateDeck = (book: DeckBook): boolean => book.decks.length < MAX_DECKS;

/** Añade un mazo nuevo (vacío o con `cards`). Devuelve null si ya hay `MAX_DECKS`. */
export function addDeck(book: DeckBook, cards: DeckSelection = []): { readonly book: DeckBook; readonly id: string } | null {
  if (!canCreateDeck(book)) return null;
  const id = newDeckId(book.decks);
  return { id, book: { ...book, decks: [...book.decks, { id, name: defaultDeckName(book.decks), cards: [...cards] }] } };
}

/** Borra un mazo. Si era el que se usaba, ya no se usa ninguno. */
export function removeDeck(book: DeckBook, id: string): DeckBook {
  return { decks: book.decks.filter((deck) => deck.id !== id), activeId: book.activeId === id ? null : book.activeId };
}

export function renameDeck(book: DeckBook, id: string, name: string): DeckBook {
  return { ...book, decks: book.decks.map((deck) => (deck.id === id ? { ...deck, name } : deck)) };
}

export function setDeckCards(book: DeckBook, id: string, cards: DeckSelection): DeckBook {
  return { ...book, decks: book.decks.map((deck) => (deck.id === id ? { ...deck, cards: [...cards] } : deck)) };
}

/** Elige el mazo con el que se juega (o ninguno con null). Un id que no existe se ignora. */
export function setActiveDeck(book: DeckBook, id: string | null): DeckBook {
  return id === null || book.decks.some((deck) => deck.id === id) ? { ...book, activeId: id } : book;
}

export const findDeck = (book: DeckBook, id: string | null): SavedDeck | undefined => (id === null ? undefined : book.decks.find((deck) => deck.id === id));

/** Las cartas del mazo en uso si está completo y es válido con lo que tienes ahora; null si no hay ninguno en uso o ya no se puede jugar. */
export function activeDeckCards(book: DeckBook, catalog: readonly Card[], owned?: OwnedLimits): DeckSelection | null {
  const deck = findDeck(book, book.activeId);
  return deck !== undefined && isDeckComplete(deck.cards, catalog, owned) ? deck.cards : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const ID_PATTERN = /^[A-Za-z0-9]{1,6}$/;

/**
 * Lee los mazos de un dato guardado (navegador o nube) sin fiarse de él: descarta lo que no tiene forma de mazo, deja solo cartas que existen y se queda con
 * los `MAX_DECKS` primeros. `legacy` es el mazo único de las versiones anteriores (`deck`): si no hay mazos nuevos pero sí uno completo de esos, pasa a ser «Mazo 1» y el que se usa.
 */
export function parseDeckBook(rawDecks: unknown, rawActive: unknown, legacy: unknown, known: ReadonlySet<string>): DeckBook {
  const decks: SavedDeck[] = [];
  if (Array.isArray(rawDecks)) {
    for (const item of rawDecks) {
      if (decks.length >= MAX_DECKS) break;
      if (!isRecord(item) || typeof item.id !== 'string' || !ID_PATTERN.test(item.id) || decks.some((deck) => deck.id === item.id)) continue;
      if (!Array.isArray(item.cards) || item.cards.length > DECK_SIZE || !item.cards.every((id) => typeof id === 'string' && known.has(id))) continue;
      const name = typeof item.name === 'string' ? cleanDeckName(item.name) : '';
      decks.push({ id: item.id, name: name === '' ? defaultDeckName(decks) : name, cards: item.cards as string[] });
    }
    const active = typeof rawActive === 'string' && decks.some((deck) => deck.id === rawActive) ? rawActive : null;
    return { decks, activeId: active };
  }
  if (Array.isArray(legacy) && legacy.length === DECK_SIZE && legacy.every((id) => typeof id === 'string' && known.has(id))) {
    return { decks: [{ id: '1', name: t('Mazo {n}', { n: 1 }), cards: legacy as string[] }], activeId: '1' };
  }
  return EMPTY_BOOK;
}

/** Lo que se guarda de los mazos (nada si no hay ninguno), igual en el navegador y en la nube. */
export function deckBookFields(book: DeckBook): { readonly decks?: readonly SavedDeck[]; readonly activeDeck?: string } {
  if (book.decks.length === 0) return {};
  return { decks: book.decks.map(({ id, name, cards }) => ({ id, name, cards: [...cards] })), ...(book.activeId === null ? {} : { activeDeck: book.activeId }) };
}
