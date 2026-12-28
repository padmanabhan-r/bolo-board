import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { isShape, type Drawing } from "../shared/drawing";
import type { Scene } from "../shared/lesson";
import { NARROW, faultsOf, tall } from "../shared/tall";

const ready = Object.values(JSON.parse(readFileSync("data/drawings.json", "utf8")) as Record<string, Drawing | { drawing: Drawing }>).map((d) => ("drawing" in d ? d.drawing : d));
const lessonOf = (folder: string) => {
  const scenes = JSON.parse(readFileSync(`public/samples/${folder}/lesson.json`, "utf8")) as Scene[];
  const board = scenes.flatMap((s) => s.events).find((e) => e.type === "board");
  return (board as { board: { drawing: Drawing } }).board.drawing;
};
const samples = ["real/en-IN", "real/hi-IN", ...readdirSync("public/samples").filter((name) => /^[a-z]{2}-IN$/.test(name))].map(lessonOf);
const laid = [...samples, ...ready].map((from) => ({ from, to: tall(from) })).filter((d): d is { from: Drawing; to: Drawing } => d.to !== null);

test("every sample lesson can be read down a phone", () => {
  expect(samples.map((s) => tall(s)?.width)).toEqual(samples.map(() => NARROW));
});

test("on a phone nothing overlaps, no arrow runs through a part, and all the words fit", () => {
  expect(laid.length).toBeGreaterThan(60);
  expect(laid.flatMap(({ from, to }) => faultsOf(to).map((fault) => `${from.title}: ${fault}`))).toEqual([]);
});

test("the tutor still finds each part: every item keeps its place in the list, and its name", () => {
  for (const { from, to } of laid) {
    expect(to.items.length).toBe(from.items.length);
    expect(to.items.map((i) => isShape(i) && i.id)).toEqual(from.items.map((i) => isShape(i) && i.id));
  }
});

test("the numbered marks in the RAG lesson stay on their pictures", () => {
  const marks = (d: Drawing) => d.items.filter((i) => i.kind === "raw" && i.svg.includes("#D0443A")).length;
  const rag = lessonOf("en-IN");
  expect(marks(rag)).toBe(3);
  expect(marks(tall(rag)!)).toBe(3);
});

test("a drawing with loose artwork stays as it was drawn", () => {
  expect(tall({ title: "", caption: "", width: 900, height: 400, items: [{ kind: "raw", svg: "<circle/>" }, { kind: "box", id: "a", x: 0, y: 80, w: 90, h: 40, role: "data", label: "A" }] })).toBeNull();
});
