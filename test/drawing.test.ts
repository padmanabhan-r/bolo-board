import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { captionOf, isShape, shapesOf, type Drawing } from "../shared/drawing";
import { enlarge, fits } from "../shared/enlarge";
import { LANGUAGES } from "../shared/languages";
import type { Scene } from "../shared/lesson";
import { readSketch } from "../shared/sketch";
import { Drawing as Board } from "../web/Drawing";
import { sketch } from "../worker/draw";

const { drawing } = readSketch(`title Search
caption One.
pill question 40 200 140 50 human | Question
cylinder search 300 190 140 80 data | Vector index | nearest chunks
box answer 560 200 140 60 model | Answer
arrow question -> search
arrow search -> answer | chunks`);
const library = Object.values(JSON.parse(readFileSync("data/drawings.json", "utf8")) as Record<string, Drawing>);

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

test("areas lie beneath arrows, and arrows beneath parts, wherever they come in the list", () => {
  const box = (id: string, x: number) => ({ kind: "box" as const, id, x, y: 20, w: 100, h: 60, role: "model" as const, label: id });
  const drawing = {
    title: "Order", caption: "", width: 400, height: 200, full: true,
    items: [box("one", 20), { kind: "arrow" as const, role: "slate" as const, points: [[120, 50], [220, 50]] as [number, number][], label: "sends", labelAt: [170, 40] as [number, number] }, box("two", 220), { kind: "region" as const, x: 0, y: 0, w: 380, h: 120, role: "data" as const, label: "Area" }],
  };
  const svg = renderToStaticMarkup(createElement(Board, { drawing, live: ["one"] }));
  const order = ["stroke region", "halo box", 'class="path"', "stroke box", "sends"].map((mark) => svg.indexOf(mark));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(order).not.toContain(-1);
});
