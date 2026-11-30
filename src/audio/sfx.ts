import { audioReady, isMuted, noiseBuffer } from './engine.ts';
import type { AudioGraph } from './engine.ts';
import { hz, noteHz } from './notes.ts';

export type SfxName = 'click' | 'select' | 'place' | 'draw' | 'pass' | 'buff' | 'debuff' | 'destroy' | 'evolve' | 'win' | 'lose' | 'tie' | 'reward' | 'newcard' | 'start';

interface Tone {
  readonly f: number;
  readonly dur: number;
  readonly at?: number;
  readonly type?: OscillatorType;
  readonly gain?: number;
  /** Frecuencia final si el sonido se desliza. */
  readonly to?: number;
}

interface Burst {
  readonly dur: number;
  readonly at?: number;
  readonly gain?: number;
  readonly filter: BiquadFilterType;
  readonly from: number;
  readonly to: number;
}

function tone(graph: AudioGraph, t0: number, spec: Tone): void {
  const { ctx } = graph;
  const start = t0 + (spec.at ?? 0);
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = spec.type ?? 'square';
  osc.frequency.setValueAtTime(spec.f, start);
  if (spec.to !== undefined) osc.frequency.exponentialRampToValueAtTime(spec.to, start + spec.dur);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(spec.gain ?? 0.1, start + 0.006);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + spec.dur);
  osc.connect(amp);
  amp.connect(graph.sfx);
  osc.start(start);
  osc.stop(start + spec.dur + 0.02);
}

function burst(graph: AudioGraph, t0: number, spec: Burst): void {
  const { ctx } = graph;
  const start = t0 + (spec.at ?? 0);
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = spec.filter;
  filter.frequency.setValueAtTime(spec.from, start);
  filter.frequency.exponentialRampToValueAtTime(spec.to, start + spec.dur);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(spec.gain ?? 0.2, start);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + spec.dur);
  source.connect(filter);
  filter.connect(amp);
  amp.connect(graph.sfx);
  source.start(start);
  source.stop(start + spec.dur + 0.02);
}

const run = (graph: AudioGraph, t0: number, tones: readonly Tone[]): void => {
  for (const spec of tones) tone(graph, t0, spec);
};

/** Cada efecto se sintetiza con osciladores y ruido: no hay ficheros que descargar y todo suena igual en cualquier navegador. */
const EFFECTS: Readonly<Record<SfxName, (graph: AudioGraph, t0: number) => void>> = {
  click: (graph, t0) => run(graph, t0, [{ f: 920, dur: 0.035, gain: 0.05 }]),
  select: (graph, t0) =>
    run(graph, t0, [
      { f: 660, dur: 0.05, gain: 0.07 },
      { f: 990, at: 0.045, dur: 0.07, gain: 0.07 },
    ]),
  place: (graph, t0) => {
    tone(graph, t0, { f: 190, to: 55, dur: 0.18, type: 'sine', gain: 0.5 });
    burst(graph, t0, { dur: 0.06, filter: 'highpass', from: 1400, to: 3000, gain: 0.16 });
    tone(graph, t0, { f: 520, to: 260, dur: 0.09, gain: 0.05 });
  },
  draw: (graph, t0) => {
    burst(graph, t0, { dur: 0.16, filter: 'bandpass', from: 700, to: 3200, gain: 0.2 });
    tone(graph, t0, { at: 0.12, f: 1480, dur: 0.06, type: 'triangle', gain: 0.07 });
  },
  pass: (graph, t0) =>
    run(graph, t0, [
      { f: 392, dur: 0.09, type: 'triangle', gain: 0.12 },
      { f: 294, at: 0.09, dur: 0.18, type: 'triangle', gain: 0.12 },
    ]),
  buff: (graph, t0) => run(graph, t0, ['C5', 'E5', 'G5', 'C6'].map((note, index) => ({ f: noteHz(note), at: index * 0.055, dur: 0.1, gain: 0.05 }))),
  debuff: (graph, t0) => {
    tone(graph, t0, { f: 560, to: 120, dur: 0.3, type: 'sawtooth', gain: 0.07 });
    burst(graph, t0, { dur: 0.12, filter: 'lowpass', from: 2200, to: 400, gain: 0.1 });
  },
  destroy: (graph, t0) => {
    burst(graph, t0, { dur: 0.32, filter: 'lowpass', from: 2400, to: 160, gain: 0.34 });
    tone(graph, t0, { f: 240, to: 40, dur: 0.38, type: 'sawtooth', gain: 0.12 });
  },
  evolve: (graph, t0) => {
    for (let step = 0; step < 10; step++) {
      tone(graph, t0, { f: hz(60 + step * 2), at: step * 0.07, dur: 0.1, gain: 0.04 + step * 0.004 });
      tone(graph, t0, { f: hz(72 + step * 2), at: step * 0.07 + 0.035, dur: 0.08, type: 'triangle', gain: 0.05 });
    }
    run(graph, t0, [
      ...['C5', 'E5', 'G5', 'C6'].map((note): Tone => ({ f: noteHz(note), at: 0.85, dur: 0.75, gain: 0.05 })),
      { f: noteHz('C3'), at: 0.85, dur: 0.75, type: 'triangle', gain: 0.18 },
    ]);
  },
  win: (graph, t0) =>
    run(graph, t0, [
      ...['C5', 'E5', 'G5', 'C6'].map((note, index): Tone => ({ f: noteHz(note), at: index * 0.11, dur: 0.12, gain: 0.07 })),
      ...['C5', 'E5', 'G5', 'C6'].map((note): Tone => ({ f: noteHz(note), at: 0.55, dur: 0.9, gain: 0.055 })),
      { f: noteHz('C3'), at: 0.55, dur: 0.9, type: 'triangle', gain: 0.2 },
    ]),
  lose: (graph, t0) =>
    run(graph, t0, [
      ...['A4', 'F4', 'D4'].map((note, index): Tone => ({ f: noteHz(note), at: index * 0.24, dur: 0.22, gain: 0.07 })),
      { f: noteHz('A3'), at: 0.72, dur: 0.9, type: 'triangle', gain: 0.18 },
      { f: noteHz('F3'), at: 0.72, dur: 0.9, gain: 0.04 },
    ]),
  tie: (graph, t0) =>
    run(graph, t0, [
      { f: noteHz('G4'), dur: 0.14, gain: 0.07 },
      { f: noteHz('G4'), at: 0.16, dur: 0.14, gain: 0.07 },
      { f: noteHz('E4'), at: 0.34, dur: 0.4, type: 'triangle', gain: 0.14 },
    ]),
  reward: (graph, t0) => run(graph, t0, [84, 88, 91, 96].map((midi, index): Tone => ({ f: hz(midi), at: index * 0.06, dur: 0.14, type: 'triangle', gain: 0.07 }))),
  newcard: (graph, t0) => {
    run(graph, t0, [79, 83, 86, 91, 95, 98].map((midi, index): Tone => ({ f: hz(midi), at: index * 0.07, dur: 0.16, type: 'triangle', gain: 0.07 })));
    run(graph, t0, ['G5', 'B5', 'D6', 'G6'].map((note): Tone => ({ f: noteHz(note), at: 0.5, dur: 0.8, gain: 0.04 })));
  },
  start: (graph, t0) =>
    run(graph, t0, [
      { f: noteHz('E5'), dur: 0.08, type: 'triangle', gain: 0.1 },
      { f: noteHz('B5'), at: 0.08, dur: 0.22, type: 'triangle', gain: 0.1 },
    ]),
};

/** Reproduce un efecto (`delay` en segundos). No hace nada si el juego está silenciado o el navegador aún no ha desbloqueado el audio. */
export function playSfx(name: SfxName, delay = 0): void {
  if (isMuted()) return;
  const graph = audioReady();
  if (graph === null) return;
  EFFECTS[name](graph, graph.ctx.currentTime + delay + 0.01);
}
