import type { Ability, AbilityType } from '../game/types.ts';

/** Palabra corta de la insignia de una habilidad en la mano y en el constructor de mazos. */
export const ABILITY_BADGE: Readonly<Record<AbilityType, string>> = {
  BUFF_ALLIES: 'Aliados',
  DEBUFF_ENEMIES: 'Enemigos',
  ROW_COMMANDER: 'Fila',
  ROW_BLAST: 'Ráfaga',
  GLOBAL_BUFF: 'Todos+',
  GLOBAL_DEBUFF: 'Todos-',
  SMITE: 'Golpe',
  DRAIN: 'Drenar',
  SELF_SURGE: 'Furia',
  TRANSFORM: 'Copia',
};

/** Nombre completo de la habilidad en la ficha emergente. */
export const ABILITY_NAME: Readonly<Record<AbilityType, string>> = {
  BUFF_ALLIES: 'Estandarte · mejora a tus aliadas',
  DEBUFF_ENEMIES: 'Debilitar · resta poder a las rivales',
  ROW_COMMANDER: 'Comandante · mejora a toda tu fila',
  ROW_BLAST: 'Ráfaga · golpea a toda la fila rival',
  GLOBAL_BUFF: 'Himno · mejora a todo tu ejército',
  GLOBAL_DEBUFF: 'Calamidad · debilita a todo el ejército rival',
  SMITE: 'Golpe certero · cae sobre la rival más fuerte',
  DRAIN: 'Drenar · roba poder a la rival más fuerte',
  SELF_SURGE: 'Furia · crece con tu ejército',
  TRANSFORM: 'Transformación · copia una carta del tablero',
};

/** Dónde actúa la habilidad, para la ficha emergente. */
export const ABILITY_REACH: Readonly<Record<AbilityType, string>> = {
  BUFF_ALLIES: 'Actúa sobre las casillas en verde de su diagrama.',
  DEBUFF_ENEMIES: 'Actúa sobre las casillas en verde de su diagrama; una carta rival que llega a 0 de poder se destruye.',
  ROW_COMMANDER: 'Actúa sobre las demás cartas de su fila, estén donde estén.',
  ROW_BLAST: 'Actúa sobre todas las cartas rivales de su fila, estén donde estén; las que llegan a 0 de poder se destruyen.',
  GLOBAL_BUFF: 'Actúa sobre todas tus demás cartas del tablero, de cualquier fila.',
  GLOBAL_DEBUFF: 'Actúa sobre todas las cartas rivales del tablero, de cualquier fila; las que llegan a 0 de poder se destruyen.',
  SMITE: 'Actúa sobre la carta rival con más poder de todo el tablero (si hay empate, la de su fila); si llega a 0 de poder se destruye.',
  DRAIN: 'Actúa sobre la carta rival con más poder de todo el tablero (si hay empate, la de su fila) y suma ese poder a la propia carta.',
  SELF_SURGE: 'Actúa sobre sí misma: cuenta tus demás cartas del tablero en el momento de jugarla.',
  TRANSFORM: 'Al soltarla eliges la carta del tablero (tuya o rival) que copia: toma su tipo, su área y su habilidad. Si el tablero está vacío, se juega como Ditto.',
};

/** Cifra de la insignia de una habilidad: «+2», «-2» o, si no hay valor que mostrar, nada. */
export function abilityValue(ability: Ability): string {
  if (ability.type === 'TRANSFORM') return '';
  const negative = ability.type === 'DEBUFF_ENEMIES' || ability.type === 'ROW_BLAST' || ability.type === 'GLOBAL_DEBUFF' || ability.type === 'SMITE';
  return `${negative ? '-' : '+'}${ability.value}`;
}

/** Texto de la insignia de una habilidad: «Fila +2», «Enemigos -2» o «Copia». */
export const abilityBadge = (ability: Ability): string => `${ABILITY_BADGE[ability.type]} ${abilityValue(ability)}`.trim();
