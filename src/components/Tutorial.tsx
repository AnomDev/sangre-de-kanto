import { useState } from 'react';
import { useTutorial } from '../hooks/useTutorial.ts';
import type { Card } from '../game/types.ts';
import { DuelScreen } from './DuelScreen.tsx';
import { TutorialGuide } from './TutorialGuide.tsx';
import { t } from '../i18n/index.ts';

interface TutorialProps {
  /** La Pokédex del juego: de ella salen las cartas fijas de la práctica. */
  readonly catalog: readonly Card[];
  /** Se ofrece «No volver a mostrar» (solo mientras el tutorial se abre solo al arrancar). */
  readonly askToHide?: boolean;
  /**
   * Se sale del tutorial. `markSeen` es true si hay que dejar de abrirlo solo al arrancar: se terminó la lección básica o se saltó con «No volver a mostrar» marcada.
   * Saltarlo sin marcarla (o salir por la cabecera a medias) no lo marca: volverá a salir la próxima vez.
   */
  readonly onExit: (markSeen: boolean) => void;
}

/**
 * Tutorial con el Profesor Oak. Es la pantalla de partida de siempre, con manos fijas y un rival guionizado que juega despacio. No reclama premios ni guarda estadísticas:
 * no recibe ni la colección ni la cuenta, así que no puede tocarlas.
 */
export function Tutorial({ catalog, askToHide = false, onExit }: TutorialProps) {
  const tutorial = useTutorial(catalog);
  const [hide, setHide] = useState(false);
  const markSeen = hide && askToHide;
  const speaks = tutorial.step.kind === 'say' || tutorial.step.kind === 'end';
  return (
    <DuelScreen
      duel={tutorial.duel}
      onRestart={() => onExit(true)}
      onReset={tutorial.restart}
      onExit={() => onExit(tutorial.basicsDone || markSeen)}
      summaryRestartLabel={t('¡A jugar!')}
      playableCards={tutorial.playableCards}
      hideSummary
      notices={
        <TutorialGuide
          text={tutorial.text}
          canAdvance={tutorial.canAdvance}
          isEnd={tutorial.step.kind === 'end'}
          hasNextLesson={tutorial.hasNextLesson}
          modal={speaks && tutorial.ready}
          lessonNumber={tutorial.lessonNumber}
          lessonCount={tutorial.lessonCount}
          askToHide={askToHide}
          hide={hide}
          onToggleHide={() => setHide((value) => !value)}
          onAdvance={tutorial.advance}
          onNextLesson={tutorial.nextLesson}
          onFinish={() => onExit(true)}
          onSkip={() => onExit(markSeen)}
        />
      }
    />
  );
}
