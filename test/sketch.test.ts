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

const small = ["title Cache", "caption Reuse", "box a 60 100 120 60 data | Query", "box b 260 100 120 60 compute | Attend", "box c 460 100 120 60 model | Token", "arrow a -> b data", "arrow b -> c data"];
test("a name used twice is a slip, not a lost drawing", () => {
  const { drawing, problems, mess } = readSketch([...small, "box a 60 300 120 60 data | Query again"].join("\n"));
  expect(drawing).not.toBeNull();
  expect(problems.join()).toContain("used twice");
  const arrow = drawing!.items.find((i) => i.kind === "arrow")!;
  expect(arrow.points[0]![1]).toBeLessThan(200);
  expect(mess).toBeGreaterThan(readSketch(small.join("\n")).mess);
});
test("an arrow that carries a place and size also draws the box it points to", () => {
  const { drawing, problems } = readSketch([...small, "arrow b -> ff 260 260 150 62 model | Feed-forward | one token"].join("\n"));
  expect(problems).toEqual([]);
  const shape = drawing!.items.find((i) => i.kind === "box" && i.id === "ff");
  expect(shape).toMatchObject({ label: "Feed-forward", lines: ["one token"] });
  expect(drawing!.items.filter((i) => i.kind === "arrow")).toHaveLength(3);
});
test("a drawing that says too little, or whose arrows mostly lead nowhere, is refused", () => {
  expect(readSketch(small.slice(0, 4).join("\n")).drawing).toBeNull();
  expect(readSketch([...small.slice(0, 5), "arrow a -> x data", "arrow y -> b data", "arrow a -> b data"].join("\n")).drawing).toBeNull();
});

test("parts that stand on one side of a region move to its middle", () => {
  const { drawing } = readSketch(`title Two halves
region 40 90 400 320 data | BEFORE
box one 60 130 140 60 data | One
box two 60 260 140 60 data | Two
region 460 90 400 320 output | AFTER
box three 480 130 140 60 output | Three
arrow one -> two
arrow two -> three`);
  const [before, after] = drawing!.items.filter((i) => i.kind === "region");
  const middle = (b: { x: number; w: number }) => b.x + b.w / 2;
  const at = (id: string) => middle(drawing!.items.filter(isShape).find((s) => s.id === id)!);
  expect(Math.abs(at("one") - middle(before!))).toBeLessThan(2);
  expect(at("two")).toBe(at("one"));
  expect(Math.abs(at("three") - middle(after!))).toBeLessThan(2);
});
