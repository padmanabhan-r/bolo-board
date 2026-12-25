import { expect, test } from "vitest";
import { Ear, loudness, resample, split, toWav } from "../web/audio";

const tone = (seconds: number, rate: number, level = 0.5) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => level * Math.sin((2 * Math.PI * 200 * i) / rate));

test("speech is heard over room noise, and the quiet after it is counted", () => {
  const ear = new Ear();
  for (let i = 0; i < 20; i++) expect(ear.hear(0.004)).toBe(0);
  for (let i = 0; i < 10; i++) ear.hear(0.2);
  expect(ear.start).toBe(20);
  let quiet = 0;
  for (let i = 0; i < 6; i++) quiet = ear.hear(0.004);
  expect(quiet).toBe(6);
});
test("one click is not speech", () => {
  const ear = new Ear();
  ear.hear(0.4);
  ear.hear(0.003);
  expect(ear.start).toBeNull();
});
test("resampling keeps the length in seconds and the loudness", () => {
  const out = resample(tone(1, 48_000), 48_000, 16_000);
  expect(out.length).toBe(16_000);
  expect(loudness(out)).toBeCloseTo(loudness(tone(1, 48_000)), 2);
});
test("a long answer is cut in the pause, and nothing is lost", () => {
  const rate = 16_000;
  const samples = new Float32Array(40 * rate);
  samples.set(tone(25, rate), 0);
  samples.set(tone(14, rate), 26 * rate);
  const pieces = split(samples, 28, rate);
  expect(pieces.length).toBe(2);
  expect(pieces[0]!.length / rate).toBeGreaterThanOrEqual(25);
  expect(pieces[0]!.length / rate).toBeLessThanOrEqual(26);
  expect(pieces.reduce((n, p) => n + p.length, 0)).toBe(samples.length);
});
test("the WAV header describes the sound", async () => {
  const view = new DataView(await toWav(tone(1, 16_000)).arrayBuffer());
  expect(view.byteLength).toBe(44 + 32_000);
  expect(view.getUint32(24, true)).toBe(16_000);
  expect(view.getUint32(40, true)).toBe(32_000);
});
