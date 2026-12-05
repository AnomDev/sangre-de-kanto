import type { Outcome } from './drops.ts';

/*
 * MONEDERO. Cada partida contra la IA puede dar dinero (euros, la misma moneda que el Rastro). Todo lo ajustable está en `WALLET_CONFIG`.
 *
 * Primero se tira el azar: con `chance` (según cómo acabó la partida) cae dinero o no. Si cae, la cantidad es
 *   (base + perMove × movimientos + perPoint × diferencia de puntos) × azar(spread)
 * y con `jackpot.chance` de probabilidad se multiplica por `jackpot.factor`. La diferencia de puntos solo cuenta si ganas; al empatar o perder
 * solo se cobra una parte (`consolation`) de lo que dan los movimientos. Las partidas online no dan dinero, igual que no dan cartas.
 *
 * Medido con carreras simuladas (`tests/_sim-carrera.ts`: 12 carreras de 300 partidas por nivel de jugador, la IA escalando con la colección), un jugador normal cobra unos 1,6 € por
 * partida: una carta común (4-30 €) cada pocas partidas, 100 € hacia la partida 50 y una legendaria (400 €) hacia la 225 (un casual, más allá de las 300; un experto, hacia la 177).
 * Con las cifras anteriores (×3,3) los 400 € llegaban en unas 66 partidas y el dinero se comía la rareza de los legendarios. Para cambiar el ritmo basta con multiplicar `base`,
 * `perMove` y `perPoint` por el mismo número.
 */
export const WALLET_CONFIG = {
  /** Probabilidad de que la partida dé dinero, según cómo acabó. */
  chance: { win: 0.8, draw: 0.5, loss: 0.4 } as Readonly<Record<Outcome, number>>,
  /** Euros fijos de cualquier partida que da dinero. */
  base: 0.15,
  /** Euros por cada movimiento de la partida (jugar una carta o pasar, de cualquiera de los dos). */
  perMove: 0.075,
  /** Euros por cada punto de diferencia en el marcador (solo si ganas). */
  perPoint: 0.09,
  /** Tope de movimientos y de diferencia que se cuentan (una partida no puede ser más larga que el tablero, pero así un dato absurdo no dispara el premio). */
  maxMoves: 40,
  maxMargin: 60,
  /** Fracción que se cobra al empatar o perder (sin contar la diferencia de puntos). */
  consolation: 0.5,
  /** El azar multiplica la cantidad por un valor entre `min` y `max`. */
  spread: { min: 0.6, max: 1.4 },
  /** Premio gordo: de vez en cuando la cantidad se multiplica. */
  jackpot: { chance: 0.05, factor: 3 },
  /** Lo máximo que puede dar una sola partida. */
  maxPayout: 60,
} as const;

/** Tope del monedero (no es una regla de juego: evita números imposibles en datos manipulados). */
export const MAX_COINS = 1_000_000;

export interface PayoutInput {
  readonly outcome: Outcome;
  /** Movimientos de la partida (los dos jugadores, pasar incluido). */
  readonly turns: number;
  /** Puntos tuyos y del rival al terminar. */
  readonly mine: number;
  readonly rival: number;
}

const clamp = (value: number, max: number): number => (Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : 0);

/** Lo que daría la partida si cae dinero, antes del azar. Cuantos más movimientos y, al ganar, más diferencia de puntos, más. */
export function payoutBase(input: PayoutInput): number {
  const { base, perMove, perPoint, maxMoves, maxMargin, consolation } = WALLET_CONFIG;
  const moves = clamp(input.turns, maxMoves);
  const margin = input.outcome === 'win' ? clamp(input.mine - input.rival, maxMargin) : 0;
  const raw = base + perMove * moves + perPoint * margin;
  return input.outcome === 'win' ? raw : raw * consolation;
}

/** Tira el dinero de una partida: 0 si esta vez no cae nada; si cae, una cantidad entera de euros (mínimo 1). */
export function rollPayout(input: PayoutInput, rng: () => number = Math.random): number {
  const { chance, spread, jackpot, maxPayout } = WALLET_CONFIG;
  if (rng() >= chance[input.outcome]) return 0;
  let amount = payoutBase(input) * (spread.min + rng() * (spread.max - spread.min));
  if (rng() < jackpot.chance) amount *= jackpot.factor;
  return Math.min(maxPayout, Math.max(1, Math.round(amount)));
}
