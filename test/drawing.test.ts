import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { captionOf, isShape, shapesOf, type Drawing } from "../shared/drawing";
import { enlarge, fits } from "../shared/enlarge";
import { planFor } from "../shared/follow";
import { LANGUAGES } from "../shared/languages";
import type { Scene } from "../shared/lesson";
import { readSketch } from "../shared/sketch";
import { sketch } from "../worker/draw";

const { drawing } = readSketch(`title Search
caption One.
pill question 40 200 140 50 human | Question
cylinder search 300 190 140 80 data | Vector index | nearest chunks
box answer 560 200 140 60 model | Answer
arrow question -> search
arrow search -> answer | chunks`);
const library = Object.values(JSON.parse(readFileSync("data/drawings.json", "utf8")) as Record<string, Drawing>);

test("each part is drawn in the sentence that first names it, with the arrow that leads to it", () => {
  const plan = planFor(drawing!, ["Your question comes in.", "It goes to a vector index.", "Then it writes the answer.", "The vector index can miss."]);
  const step = Object.fromEntries(drawing!.items.map((item, i) => [isShape(item) ? item.id : `${item.kind} ${i}`, plan[i]]));
  expect(step).toMatchObject({ question: 0, search: 1, answer: 2 });
  expect(drawing!.items.flatMap((item, i) => (item.kind === "arrow" ? [plan[i]] : []))).toEqual([1, 2]);
});
test("every part of every ready-made drawing is drawn by the last sentence", () => {
  for (const d of library) for (const step of planFor(d, ["First, tokens.", "Then the model."])) expect(step).toBeLessThanOrEqual(1);
});
test("parts nobody names are drawn a few at a time, not all at once", () => {
  const boxes = (n: number): Drawing => ({ title: "T", caption: "", width: 900, height: 500, items: Array.from({ length: n }, (_, i) => ({ kind: "box", id: `p${i}`, x: 10 + i * 80, y: 100, w: 60, h: 40, role: "data", label: `Part${"abcdefghij"[i]}` })) });
  const quiet = Array.from({ length: 7 }, () => "Nothing is named here.");
  expect(planFor(boxes(7), quiet)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  // Between two that are named, the rest are spread evenly.
  expect(planFor(boxes(5), ["Parta comes first.", "So.", "Then.", "Now.", "At last, parte."])).toEqual([0, 1, 2, 3, 4]);
  // Only one sentence has arrived so far: more are coming.
  expect(planFor(boxes(7), ["Nothing yet."], [], false).filter((at) => at === 0)).toHaveLength(1);
});
test("small print is large enough to read on nearly every ready-made drawing", () => {
  const sizes = library.flatMap((d) => shapesOf(enlarge(d)).filter((s) => s.lines?.length).map((s) => ((s.detail ?? 11.5) * 855) / d.width));
  expect(sizes.filter((size) => size >= 13).length / sizes.length).toBeGreaterThan(0.95);
});
test("a caption moves out of the way of an arrow", () => {
  const { drawing: d } = readSketch(`title Stages
caption One.
box top 60 90 150 50 human | Question
region 30 220 700 260 data | THE FIRST STAGE
box below 60 290 150 60 data | Index
box right 540 400 150 60 model | Answer
arrow top -> below
arrow below -> right`);
  const region = d!.items.find((i) => i.kind === "region")!;
  const cap = captionOf(region);
  const down = d!.items.find((i) => i.kind === "arrow")!;
  expect(region.at).toBe("tr");
  expect(down.points.every(([x]) => x < cap.x || x > cap.x + cap.w)).toBe(true);
});
test("a larger drawing keeps its words inside their shapes", () => {
  let grown = 0;
  for (const d of library) {
    const large = enlarge(d);
    const before = new Map(shapesOf(d).map((s) => [s.id, s]));
    for (const s of shapesOf(large)) {
      const small = before.get(s.id)!;
      expect(s.size ?? 13).toBeGreaterThanOrEqual(small.size ?? 13);
      if (fits(small)) expect(fits(s), `${d.title}: ${s.label}`).toBe(true);
      if ((s.size ?? 13) > (small.size ?? 13)) grown++;
    }
  }
  expect(grown).toBeGreaterThan(900);
});
test("the sample lesson is complete in every language", () => {
  for (const { code } of LANGUAGES) {
    const scenes = JSON.parse(readFileSync(`public/samples/${code}/lesson.json`, "utf8")) as Scene[];
    expect(scenes.map((s) => s.kind)).toEqual(["ask", "practice"]);
    const board = scenes[0]!.events.find((e) => e.type === "board")!.board;
    const parts = board?.kind === "sketch" ? shapesOf(board.drawing).map((s) => s.id) : [];
    // While the tutor says what went well, the board points at something the learner did explain.
    const [marks, praise] = scenes[1]!.events;
    if (marks?.type !== "marks" || praise?.type !== "say") throw new Error("The second scene starts with marks and a word of praise");
    for (const { id } of praise.cues!) expect(marks.marks.covered).toContain(id);
    for (const { voice, clips, events } of scenes) {
      for (const name of [voice, ...clips]) expect(existsSync(`public/samples/${name}.mp3`), name).toBe(true);
      const said = events.filter((e) => e.type === "say");
      expect(said).toHaveLength(clips.length);
      for (const { cues } of said) for (const cue of cues!) expect(parts).toContain(cue.id);
    }
    // By the end of the explanation, every part has been named.
    expect(new Set(scenes[0]!.events.flatMap((e) => (e.type === "say" ? e.cues!.map((c) => c.id) : [])))).toEqual(new Set(parts));
  }
});
test("a stuck drawing request does not hold up a good one", async () => {
  const good = "title Search\ncaption One.\npill question 40 200 140 50 human | Question\ncylinder search 300 190 140 80 data | Index\nbox answer 560 200 140 60 model | Answer\narrow question -> search\narrow search -> answer";
  let calls = 0;
  const slow: typeof fetch = async () => {
    if (++calls === 1) await new Promise(() => {});
    return Response.json({ choices: [{ message: { content: good } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  };
  const started = Date.now();
  expect((await sketch({ question: "What is search?" }, { key: "k", fetch: slow }))?.title).toBe("Search");
  expect(Date.now() - started).toBeLessThan(2000);
});
