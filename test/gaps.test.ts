import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import hindi from "../public/samples/real/hi-IN/lesson.json";
import sample from "../public/samples/real/en-IN/lesson.json";
import { shapesOf, type Drawing } from "../shared/drawing";
import type { Scene } from "../shared/lesson";
import { sinceFirst } from "../shared/tries";
import { COVERED, SAID, TALL, WIDE } from "../web/gaps";

const [asked, answered] = sample as unknown as Scene[];
const names = (drawing: Drawing) => shapesOf(drawing).map((s) => `${s.id}: ${s.label}`).sort();

test("the front page tells the truth about the sample lesson", () => {
  expect(SAID.map((s) => s.words).join("")).toBe(answered!.heard);
  const marks = answered!.events.find((e) => e.type === "marks");
  expect([...marks!.marks!.covered!].sort()).toEqual([...COVERED].sort());
  const board = asked!.events.findLast((e) => e.type === "board");
  if (board?.type !== "board" || board.board?.kind !== "sketch") throw new Error("The sample has no drawing");
  expect(names(WIDE)).toEqual(names(board.board.drawing));
  expect(names(TALL)).toEqual(names(WIDE));
});

test.each([["English", sample], ["Hindi", hindi]])("the second try in the %s sample adds parts to the same drawing", (_, saved) => {
  const scenes = saved as unknown as Scene[];
  expect(scenes.map((s) => s.kind)).toEqual(["ask", "practice", "practice"]);
  const board = scenes[0]!.events.findLast((e) => e.type === "board")!.board;
  const [first, again] = scenes.slice(1).map((s) => s.events.find((e) => e.type === "marks")!.marks);
  const { parts, added } = sinceFirst(first!, again!, board);
  expect(parts!.now).toBeGreaterThan(parts!.before);
  expect(added.length).toBeGreaterThan(0);
  expect(again!.total).toBeGreaterThan(first!.total);
  for (const { voice, clips, events } of scenes) {
    for (const name of [voice, ...clips]) expect(existsSync(`public/samples/${name}.mp3`), name).toBe(true);
    expect(events.filter((e) => e.type === "say")).toHaveLength(clips.length);
  }
});
