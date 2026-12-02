import type { Ability, AbilityType } from '../game/types.ts';
import { t } from '../i18n/index.ts';

/** Palabra corta de la insignia de una habilidad en la mano y en el constructor de mazos. */
export const ABILITY_BADGE: Readonly<Record<AbilityType, string>> = {
  get BUFF_ALLIES() { return t('Aliados'); },
  get DEBUFF_ENEMIES() { return t('Enemigos'); },
  get ROW_COMMANDER() { return t('Fila'); },
  get ROW_BLAST() { return t('Ráfaga'); },
  get GLOBAL_BUFF() { return t('Todos+'); },
  get GLOBAL_DEBUFF() { return t('Todos-'); },
  get SMITE() { return t('Golpe'); },
  get DRAIN() { return t('Drenar'); },
  get SELF_SURGE() { return t('Furia'); },
  get TRANSFORM() { return t('Copia'); },
  get BACKLASH() { return t('Retroceso'); },
  get BLESSING() { return t('Bendición'); },
  get CLEAR_SKY() { return t('Despejar'); },
  get PHOENIX_PACT() { return t('Pacto'); },
  get RESET() { return t('Génesis'); },
};

/** Nombre completo de la habilidad en la ficha emergente. */
export const ABILITY_NAME: Readonly<Record<AbilityType, string>> = {
  get BUFF_ALLIES() { return t('Estandarte · mejora a tus aliadas'); },
  get DEBUFF_ENEMIES() { return t('Debilitar · resta poder a las rivales'); },
  get ROW_COMMANDER() { return t('Comandante · mejora a toda tu fila'); },
  get ROW_BLAST() { return t('Ráfaga · golpea a toda la fila rival'); },
  get GLOBAL_BUFF() { return t('Himno · mejora a todo tu ejército'); },
  get GLOBAL_DEBUFF() { return t('Calamidad · debilita a todo el ejército rival'); },
  get SMITE() { return t('Golpe certero · cae sobre la rival más fuerte'); },
  get DRAIN() { return t('Drenar · roba poder a la rival más fuerte'); },
  get SELF_SURGE() { return t('Furia · crece con tu ejército'); },
  get TRANSFORM() { return t('Transformación · copia una carta del tablero'); },
  get BACKLASH() { return t('Retroceso · debilita a tus cartas de las otras filas'); },
  get BLESSING() { return t('Bendición · mejora a tus cartas de las otras filas'); },
  get CLEAR_SKY() { return t('Cielo despejado · sacrifica tus cartas de las primeras columnas'); },
  get PHOENIX_PACT() { return t('Pacto del fénix · sacrifica tu carta más fuerte'); },
  get RESET() { return t('Génesis · reinicia la partida si vas perdiendo'); },
};

/** Dónde actúa la habilidad, para la ficha emergente. */
export const ABILITY_REACH: Readonly<Record<AbilityType, string>> = {
  get BUFF_ALLIES() { return t('Actúa sobre las casillas en verde de su diagrama.'); },
  get DEBUFF_ENEMIES() { return t('Actúa sobre las casillas en verde de su diagrama; una carta rival que llega a 0 de poder se destruye.'); },
  get ROW_COMMANDER() { return t('Actúa sobre las demás cartas de su fila, estén donde estén.'); },
  get ROW_BLAST() { return t('Actúa sobre todas las cartas rivales de su fila, estén donde estén; las que llegan a 0 de poder se destruyen.'); },
  get GLOBAL_BUFF() { return t('Actúa sobre todas tus demás cartas del tablero, de cualquier fila.'); },
  get GLOBAL_DEBUFF() { return t('Actúa sobre todas las cartas rivales del tablero, de cualquier fila; las que llegan a 0 de poder se destruyen.'); },
  get SMITE() { return t('Actúa sobre la carta rival con más poder de todo el tablero (si hay empate, la de su fila); si llega a 0 de poder se destruye.'); },
  get DRAIN() { return t('Actúa sobre la carta rival con más poder de todo el tablero (si hay empate, la de su fila) y suma ese poder a la propia carta.'); },
  get SELF_SURGE() { return t('Actúa sobre sí misma: cuenta tus demás cartas del tablero en el momento de jugarla.'); },
  get TRANSFORM() { return t('Al soltarla eliges la carta del tablero (tuya o rival) que copia: toma su tipo, su área y su habilidad. Si el tablero está vacío, se juega como Ditto.'); },
  get BACKLASH() { return t('Actúa sobre tus demás cartas de las otras filas (la fila de esta carta queda a salvo); las que llegan a 0 de poder se destruyen. Es el precio de su gran poder.'); },
  get BLESSING() { return t('Actúa sobre tus demás cartas de las otras filas (la fila de esta carta no se mejora). Su fuerza está en la habilidad, no en su poder.'); },
  get CLEAR_SKY() { return t('Actúa sobre tus demás cartas de las columnas más cercanas a ti (la de más a la izquierda si juegas tú, la de más a la derecha si juega el rival), sea cual sea su poder; sus casillas vuelven a ti con 1 peón. Es el precio de su gran poder.'); },
  get PHOENIX_PACT() { return t('Actúa sobre tu carta con más poder del tablero (sin contar a esta): se destruye y su casilla pasa a tu rival con 1 peón. Es el precio de su gran poder.'); },
  get RESET() { return t('Solo actúa si al jugarla vas perdiendo alguna fila: destruye todas las cartas de coste 2 o 3 del tablero, tuyas y rivales, y ella queda con poder 4. Si no vas perdiendo, conserva su poder.'); },
};

/** Cifra de la insignia de una habilidad: «+2», «-2» o, si no hay valor que mostrar, nada. */
export function abilityValue(ability: Ability): string {
  if (ability.type === 'TRANSFORM' || ability.type === 'PHOENIX_PACT' || ability.type === 'RESET' || ability.type === 'CLEAR_SKY') return '';
  const negative = ability.type === 'DEBUFF_ENEMIES' || ability.type === 'ROW_BLAST' || ability.type === 'GLOBAL_DEBUFF' || ability.type === 'SMITE' || ability.type === 'BACKLASH';
  return `${negative ? '-' : '+'}${ability.value}`;
}

/** Texto de la insignia de una habilidad: «Fila +2», «Enemigos -2» o «Copia». */
export const abilityBadge = (ability: Ability): string => `${ABILITY_BADGE[ability.type]} ${abilityValue(ability)}`.trim();
