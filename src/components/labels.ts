import { createContext, useContext } from 'react';
import type { PlayerId } from '../game/types.ts';
import { t } from '../i18n/index.ts';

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
  name: { get P1() { return t('Tú'); }, get AI() { return t('IA'); } },
  possessive: { get P1() { return t('tuya'); }, get AI() { return t('de la IA'); } },
  wins: { get P1() { return t('¡Ganas la partida!'); }, get AI() { return t('Gana la IA'); }, get draw() { return t('Empate'); } },
  played: { get P1() { return t('Jugaste'); }, get AI() { return t('La IA jugó'); } },
  passed: { get P1() { return t('Pasaste el turno.'); }, get AI() { return t('La IA pasó el turno.'); } },
  rowWins: { get P1() { return t('Ganas tú'); }, get AI() { return t('Gana la IA'); } },
  get rivalTurn() { return t('Turno del rival…'); },
  get finishedAction() { return t('Jugar de nuevo'); },
  get resetAction() { return t('Reiniciar'); },
  get resetConfirm() { return t('¿Reiniciar la partida? Se perderá la actual.'); },
};

/** Etiquetas de una partida online vista por quien juega con el id `P1` del motor (el anfitrión). */
export const ONLINE_LABELS: Labels = {
  name: { get P1() { return t('Tú'); }, get AI() { return t('Rival'); } },
  possessive: { get P1() { return t('tuya'); }, get AI() { return t('del rival'); } },
  wins: { get P1() { return t('¡Ganas la partida!'); }, get AI() { return t('Gana el rival'); }, get draw() { return t('Empate'); } },
  played: { get P1() { return t('Jugaste'); }, get AI() { return t('El rival jugó'); } },
  passed: { get P1() { return t('Pasaste el turno.'); }, get AI() { return t('El rival pasó el turno.'); } },
  rowWins: { get P1() { return t('Ganas tú'); }, get AI() { return t('Gana el rival'); } },
  get rivalTurn() { return t('Esperando jugada del rival...'); },
  get finishedAction() { return t('Volver al lobby'); },
  get resetAction() { return t('Abandonar'); },
  get resetConfirm() { return t('¿Abandonar la partida? El rival ganará por abandono y la sala se cerrará.'); },
};

export const LabelsContext = createContext<Labels>(VS_AI_LABELS);

export const useLabels = (): Labels => useContext(LabelsContext);
