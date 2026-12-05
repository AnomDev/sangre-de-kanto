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

/** Cifra de la insignia de una habilidad: «+2», «-2» o, si no hay valor que mostrar, nada. */
export function abilityValue(ability: Ability): string {
  if (ability.type === 'TRANSFORM' || ability.type === 'PHOENIX_PACT' || ability.type === 'RESET' || ability.type === 'CLEAR_SKY') return '';
  const negative = ability.type === 'DEBUFF_ENEMIES' || ability.type === 'ROW_BLAST' || ability.type === 'GLOBAL_DEBUFF' || ability.type === 'SMITE' || ability.type === 'BACKLASH';
  return `${negative ? '-' : '+'}${ability.value}`;
}

/** Texto de la insignia de una habilidad: «Fila +2», «Enemigos -2» o «Copia». */
export const abilityBadge = (ability: Ability): string => `${ABILITY_BADGE[ability.type]} ${abilityValue(ability)}`.trim();
