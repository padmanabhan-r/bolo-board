// Turning microphone samples into the short WAV files the server takes.
import { SAMPLE_RATE } from "../shared/lesson";

export const loudness = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / (samples.length || 1));

/** Hears when someone starts and stops talking, over whatever noise is in the room. */
export class Ear {
  /** Chunk numbers, once speech has been heard. */
  start: number | null = null;
  end = 0;
  #floor = 0.01;
  #run = 0;
  #count = 0;

  /** Feed one chunk. Returns how many chunks of quiet there have been since the last word. */
  hear(level: number): number {
    const n = this.#count++;
    const loud = level > Math.max(0.01, this.#floor * 2.6);
    this.#floor = loud ? this.#floor * 1.002 : this.#floor * 0.9 + level * 0.1;
    this.#run = loud ? this.#run + 1 : 0;
    if (this.#run >= 3) {
      this.start ??= n - 2;
      this.end = n;
    }
    return this.start === null ? 0 : n - this.end;
  }
  get heard() {
    return this.#count;
  }
}

export function resample(samples: Float32Array, from: number, to = SAMPLE_RATE): Float32Array {
  if (from === to) return samples;
  const step = from / to;
  const out = new Float32Array(Math.floor(samples.length / step));
  for (let i = 0; i < out.length; i++) {
    // Averaging what falls into each new sample keeps high notes from folding back as noise.
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j] ?? 0;
    out[i] = sum / (end - start);
  }
  return out;
}

/** Cuts a long answer into pieces of at most `longest` seconds, at the quietest moment near the end of each. */
export function split(samples: Float32Array, longest: number, rate = SAMPLE_RATE): Float32Array[] {
  const pieces: Float32Array[] = [];
  const window = Math.round(rate * 0.15);
  let start = 0;
  while (samples.length - start > longest * rate) {
    const last = start + longest * rate;
    let cut = last;
    let quietest = Infinity;
    for (let at = last - rate * 7; at + window <= last; at += window) {
      const level = loudness(samples.subarray(at, at + window));
      if (level < quietest) [quietest, cut] = [level, at + (window >> 1)];
    }
    pieces.push(samples.subarray(start, cut));
    start = cut;
  }
  pieces.push(samples.subarray(start));
  return pieces;
}

export function toWav(samples: Float32Array, rate = SAMPLE_RATE): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const word = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  word(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Blob([view.buffer as ArrayBuffer], { type: "audio/wav" });
}

export class ClipError extends Error {
  constructor(readonly problem: "too_big" | "no_sound") {
    super(problem);
  }
}
const MAX_RECORDING_BYTES = 25_000_000;
/** The first seconds of any recording or video, as a WAV with one channel. */
export async function cutClip(file: File, seconds: number): Promise<Blob> {
  if (file.size > MAX_RECORDING_BYTES) throw new ClipError("too_big");
  // Decoding in a context of this rate also resamples.
  const sound = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await file.arrayBuffer()).catch(() => null);
  if (!sound?.length) throw new ClipError("no_sound");
  const samples = new Float32Array(Math.min(sound.length, Math.floor(seconds) * SAMPLE_RATE));
  for (let c = 0; c < sound.numberOfChannels; c++) sound.getChannelData(c).subarray(0, samples.length).forEach((s, i) => (samples[i]! += s / sound.numberOfChannels));
  if (loudness(samples) < 0.0005) throw new ClipError("no_sound");
  return toWav(samples);
}
