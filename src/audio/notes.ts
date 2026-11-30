const SEMITONES: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Número MIDI de una nota escrita como «A4», «C#5» o «Bb3». */
export function midiOf(name: string): number {
  const match = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (match === null) throw new Error(`Nota no válida: ${name}`);
  const [, letter, accidental, octave] = match;
  const shift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return (Number(octave) + 1) * 12 + SEMITONES[letter] + shift;
}

/** Frecuencia en hercios de un número MIDI (La4 = 440 Hz). */
export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Frecuencia de una nota escrita («A4»). */
export const noteHz = (name: string): number => hz(midiOf(name));
