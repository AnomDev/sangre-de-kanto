import { createContext, useContext } from 'react';
import type { PlayerId } from '../game/types.ts';

/** Textos que dependen de contra quién se juega: la IA (modo local) o una persona (modo online). Se indexan por el id del motor. */
export interface Labels {
  /** Nombre corto de cada jugador en marcadores y casillas. */
  readonly name: Readonly<Record<PlayerId, string>>;
  /** Quién es el dueño de una casilla, para lectores de pantalla ("tuya", "de la IA"). */
  readonly possessive: Readonly<Record<PlayerId, string>>;
  /** Titular del resumen final, por ganador. */
  readonly wins: Readonly<Record<PlayerId | 'draw', string>>;
  /** Frase de la barra de estado cuando ese jugador juega una carta ("Jugaste", "La IA jugó"). */
  readonly played: Readonly<Record<PlayerId, string>>;
  /** Frase de la barra de estado cuando ese jugador pasa. */
  readonly passed: Readonly<Record<PlayerId, string>>;
  /** Resultado de una fila en la tabla final, por ganador. */
  readonly rowWins: Readonly<Record<PlayerId, string>>;
  /** Titular de la barra de estado mientras el rival piensa. */
  readonly rivalTurn: string;
  /** Botón de la partida terminada. */
  readonly finishedAction: string;
  /** Botón que abandona o reinicia una partida en curso, y la pregunta de confirmación. */
  readonly resetAction: string;
  readonly resetConfirm: string;
}

export const VS_AI_LABELS: Labels = {
  name: { P1: 'Tú', AI: 'IA' },
  possessive: { P1: 'tuya', AI: 'de la IA' },
  wins: { P1: '¡Ganas la partida!', AI: 'Gana la IA', draw: 'Empate' },
  played: { P1: 'Jugaste', AI: 'La IA jugó' },
  passed: { P1: 'Pasaste el turno.', AI: 'La IA pasó el turno.' },
  rowWins: { P1: 'Ganas tú', AI: 'Gana la IA' },
  rivalTurn: 'Turno del rival…',
  finishedAction: 'Jugar de nuevo',
  resetAction: 'Reiniciar',
  resetConfirm: '¿Reiniciar la partida? Se perderá la actual.',
};

/** Etiquetas de una partida online vista por quien juega con el id `P1` del motor (el anfitrión). */
export const ONLINE_LABELS: Labels = {
  name: { P1: 'Tú', AI: 'Rival' },
  possessive: { P1: 'tuya', AI: 'del rival' },
  wins: { P1: '¡Ganas la partida!', AI: 'Gana el rival', draw: 'Empate' },
  played: { P1: 'Jugaste', AI: 'El rival jugó' },
  passed: { P1: 'Pasaste el turno.', AI: 'El rival pasó el turno.' },
  rowWins: { P1: 'Ganas tú', AI: 'Gana el rival' },
  rivalTurn: 'Esperando jugada del rival...',
  finishedAction: 'Volver al lobby',
  resetAction: 'Abandonar',
  resetConfirm: '¿Abandonar la partida? El rival ganará por abandono y la sala se cerrará.',
};

export const LabelsContext = createContext<Labels>(VS_AI_LABELS);

export const useLabels = (): Labels => useContext(LabelsContext);
