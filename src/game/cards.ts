import type { Card } from './types.ts';
import { ABILITY_TYPES, MAX_COST, MIN_COST } from './types.ts';
import { t } from '../i18n/index.ts';

/**
 * Mazo inicial. Los patrones están escritos para el jugador 1 (ataca hacia la derecha, dCol positivo
 * = hacia el rival); el motor los espeja horizontalmente para la IA.
 */
export const CARD_LIBRARY: readonly Card[] = [
  {
    id: 'c01',
    get name() { return t('Soldado de Vanguardia'); },
    cost: 1,
    power: 2,
    influencePattern: [[-1, 0], [1, 0], [0, 1]],
    get description() { return t('Expande influencia arriba, abajo y al frente.'); },
  },
  {
    id: 'c02',
    get name() { return t('Centinela de Flanco'); },
    cost: 1,
    power: 1,
    influencePattern: [[-1, 1], [1, 1]],
    get description() { return t('Proyecta control en las dos diagonales frontales.'); },
  },
  {
    id: 'c03',
    get name() { return t('Lobo Estepario'); },
    cost: 1,
    power: 3,
    influencePattern: [[0, 1]],
    get description() { return t('Alto poder ofensivo de coste bajo, pero alcance corto.'); },
  },
  {
    id: 'c04',
    get name() { return t('Ingeniero de Trinchera'); },
    cost: 1,
    power: 1,
    influencePattern: [[-1, 0], [1, 0], [0, -1]],
    get description() { return t('Refuerza las Pokéballs de la retaguardia y los flancos.'); },
  },
  {
    id: 'c05',
    get name() { return t('Lanzador de Lanzas'); },
    cost: 1,
    power: 2,
    influencePattern: [[0, 1], [0, 2]],
    get description() { return t('Perfora dos casillas en línea recta hacia el rival.'); },
  },
  {
    id: 'c06',
    get name() { return t('Caballero Pesado'); },
    cost: 2,
    power: 4,
    influencePattern: [[-1, 0], [1, 0], [0, 1], [0, -1]],
    get description() { return t('Control total en cruz alrededor de su posición.'); },
  },
  {
    id: 'c07',
    get name() { return t('Artillero de Asedio'); },
    cost: 2,
    power: 3,
    influencePattern: [[-1, 2], [0, 2], [1, 2]],
    get description() { return t('Golpea a distancia toda la columna situada dos pasos al frente.'); },
  },
  {
    id: 'c08',
    get name() { return t('Infiltrador Nocturno'); },
    cost: 2,
    power: 3,
    influencePattern: [[-1, -1], [1, -1], [0, 1]],
    get description() { return t('Asegura el frente mientras sube el rango de casillas traseras.'); },
  },
  {
    id: 'c09',
    get name() { return t('Muro de Escudos'); },
    cost: 2,
    power: 5,
    influencePattern: [[-1, 0], [1, 0]],
    get description() { return t('Gran bloqueador de fila con expansión vertical.'); },
  },
  {
    id: 'c10',
    get name() { return t('Coloso Acorazado'); },
    cost: 3,
    power: 7,
    influencePattern: [[-1, 1], [0, 1], [1, 1]],
    get description() { return t('Fuerza bruta que domina todo el frente inmediato.'); },
  },
  {
    id: 'c11',
    get name() { return t('Soberano de la Arena'); },
    cost: 3,
    power: 5,
    influencePattern: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
    get description() { return t('Inunda de influencia las filas superior e inferior.'); },
  },
  {
    id: 'c12',
    get name() { return t('Comandante Supremo'); },
    cost: 3,
    power: 6,
    influencePattern: [[0, -1], [0, 1], [-2, 0], [2, 0]],
    get description() { return t('Salta entre filas extremas para desbloquear jugadas de rango 3.'); },
  },
  {
    id: 'c13',
    get name() { return t('Mago de Fuego'); },
    cost: 1,
    power: 2,
    influencePattern: [[0, 1], [-1, 1], [1, 1]],
    ability: { type: 'DEBUFF_ENEMIES', value: 2 },
    get description() { return t('Al jugarla, resta 2 de poder a las cartas rivales de su patrón; si llegan a 0, se destruyen.'); },
  },
  {
    id: 'c14',
    get name() { return t('Bardo de Guerra'); },
    cost: 1,
    power: 1,
    influencePattern: [[-1, 0], [1, 0], [0, 1]],
    ability: { type: 'BUFF_ALLIES', value: 2 },
    get description() { return t('Al jugarla, suma 2 de poder a tus cartas aliadas de su patrón.'); },
  },
  {
    id: 'c15',
    get name() { return t('Capitán de la Guardia'); },
    cost: 2,
    power: 3,
    influencePattern: [[0, 1], [0, -1]],
    ability: { type: 'ROW_COMMANDER', value: 1 },
    get description() { return t('Al jugarla, suma 1 de poder a todas tus demás cartas de su fila.'); },
  },
  {
    id: 'c16',
    get name() { return t('Nigromante'); },
    cost: 2,
    power: 3,
    influencePattern: [[0, 1], [0, 2], [-1, 1]],
    ability: { type: 'DEBUFF_ENEMIES', value: 3 },
    get description() { return t('Al jugarla, resta 3 de poder a las cartas rivales de su patrón; si llegan a 0, se destruyen.'); },
  },
];

/** Devuelve la lista de problemas de una carta (vacía si es válida). */
export function validateCard(card: Card): string[] {
  const problems: string[] = [];
  if (typeof card.id !== 'string' || card.id.trim() === '') problems.push('id vacío');
  if (typeof card.name !== 'string' || card.name.trim() === '') problems.push('nombre vacío');
  if (!Number.isInteger(card.cost) || card.cost < MIN_COST || card.cost > MAX_COST) {
    problems.push(`coste ${String(card.cost)} fuera de ${MIN_COST}..${MAX_COST}`);
  }
  if (!Number.isInteger(card.power) || card.power < 0) problems.push(`poder ${String(card.power)} no es un entero >= 0`);
  if (!Array.isArray(card.influencePattern) || card.influencePattern.length === 0) {
    problems.push('patrón de influencia vacío');
    return problems;
  }
  const seen = new Set<string>();
  for (const offset of card.influencePattern) {
    const [dRow, dCol] = offset;
    if (!Number.isInteger(dRow) || !Number.isInteger(dCol)) { problems.push(`desplazamiento no entero [${String(dRow)}, ${String(dCol)}]`); continue; }
    if (dRow === 0 && dCol === 0) problems.push('el patrón no puede incluir la propia casilla [0, 0]');
    const key = `${dRow},${dCol}`;
    if (seen.has(key)) problems.push(`desplazamiento repetido [${key}]`);
    seen.add(key);
  }
  if (card.ability !== undefined) {
    if (!ABILITY_TYPES.includes(card.ability.type)) problems.push(`habilidad desconocida "${String(card.ability.type)}"`);
    if (!Number.isInteger(card.ability.value) || card.ability.value < 1) problems.push(`valor de habilidad ${String(card.ability.value)} no es un entero >= 1`);
  }
  return problems;
}
