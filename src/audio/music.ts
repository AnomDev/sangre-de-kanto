import { getVolume, isMusicMuted, isMuted, subscribeMuted } from './engine.ts';
import calmUrl from './dreamlike-minor-key.mp3';
import battleUrl from './shadow-strike.mp3';

/** Música de fondo: `calm` suena en todas las pantallas salvo el combate, donde suena `battle`. Las dos se repiten en bucle. */
export type MusicTrack = 'calm' | 'battle';

/** La música va por debajo de los efectos y los gritos: este es su nivel respecto al volumen general. */
const MUSIC_LEVEL = 0.45;
const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchend', 'click'] as const;

const SOURCES: Readonly<Record<MusicTrack, string>> = { calm: calmUrl, battle: battleUrl };

const elements = new Map<MusicTrack, HTMLAudioElement>();
let wanted: MusicTrack = 'calm';
let started = false;
let unlockInstalled = false;
let listening = false;

function element(track: MusicTrack): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  let audio = elements.get(track);
  if (audio === undefined) {
    audio = new Audio(SOURCES[track]);
    audio.loop = true;
    audio.preload = 'auto';
    elements.set(track, audio);
  }
  return audio;
}

const silent = (): boolean => isMuted() || isMusicMuted() || getVolume() <= 0 || (typeof document !== 'undefined' && document.hidden);

/** Pone en marcha la pista pedida y para la otra; también aplica el volumen y el silencio. */
function apply(): void {
  for (const track of Object.keys(SOURCES) as MusicTrack[]) {
    const audio = track === wanted ? element(track) : elements.get(track);
    if (audio === undefined || audio === null) continue;
    if (track !== wanted || silent() || !started) {
      if (!audio.paused) audio.pause();
      continue;
    }
    audio.volume = Math.min(1, Math.max(0, getVolume() * MUSIC_LEVEL));
    if (audio.paused) void audio.play().catch(() => undefined);
  }
}

function watch(): void {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  subscribeMuted(apply);
  document.addEventListener('visibilitychange', apply);
}

/** Cambia la pista que debe sonar. La de combate empieza siempre desde el principio. */
export function setMusic(track: MusicTrack): void {
  if (track === wanted) return;
  wanted = track;
  if (track === 'battle') {
    const audio = element('battle');
    if (audio !== null) audio.currentTime = 0;
  }
  apply();
}

export function currentMusic(): MusicTrack {
  return wanted;
}

/** Los navegadores no dejan sonar nada hasta que el jugador toca la página: la música arranca con su primer gesto (y se reintenta con los siguientes si el primero no bastó). */
export function installMusicUnlock(): void {
  if (typeof window === 'undefined' || unlockInstalled) return;
  unlockInstalled = true;
  watch();
  const unlock = (): void => {
    started = true;
    apply();
  };
  for (const type of UNLOCK_EVENTS) window.addEventListener(type, unlock, { capture: true, passive: true });
}
