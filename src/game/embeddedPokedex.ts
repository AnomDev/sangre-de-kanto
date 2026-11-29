import { POKEDEX_ROWS } from './pokedexData.ts';
import type { PokedexRow } from './pokedexData.ts';
import { harmonizeEvolutions } from './evolution.ts';
import { pokemonToCard } from './pokemonCards.ts';
import type { PokemonSummary } from './pokemonCards.ts';
import type { Card } from './types.ts';

const STAT_NAMES = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'] as const;

/** Una fila de la Pokédex embebida en la forma que espera `pokemonToCard`. */
export function rowToSummary(row: PokedexRow): PokemonSummary {
  const [id, name, ...rest] = row;
  const stats = rest.slice(0, 6) as number[];
  const types = rest.slice(6).filter((type): type is string => typeof type === 'string');
  return {
    id,
    name,
    stats: STAT_NAMES.map((stat, index) => ({ base_stat: stats[index], stat: { name: stat } })),
    types: types.map((type, index) => ({ slot: index + 1, type: { name: type } })),
  };
}

let cached: readonly Card[] | null = null;

/**
 * Las 151 cartas de Kanto, construidas al instante con las estadísticas que lleva el propio juego: no hace falta red ni pantalla de carga, y también
 * funciona sin conexión. Las evoluciones nunca son peores que su forma anterior (`harmonizeEvolutions`). Siempre devuelve el mismo array (los componentes lo usan como dependencia). Para actualizar los datos:
 * `scripts/generar-pokedex.mjs`.
 */
export function embeddedPokedex(): readonly Card[] {
  cached ??= harmonizeEvolutions(POKEDEX_ROWS.map((row) => pokemonToCard(rowToSummary(row))));
  return cached;
}
