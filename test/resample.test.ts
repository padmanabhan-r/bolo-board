import { describe, expect, it } from "vitest";
import { resampler } from "../web/resample";

const tone = (length: number) => Float32Array.from({ length }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / 16000));
const inPieces = (voice: Float32Array, size: number, to: number) => {
  const convert = resampler();
  const out: number[] = [];
  for (let i = 0; i < voice.length; i += size) out.push(...convert(voice.subarray(i, i + size), 16000, to));
  return out;
};

describe("a voice that arrives in pieces", () => {
  for (const to of [48000, 44100]) {
    it(`has no click where the pieces meet, at ${to}`, () => {
      const out = inPieces(tone(16000), 1600, to);
      expect(Math.abs(out.length - to)).toBeLessThan(10);
      // The largest step a 440 Hz tone can take between two samples, with a little room.
      const largest = 0.5 * 2 * Math.PI * (440 / to) * 1.1;
      for (let i = 20; i < out.length; i++) expect(Math.abs(out[i]! - out[i - 1]!)).toBeLessThan(largest);
    });
  }

  it("sounds the same whatever size the pieces are", () => {
    const whole = inPieces(tone(8000), 8000, 48000);
    const pieces = inPieces(tone(8000), 160, 48000);
    expect(Math.abs(pieces.length - whole.length)).toBeLessThan(2);
    for (let i = 0; i < Math.min(pieces.length, whole.length); i++) expect(pieces[i]).toBeCloseTo(whole[i]!, 5);
  });
});
