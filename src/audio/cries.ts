import { getVolume, isMuted } from './engine.ts';

/** Los gritos de cada Pokémon los publica PokéAPI (campo `cries` de /pokemon/{id}) en su repositorio de GitHub; la URL solo depende del número de Pokédex. */
const CRIES_BASE = 'https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon';
/**
 * Volumen de los gritos (0 a 1). Son grabaciones de PokéAPI con mucho nivel, que no pasan por la mezcla de los efectos (esa lleva su propio volumen general y un limitador),
 * así que a 0,6 tapaban todo lo demás. 0,25 los deja a la altura de los efectos y del resto del juego. Subir o bajar este número es lo único que hace falta para retocarlo.
 */
export const CRY_VOLUME = 0.25;
const MAX_ID = 1025;

type CrySet = 'legacy' | 'latest';

/** `legacy` son los gritos de los juegos clásicos (los de Rojo y Azul, para los 151 de Kanto); `latest` los de las entregas actuales. */
export const cryUrl = (id: number, set: CrySet = 'legacy'): string => `${CRIES_BASE}/${set}/${id}.ogg`;

interface CryClip {
  readonly element: HTMLAudioElement;
  wanted: boolean;
}

const clips = new Map<number, CryClip>();

const validId = (id: number): boolean => Number.isInteger(id) && id >= 1 && id <= MAX_ID;

function clipFor(id: number): CryClip {
  const known = clips.get(id);
  if (known !== undefined) return known;
  const element = new Audio();
  element.preload = 'auto';
  element.volume = CRY_VOLUME * getVolume();
  const clip: CryClip = { element, wanted: false };
  let usingLatest = false;
  element.addEventListener('error', () => {
    if (usingLatest) return;
    usingLatest = true;
    element.src = cryUrl(id, 'latest');
    element.load();
    if (clip.wanted) element.play().catch(() => undefined);
  });
  element.src = cryUrl(id);
  clips.set(id, clip);
  return clip;
}

/** Descarga de antemano los gritos de estos Pokémon para que suenen al instante cuando se jueguen. */
export function preloadCries(ids: readonly number[]): void {
  if (typeof Audio === 'undefined') return;
  for (const id of ids) if (validId(id)) clipFor(id);
}

/** Reproduce el grito del Pokémon con ese número de Pokédex (nada si el juego está silenciado o el navegador no lo puede reproducir). */
export function playCry(id: number): void {
  if (typeof Audio === 'undefined' || !validId(id) || isMuted()) return;
  const clip = clipFor(id);
  clip.wanted = true;
  try {
    clip.element.currentTime = 0;
  } catch {
    // el clip aún no tiene metadatos: empieza desde el principio igualmente
  }
  clip.element.volume = CRY_VOLUME * getVolume();
  clip.element.play().catch(() => undefined);
}
