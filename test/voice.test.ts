import { expect, test } from "vitest";
import { tipFor, voiceOf, type Word } from "../shared/voice";

/** Half a second a word. A number is a silence, in seconds. */
function say(...parts: (string | number)[]): Word[] {
  let at = 0;
  return parts.flatMap((part) => {
    if (typeof part === "number") return (at += part), [];
    return part.split(" ").map((text) => ({ text, start: at, end: (at += 0.5) }));
  });
}
const CALM = "so the index maps each word to its row";

test("pace, the longest pause and the ums are counted from the words", () => {
  // 9 words and 2 ums in 5.5 s of talking, with 3.1 s of silence.
  expect(voiceOf([say("Um, so the index", 3.1, "maps uh, each word to its row.")])).toEqual({ pace: 63, pause: 3.1, fillers: 2 });
});
test("the gap between two clips is not a pause, because each clip has its own clock", () => {
  expect(voiceOf([say(CALM), say(CALM)])).toEqual({ pace: 120, pause: 0, fillers: 0 });
});
test("words that only look like an um are left alone", () => {
  expect(voiceOf([say("umbrella error amount ahead human hum a I summer")])!.fillers).toBe(0);
});
test("a very short answer, or one without times, says nothing about how it sounded", () => {
  expect(voiceOf([say("It finds things")])).toBeUndefined();
  expect(voiceOf([[], []])).toBeUndefined();
  expect(voiceOf([])).toBeUndefined();
});
test("there is one tip at most, and none for a steady answer", () => {
  expect(tipFor({ pace: 120, pause: 1, fillers: 1 })).toBe("");
  expect(tipFor({ pace: 190, pause: 3.4, fillers: 6 })).toContain("the next step is");
  expect(tipFor({ pace: 190, pause: 1, fillers: 6 })).toContain("breath");
  expect(tipFor({ pace: 190, pause: 1, fillers: 0 })).toContain("slow down");
});
