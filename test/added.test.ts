import { expect, test } from "vitest";
import { added, bySentence, withoutLastSpace } from "../shared/added";
import { sentencesOf } from "../shared/sentences";

const SAID = "A vaccine shows your immune system a harmless piece of the virus. Your body learns to recognise it and makes antibodies.";

test("only the parts the learner did not say are marked as new", () => {
  const parts = added("A vaccine shows your immune system a harmless piece of the virus. Your body recognizes it and makes antibodies. Memory cells then stay for years.", SAID);
  expect(parts.map((p) => p.isNew)).toEqual([false, true]);
  expect(parts.map((p) => p.text).join("")).toBe("A vaccine shows your immune system a harmless piece of the virus. Your body recognizes it and makes antibodies. Memory cells then stay for years.");
});

test("an answer that is new from start to end is left unmarked", () => {
  expect(added("Plants turn sunlight into sugar. Leaves hold the chlorophyll.", SAID).some((p) => p.isNew)).toBe(false);
});

test("a new idea inside one of their own sentences is marked by itself", () => {
  const parts = added("A vaccine shows your immune system a harmless piece of the virus, and antigen-presenting cells carry it to lymphocytes. Your body learns to recognise it because memory stays behind.", SAID);
  expect(parts.filter((p) => p.isNew).map((p) => p.text.trim())).toEqual(["and antigen-presenting cells carry it to lymphocytes.", "because memory stays behind."]);
});

test("each sentence keeps its own marked parts, so it can be lit while it is read aloud", () => {
  const text = "A vaccine shows your immune system a harmless piece of the virus. Your body makes antibodies, and memory cells stay for years. That is why a second dose works faster.";
  const lines = bySentence(added(text, SAID), sentencesOf(text));
  expect(lines.map((runs) => runs.map((r) => r.text).join(""))).toEqual(["A vaccine shows your immune system a harmless piece of the virus. ", "Your body makes antibodies, and memory cells stay for years. ", "That is why a second dose works faster."]);
  expect(lines[0]!.some((r) => r.isNew)).toBe(false);
  expect(lines[1]!.filter((r) => r.isNew).map((r) => r.text)).toEqual(["and memory cells stay for years. "]);
  // The highlight stops at the full stop.
  expect(lines.map((runs) => withoutLastSpace(runs).map((r) => r.text).join(""))).toEqual(sentencesOf(text).map((line) => line.trim()));
});
