import { expect, test } from "vitest";
import drawings from "../data/drawings.json";
import { isShape, type Drawing } from "../shared/drawing";
import { readSketch, toSketch } from "../shared/sketch";
import { SKETCH } from "./fakes";

const library = Object.values(drawings as unknown as Record<string, Drawing>);
const shapes = (d: Drawing) => d.items.filter(isShape);

test("a sketch becomes shapes, arrows, a title and a caption", () => {
  const { drawing, problems } = readSketch(SKETCH);
  expect(problems).toEqual([]);
  expect(drawing).toMatchObject({ title: "RAG: answer from your own data", caption: "Follow the question from left to right." });
  expect(shapes(drawing!).map((s) => [s.kind, s.id, s.label])).toEqual([
    ["pill", "question", "Question"],
    ["cylinder", "search", "Search"],
    ["box", "answer", "Answer"],
  ]);
  expect(drawing!.items.filter((i) => i.kind === "arrow")).toHaveLength(2);
});

test("one arrow to nowhere is left out, and counts against the sketch", () => {
  const stray = readSketch(SKETCH.replace("-> answer", "-> writer"));
  expect(stray.drawing!.items.filter((i) => i.kind === "arrow")).toHaveLength(1);
  expect(stray.mess).toBeGreaterThan(readSketch(SKETCH).mess);
});

test("several arrows to nowhere are explained to whoever drew them", () => {
  const { drawing, problems } = readSketch(SKETCH.replace(/arrow \w+/g, "arrow writer"));
  expect(drawing).toBeNull();
  expect(problems.join()).toContain("writer");
});

test("shapes that were drawn on top of each other are moved apart", () => {
  const { drawing } = readSketch(SKETCH.replace("answer 560 200", "answer 350 200"));
  const [, search, answer] = shapes(drawing!);
  expect(answer!.x >= search!.x + search!.w || answer!.y >= search!.y + search!.h).toBe(true);
});

test("a maths bar inside a label is not a separator", () => {
  const { drawing } = readSketch(SKETCH.replace("| Answer", "| P(y|x)"));
  expect(shapes(drawing!)[2]!.label).toBe("P(y|x)");
});

test("nothing is drawn outside the board", () => {
  const { drawing } = readSketch(SKETCH);
  for (const s of shapes(drawing!)) {
    expect(s.x).toBeGreaterThanOrEqual(0);
    expect(s.x + s.w).toBeLessThanOrEqual(drawing!.width);
    expect(s.y + s.h).toBeLessThanOrEqual(drawing!.height);
  }
});

test("nearly every finished diagram survives being written as a sketch and read back", () => {
  const survived = library.filter((d) => readSketch(toSketch(d)).drawing).length;
  expect(library).toHaveLength(148);
  expect(survived).toBeGreaterThanOrEqual(140);
});
