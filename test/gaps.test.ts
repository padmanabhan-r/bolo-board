import { expect, test } from "vitest";
import sample from "../public/samples/real/en-IN/lesson.json";
import { shapesOf, type Drawing } from "../shared/drawing";
import type { Scene } from "../shared/lesson";
import { COVERED, SAID, TALL, WIDE } from "../web/gaps";

const [asked, answered] = sample as unknown as Scene[];
const names = (drawing: Drawing) => shapesOf(drawing).map((s) => `${s.id}: ${s.label}`).sort();

test("the front page tells the truth about the sample lesson", () => {
  expect(SAID.map((s) => s.words).join("")).toBe(answered!.heard);
  const marks = answered!.events.find((e) => e.type === "marks");
  expect(marks).toMatchObject({ marks: { covered: COVERED } });
  const board = asked!.events.findLast((e) => e.type === "board");
  if (board?.type !== "board" || board.board?.kind !== "sketch") throw new Error("The sample has no drawing");
  expect(names(WIDE)).toEqual(names(board.board.drawing));
  expect(names(TALL)).toEqual(names(WIDE));
});
