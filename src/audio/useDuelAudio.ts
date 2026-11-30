import { useCallback, useEffect, useRef } from 'react';
import type { Reward } from '../game/collection.ts';
import { pokedexId } from '../game/pokemonCards.ts';
import type { Card } from '../game/types.ts';
import type { Duel } from '../hooks/useDuel.ts';
import { playCry, preloadCries } from './cries.ts';
import { playSfx } from './sfx.ts';
import type { SfxName } from './sfx.ts';

type AudioDuel = Pick<Duel, 'game' | 'event' | 'winner' | 'selectedId' | 'newCard'>;

/** Número de Pokédex cuyo grito representa a una carta (el Pokémon en el que se ha transformado, si es un Ditto copiado). */
export function cryIdOf(card: Pick<Card, 'id' | 'copyId'>): number | null {
  return pokedexId(card.copyId !== undefined ? { id: card.copyId } : card);
}

/** Lo que dura la fanfarria de victoria antes de que suene el premio. */
const REWARD_DELAY_MS = 2300;
const EVOLVE_CRY_DELAY_MS = 1000;
const PLAY_CRY_DELAY_MS = 140;

/**
 * Pone el sonido a una partida (la misma pantalla sirve al modo contra la IA y al online):
 * golpe y grito del Pokémon al jugar una carta, fanfarria al evolucionar, efectos de habilidades, robo, fin de partida y premio.
 * Se dispara con el contador de turnos, que sube una vez por jugada propia o del rival.
 */
export function useDuelAudio(duel: AudioDuel, reward: Reward | null): void {
  const { game, event, winner, selectedId, newCard } = duel;
  const timers = useRef<number[]>([]);
  const later = useCallback((ms: number, action: () => void): void => {
    timers.current.push(window.setTimeout(action, ms));
  }, []);

  useEffect(
    () => () => {
      for (const timer of timers.current) window.clearTimeout(timer);
      timers.current = [];
    },
    [],
  );

  const handKey = game.hands.P1.map((card) => card.id).join(',');
  useEffect(() => {
    const ids = game.hands.P1.map(cryIdOf).filter((id): id is number => id !== null);
    preloadCries(ids);
  }, [handKey]);

  const seenTurn = useRef(game.turn);
  useEffect(() => {
    const before = seenTurn.current;
    seenTurn.current = game.turn;
    if (game.turn <= before || event === null) return;
    if (event.kind === 'pass') {
      playSfx('pass');
      return;
    }
    const card = event.row === undefined || event.col === undefined ? null : (game.board[event.row]?.[event.col]?.card ?? null);
    const id = card === null ? null : cryIdOf(card);
    const evolved = event.evolvedInto !== undefined;
    playSfx('place');
    if (evolved) playSfx('evolve', 0.14);
    if (id !== null) later(evolved ? EVOLVE_CRY_DELAY_MS : PLAY_CRY_DELAY_MS, () => playCry(id));
    const effects = event.powerChanges ?? [];
    const ability: SfxName | null = effects.some((change) => change.kind === 'destroy') ? 'destroy' : effects.some((change) => change.kind === 'debuff') ? 'debuff' : effects.some((change) => change.kind === 'buff') ? 'buff' : null;
    if (ability !== null) playSfx(ability, evolved ? 1.3 : 0.3);
  }, [game.turn]);

  const heldBefore = useRef<string | null>(null);
  useEffect(() => {
    if (selectedId !== null && selectedId !== heldBefore.current) playSfx('select');
    heldBefore.current = selectedId;
  }, [selectedId]);

  const freshId = newCard?.id ?? null;
  const freshBefore = useRef<string | null>(null);
  useEffect(() => {
    if (freshId !== null && freshId !== freshBefore.current && game.turn > 0) playSfx('draw', 0.5);
    freshBefore.current = freshId;
  }, [freshId]);

  useEffect(() => {
    if (winner === null) return;
    later(700, () => playSfx(winner === 'P1' ? 'win' : winner === 'AI' ? 'lose' : 'tie'));
  }, [winner, later]);

  const prize = reward !== null && reward.kind === 'card' ? reward.drop : null;
  const prizeKey = prize === null ? null : `${prize.card.id}:${prize.isNew}`;
  useEffect(() => {
    if (prize === null) return;
    later(REWARD_DELAY_MS, () => playSfx(prize.isNew ? 'newcard' : 'reward'));
    const id = cryIdOf(prize.card);
    if (id !== null) later(REWARD_DELAY_MS + 450, () => playCry(id));
  }, [prizeKey, later]);
}
