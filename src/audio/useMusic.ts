import { useEffect } from 'react';
import { setMusic } from './music.ts';
import type { MusicTrack } from './music.ts';

/** Mientras el componente está en pantalla suena `track`; al salir vuelve la música tranquila del resto del juego. */
export function useMusic(track: MusicTrack): void {
  useEffect(() => {
    setMusic(track);
    return () => setMusic('calm');
  }, [track]);
}
