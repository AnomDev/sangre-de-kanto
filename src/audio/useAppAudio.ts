import { useEffect } from 'react';
import { installAudioUnlock, isMuted, setMuted } from './engine.ts';
import { installMusicUnlock } from './music.ts';
import { playSfx } from './sfx.ts';

/** Elementos cuyo clic ya tiene su propio sonido (las cartas de la mano, las casillas del tablero y el botón de sonido). */
const SILENT_CLICKS = '[data-card], [data-cell], [data-sound-toggle]';

/** Sonidos generales de la aplicación: desbloquea el audio con el primer gesto, un «clic» en cada botón y la tecla M para silenciar. */
export function useAppAudio(): void {
  useEffect(() => {
    installAudioUnlock();
    installMusicUnlock();
    const onClick = (event: MouseEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest('button');
      if (button === null || button.disabled || button.closest(SILENT_CLICKS) !== null) return;
      playSfx('click');
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key.toLowerCase() !== 'm' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const muted = isMuted();
      setMuted(!muted);
      if (muted) playSfx('select');
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
}
