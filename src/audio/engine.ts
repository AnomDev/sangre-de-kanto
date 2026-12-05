const STORAGE_KEY = 'sangre_de_kanto_sonido';
const MUSIC_KEY = 'sangre_de_kanto_musica';
const VOLUME_KEY = 'sangre_de_kanto_volumen';
const MASTER_LEVEL = 0.9;
const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchend', 'click'] as const;

/** Nodos de la mezcla: los efectos van a un bus que pasa por el volumen general y un limitador. */
export interface AudioGraph {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly sfx: GainNode;
}

type AudioContextConstructor = typeof AudioContext;

let graph: AudioGraph | null = null;
let muted: boolean | null = null;
let musicMuted: boolean | null = null;
let volume: number | null = null;
let unlockInstalled = false;
const listeners = new Set<() => void>();
const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'off';
  } catch {
    return false;
  }
}

/** El jugador ha silenciado el juego (se recuerda entre sesiones). */
export function isMuted(): boolean {
  if (muted === null) muted = readMuted();
  return muted;
}

export function subscribeMuted(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readMusicMuted(): boolean {
  try {
    return window.localStorage.getItem(MUSIC_KEY) === 'off';
  } catch {
    return false;
  }
}

/**
 * El jugador ha silenciado solo la música (se recuerda entre sesiones). Los efectos y los gritos de los Pokémon siguen sonando. Es independiente de `isMuted`: si el
 * sonido general está silenciado, tampoco suena la música aunque esta opción esté desactivada.
 */
export function isMusicMuted(): boolean {
  if (musicMuted === null) musicMuted = readMusicMuted();
  return musicMuted;
}

/** Silencia o devuelve solo la música de fondo; no toca los efectos ni los gritos. */
export function setMusicMuted(next: boolean): void {
  musicMuted = next;
  try {
    window.localStorage.setItem(MUSIC_KEY, next ? 'off' : 'on');
  } catch {
    // sin almacenamiento: el ajuste solo dura esta sesión
  }
  for (const listener of listeners) listener();
}

function readVolume(): number {
  try {
    const raw = window.localStorage.getItem(VOLUME_KEY);
    const value = raw === null ? 1 : Number(raw);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
  } catch {
    return 1;
  }
}

/** Volumen general del juego, de 0 a 1 (se recuerda entre sesiones). Es independiente de silenciar: al reactivar el sonido vuelve a este nivel. */
export function getVolume(): number {
  if (volume === null) volume = readVolume();
  return volume;
}

/** Cambia el volumen general (0 a 1): afecta a los efectos y a los gritos, y se recuerda entre sesiones. */
export function setVolume(next: number): void {
  volume = Math.min(1, Math.max(0, Number.isFinite(next) ? next : 1));
  try {
    window.localStorage.setItem(VOLUME_KEY, String(volume));
  } catch {
    // sin almacenamiento: el ajuste solo dura esta sesión
  }
  if (graph !== null && !isMuted()) graph.master.gain.setTargetAtTime(MASTER_LEVEL * volume, graph.ctx.currentTime, 0.03);
  for (const listener of listeners) listener();
}

export function setMuted(next: boolean): void {
  muted = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? 'off' : 'on');
  } catch {
    // sin almacenamiento: el ajuste solo dura esta sesión
  }
  if (graph !== null) graph.master.gain.setTargetAtTime(next ? 0 : MASTER_LEVEL * getVolume(), graph.ctx.currentTime, 0.03);
  for (const listener of listeners) listener();
}

/** Crea la mezcla la primera vez que se pide; null si el navegador no tiene Web Audio. */
export function getGraph(): AudioGraph | null {
  if (graph !== null) return graph;
  if (typeof window === 'undefined') return null;
  const Constructor: AudioContextConstructor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  if (Constructor === undefined) return null;
  try {
    const ctx = new Constructor();
    const master = ctx.createGain();
    master.gain.value = isMuted() ? 0 : MASTER_LEVEL * getVolume();
    const limiter = ctx.createDynamicsCompressor();
    master.connect(limiter);
    limiter.connect(ctx.destination);
    const sfx = ctx.createGain();
    sfx.connect(master);
    graph = { ctx, master, sfx };
    document.addEventListener('visibilitychange', () => {
      if (graph === null) return;
      if (document.hidden) void graph.ctx.suspend().catch(() => undefined);
      else void graph.ctx.resume().catch(() => undefined);
    });
    return graph;
  } catch {
    return null;
  }
}

/** El audio está listo para sonar (el navegador ya lo ha desbloqueado con un gesto del jugador). */
export function audioReady(): AudioGraph | null {
  const current = getGraph();
  return current !== null && current.ctx.state === 'running' ? current : null;
}

/** Los navegadores no dejan sonar nada hasta que el jugador toca la página: se prepara el audio con su primer gesto. */
export function installAudioUnlock(): void {
  if (typeof window === 'undefined' || unlockInstalled) return;
  unlockInstalled = true;
  const unlock = (): void => {
    const current = getGraph();
    if (current === null) return;
    void current.ctx.resume().then(() => {
      if (current.ctx.state !== 'running') return;
      for (const type of UNLOCK_EVENTS) window.removeEventListener(type, unlock, true);
    }, () => undefined);
  };
  for (const type of UNLOCK_EVENTS) window.addEventListener(type, unlock, { capture: true, passive: true });
}

/** Un segundo de ruido blanco, reutilizado por los golpes de percusión y los efectos. */
export function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseCache.get(ctx);
  if (cached !== undefined) return cached;
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;
  noiseCache.set(ctx, buffer);
  return buffer;
}
