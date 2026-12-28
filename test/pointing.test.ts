import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { captionOf, isShape, type Drawing } from "../shared/drawing";
import { TOP, enlarge, meet } from "../shared/enlarge";
import { readSketch } from "../shared/sketch";
import { Drawing as Board } from "../web/Drawing";
import { popOf, popsOf } from "../web/pointing";

const board = { x: 0, y: 0, w: 900, h: 460 };
const part = { x: 400, y: 200, w: 100, h: 60 };

test("a part with room around it comes forward from its middle", () => {
  expect(popOf(part, board, [])).toEqual({ scale: 1.3, x: 450, y: 230 });
});
test("a part under a title only grows down, and one in a corner only grows inwards", () => {
  expect(popOf(part, board, [{ x: 390, y: 180, w: 120, h: 18 }])).toMatchObject({ scale: 1.3, y: 200 });
  expect(popOf({ ...part, x: 798, y: 398 }, board, [])).toEqual({ scale: 1.3, x: 898, y: 458 });
});
test("a part grows less when its neighbours are close, and still a little when they touch it", () => {
  const beside = (gap: number) => [{ ...part, x: part.x - 100 - gap }, { ...part, x: part.x + 100 + gap }];
  expect(popOf(part, board, beside(10)).scale).toBe(1.15);
  expect(popOf(part, board, beside(0.5)).scale).toBe(1.07);
});
test("on the ready-made drawings nothing leaves the board or covers a title, and most parts come fully forward", () => {
  const library = Object.values(JSON.parse(readFileSync("data/drawings.json", "utf8")) as Record<string, Drawing>).map(enlarge);
  const scales = library.flatMap((d) => {
    const titles = d.items.flatMap((i) => (i.kind === "region" && i.label ? [captionOf(i)] : []));
    const pops = popsOf(d);
    return d.items.filter(isShape).map((s) => {
      const { scale, x, y } = pops.get(s.id)!;
      const now = { x: x + (s.x - x) * scale, y: y + (s.y - y) * scale, w: s.w * scale, h: s.h * scale };
      if (scale > 1.07) {
        expect(now.x >= 0 && now.y >= TOP && now.x + now.w <= d.width && now.y + now.h <= d.height, `${d.title}: ${s.label}`).toBe(true);
        expect(titles.some((t) => meet(t, now) && !meet(t, s)), `${d.title}: ${s.label}`).toBe(false);
      }
      return scale;
    });
  });
  expect(scales.filter((s) => s === 1.3).length / scales.length).toBeGreaterThan(0.8);
  expect(scales.filter((s) => s === 1.07).length / scales.length).toBeLessThan(0.03);
});

const { drawing } = readSketch(`title Search
caption One.
region 20 90 400 200 data | FINDING
box question 40 150 140 60 human | Question
box search 250 150 140 60 data | Index
box answer 600 150 140 60 model | Answer
arrow question -> search | looks up
arrow search -> answer`);
const drawn = (props: object) => renderToStaticMarkup(createElement(Board, { drawing: { ...drawing!, full: true }, ...props }));
const classes = (html: string, kind: string) => [...html.matchAll(/<g class="(stroke [^"]+)"/g)].map((m) => m[1]!).filter((c) => c.includes(kind));

test("while a part is explained the others fade, and all of it is there again afterwards", () => {
  expect(classes(drawn({ live: ["search"] }), "box")).toEqual(["stroke box grows aside", "stroke box grows live", "stroke box grows aside"]);
  expect(drawn({})).not.toMatch(/aside|live|beneath/);
});
test("the words on an arrow make way for a part that covers them, the arrow does not", () => {
  const states = classes(drawn({ live: ["search"] }), "arrow").map((c) => c.split(" ").at(-1));
  // The two arrows, then the words on each.
  expect(states).toEqual(["aside", "aside", "beneath", "aside"]);
});
test("when a whole area is explained, what is inside it stays", () => {
  expect(classes(drawn({ live: ["#0"] }), "box")).toEqual(["stroke box grows", "stroke box grows", "stroke box grows aside"]);
});
test("a marked drawing does not fade: its sketched parts already say what was missed", () => {
  expect(drawn({ live: ["search"], covered: ["search"] })).not.toContain("aside");
});

test("a part with a picture of its own stays whole on the board when it comes forward", () => {
  const scenes = JSON.parse(readFileSync("public/samples/en-IN/lesson.json", "utf8")) as { events: { type: string; board?: { drawing: Drawing } }[] }[];
  const drawing = scenes[0]!.events.find((e) => e.type === "board")!.board!.drawing;
  const pops = popsOf(drawing);
  // The left, top, right and bottom of each picture with its title and its label.
  for (const [id, left, top, right, bottom] of [["chunks", 34, 84, 151, 376], ["index", 222, 84, 458, 380], ["prompt", 530, 84, 658, 376]] as const) {
    const { scale, x, y } = pops.get(id)!;
    expect(scale, id).toBeGreaterThan(1.07);
    expect(x + (left - x) * scale, id).toBeGreaterThanOrEqual(0);
    expect(y + (top - y) * scale, id).toBeGreaterThanOrEqual(TOP);
    expect(x + (right - x) * scale, id).toBeLessThanOrEqual(drawing.width);
    const now = { x: x + (left - x) * scale, y: y + (top - y) * scale, w: (right - left) * scale, h: (bottom - top) * scale };
    expect(drawing.items.some((i) => i.kind === "region" && meet(captionOf(i), now)), id).toBe(false);
  }
});
