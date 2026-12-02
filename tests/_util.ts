import { STARTER_COLLECTION } from '../src/game/drops.ts';
import { embeddedPokedex } from '../src/game/embeddedPokedex.ts';
import { setEvolutionCatalog } from '../src/game/evolution.ts';
import type { Card } from '../src/game/types.ts';

export const catalog: readonly Card[] = embeddedPokedex();
setEvolutionCatalog(catalog);

/** Una colección al azar: la inicial más `extra` cartas con 1 a 3 copias (siempre se puede armar un mazo). */
export function randomOwned(rng: () => number, extra: number): Record<string, number> {
  const owned: Record<string, number> = { ...STARTER_COLLECTION };
  for (let index = 0; index < extra; index++) {
    const card = catalog[Math.floor(rng() * catalog.length)];
    owned[card.id] = Math.min(99, (owned[card.id] ?? 0) + 1 + Math.floor(rng() * 3));
  }
  return owned;
}

export const totalCopies = (owned: Readonly<Record<string, number>>): number => Object.values(owned).reduce((sum, copies) => sum + copies, 0);
