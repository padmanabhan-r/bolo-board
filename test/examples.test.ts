import { existsSync, statSync } from "node:fs";
import { expect, test } from "vitest";
import examples from "../web/examples.json";
import { linesFrom } from "../worker/live";

test("the example interview is one the app could have saved", () => {
  const { lines, said, stronger } = examples.call;
  expect(linesFrom(lines)).toEqual(lines);
  expect(new Set(lines.map((l) => l.who))).toEqual(new Set(["you", "interviewer"]));
  expect(said && stronger).toBeTruthy();
});

test("the example clip plays in English first, then in Hindi", () => {
  expect(examples.clip.map((c) => c.language)).toEqual(["en-IN", "hi-IN"]);
  for (const { sound, words } of examples.clip) {
    expect(existsSync(`public${sound}`) && statSync(`public${sound}`).size).toBeGreaterThan(50_000);
    expect(words.length).toBeGreaterThan(100);
  }
});
