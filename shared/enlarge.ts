// Makes a drawing fill the board. Drawings are wide and low, so there is room above and below: the parts grow taller. Then
// the words are set to a size that is easy to read, and a part grows into the free space around it when they need the room.
import { captionOf, isShape, roomIn, widthOf, wrap, type Arrow, type Drawing, type Item, type Panel, type Point, type Raw, type Shape, type Strip } from "./drawing";
import { rowsOf } from "./sketch";

/** Where the drawing starts: above this is its title, which the page shows itself. */
export const TOP = 66;
const TARGET = 0.66;
const TALLEST = 1.4;
/** How much larger names and small print get, best first. Small print is what gets hard to read, so it gives way last. */
const SIZES: [name: number, detail: number][] = [[1.3, 1.3], [1.25, 1.27], [1.2, 1.24], [1.15, 1.22], [1.1, 1.2], [1.05, 1.17], [1.03, 1.12], [1.02, 1.07], [1, 1]];
/** Below this, matching parts stop keeping one size, and each gets the best it can. */
const GOOD = 1.2;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const LINE = 1.28;

/** The words of a shape, broken into lines. */
export function wordsOf(shape: Shape): { text: string; size: number; bold: boolean }[] {
  const { label, lines = [], size = 13, detail = 11.5 } = shape;
  const room = roomIn(shape);
  const whole = lines.every((l) => widthOf(l, detail) <= room) ? lines : joined(lines);
  return [...even(label, size, room, true).map((text) => ({ text, size, bold: true })), ...whole.flatMap((l) => even(l, detail, room).map((text) => ({ text, size: detail, bold: false })))];
}
/** Puts back together a sentence that was broken over several lines by hand, so that it can be broken again. */
const joined = (lines: string[]) =>
  lines.reduce<string[]>((out, l) => (out.length && (/([,;+→]|\b(?:and|or|to|of|in|on|a|an|the|with|that|for|by|from))$/.test(out.at(-1)!) || /^([+→]|(?:and|or|to|of|in|on|with|that|for|by|from)\b)/.test(l)) ? [...out.slice(0, -1), `${out.at(-1)} ${l}`] : [...out, l]), []);
/** Breaks a line into lines of about the same length, so that no word is left alone at the end. */
function even(text: string, size: number, room: number, bold = false): string[] {
  let best = wrap(text, size, room, bold, 4);
  for (let part = 0.94; part > 0.5; part -= 0.06) {
    const next = wrap(text, size, room * part, bold, 4);
    if (next.length > best.length || next.some((l) => widthOf(l, size, bold) > room)) break;
    best = next;
  }
  return best;
}
const tall = (words: { size: number }[]) => words.reduce((sum, t) => sum + t.size * LINE, 0);

export function fits(shape: Shape): boolean {
  const words = wordsOf(shape);
  const spare = shape.kind === "cylinder" ? 22 : shape.kind === "diamond" ? shape.h * 0.3 : 8;
  return tall(words) <= shape.h - spare && words.every((t) => widthOf(t.text, t.size, t.bold) <= roomIn(shape) + 6);
}

const middle = (svg: string) => Number(svg.match(/\scy="([\d.]+)"/)?.[1] ?? 0);
function stretch(item: Item, k: number): Item {
  const y = (at: number) => TOP + (at - TOP) * k;
  switch (item.kind) {
    case "arrow":
      return { ...item, points: item.points.map(([px, py]) => [px, y(py)]), ...(item.labelAt ? { labelAt: [item.labelAt[0], y(item.labelAt[1])] } : {}) };
    case "text":
      return { ...item, y: y(item.y) };
    case "cells":
      return { ...item, y: y(item.y + (item.rows.length * item.cell) / 2) - (item.rows.length * item.cell) / 2 };
    case "raw":
      // A circle moves without turning into an egg.
      if (item.svg.startsWith("<circle")) return { ...item, svg: `<g transform="translate(0 ${y(middle(item.svg)) - middle(item.svg)})">${item.svg}</g>` };
      return { ...item, svg: `<g transform="translate(0 ${TOP * (1 - k)}) scale(1 ${k})">${item.svg}</g>` };
    default:
      return { ...item, y: y(item.y), h: item.h * k };
  }
}

const words = (item: Item, by: number, detail = by): Item => {
  if (isShape(item)) return { ...item, size: (item.size ?? 13) * by, detail: (item.detail ?? 11.5) * detail };
  if (item.kind === "text") return { ...item, size: item.size * by };
  if (item.kind === "arrow" || item.kind === "region" || item.kind === "strip" || item.kind === "panel") return { ...item, scale: detail };
  return item;
};

/** Where free-standing words sit: notes, captions, and names on arrows. */
export function noteBox(item: Item): Box | null {
  // A caption keeps a little air under it.
  if (item.kind === "region") return item.label ? around(captionOf(item), 5) : null;
  if (item.kind === "text") {
    const lines = item.text.split("\n");
    const w = Math.max(...lines.map((l) => (item.mono ? l.length * item.size * 0.61 : widthOf(l, item.size, (item.weight ?? 400) >= 600))));
    const h = lines.length * item.size * 1.25;
    return { x: item.x - (item.anchor === "start" ? 0 : item.anchor === "end" ? w : w / 2), y: item.y - h / 2, w, h };
  }
  if (item.kind === "arrow" && item.label && item.labelAt) {
    const size = 11.5 * (item.scale ?? 1);
    const lines = item.label.split("\n");
    const w = Math.max(...lines.map((l) => widthOf(l, size, true)));
    return { x: item.labelAt[0] - (item.labelAnchor === "start" ? 0 : item.labelAnchor === "end" ? w : w / 2), y: item.labelAt[1] - size * 0.6, w, h: size * (1.2 + (lines.length - 1) * LINE) };
  }
  return null;
}
/** Where the picture of a ready-made part stands. Its outline is the element marked as the frame. */
export function frameOf({ svg }: Raw): Box[] {
  const frame = svg.match(/<(?:rect|path) class="frame"[^>]*>/)?.[0];
  if (!frame) return [];
  const [x, y, w, h] = ["x", "y", "width", "height"].map((name) => Number(frame.match(new RegExp(` ${name}="([\\d.]+)"`))?.[1]));
  if (h) return [{ x: x!, y: y!, w: w!, h }];
  const points = [...(frame.match(/ d="([^"]+)"/)?.[1] ?? "").matchAll(/([\d.]+),([\d.]+)/g)].map(([, px, py]) => ({ x: Number(px), y: Number(py), w: 0, h: 0 }));
  return points.length ? [allOf(points)] : [];
}
/** The space several boxes take up together. */
export function allOf(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}
/** The space a finished piece of SVG takes up, after the stretch. */
export function rawBox(svg: string, k: number): Box {
  const read = (name: string) => [...svg.matchAll(new RegExp(`\\s${name}="(-?[\\d.]+)"`, "g"))].map((m) => Number(m[1]));
  const pairs = [...svg.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as Point);
  const [r = 0] = read("r");
  const [w = 0] = read("width");
  const [h = 0] = read("height");
  const xs = [...read("x").flatMap((x) => [x, x + w]), ...read("x1"), ...read("x2"), ...read("cx").flatMap((x) => [x - r, x + r]), ...pairs.map(([x]) => x)];
  const ys = [...read("y").flatMap((y) => [y, y + h]), ...read("y1"), ...read("y2"), ...read("cy").flatMap((y) => [y - r, y + r]), ...pairs.map(([, y]) => y)];
  const top = Math.min(...ys);
  if (svg.includes("<circle") && !svg.includes("scale(")) return { x: Math.min(...xs), y: TOP + (middle(svg) - TOP) * k - r, w: r * 2, h: r * 2 };
  return { x: Math.min(...xs), y: TOP + (top - TOP) * k, w: Math.max(...xs) - Math.min(...xs), h: (Math.max(...ys) - top) * k };
}
export const solids = (item: Item, k: number): Box[] =>
  isShape(item) || item.kind === "panel" || item.kind === "region" || item.kind === "strip"
    ? [item]
    : item.kind === "raw"
      ? [rawBox(item.svg, k)]
      : item.kind === "cells"
        ? [{ x: item.x, y: item.y, w: (item.rows[0]?.length ?? 0) * item.cell, h: item.rows.length * item.cell }]
        : [];
export const meet = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const within = (outer: Box, b: Box) => b.x >= outer.x && b.x + b.w <= outer.x + outer.w && b.y >= outer.y && b.y + b.h <= outer.y + outer.h;

const around = ({ x, y, w, h }: Box, pad: number): Box => ({ x: x - pad, y: y - pad, w: w + pad * 2, h: h + pad * 2 });
/** The stretches of an arrow, each as a thin box. */
const runs = ({ points }: Arrow): Box[] => points.slice(1).map(([x, y], i) => ({ x: Math.min(x, points[i]![0]), y: Math.min(y, points[i]![1]), w: Math.abs(x - points[i]![0]), h: Math.abs(y - points[i]![1]) }));
const holds = (box: Box, [x, y]: Point) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

/** How many notes run into something: another note, the edge of a part, or the end of the board. */
function clashes(items: Item[], k: number, width: number): number {
  const notes = items.flatMap((i) => noteBox(i) ?? []);
  const boxes = items.flatMap((i) => solids(i, k));
  let count = 0;
  notes.forEach((n, i) => {
    if (n.x < 2 || n.x + n.w > width - 2) count++;
    for (const other of notes.slice(i + 1)) if (meet(n, other)) count++;
    for (const box of boxes) if (meet(n, box) && !within(box, n)) count++;
  });
  return count;
}

type Growing = Shape | Strip | Panel;
const canGrow = (item: Item): item is Growing => isShape(item) || item.kind === "strip" || item.kind === "panel";
function holdsWords(item: Growing): boolean {
  if (isShape(item)) return fits(item);
  const by = item.scale ?? 1;
  return item.kind === "strip" ? item.cells.every((c) => widthOf(c, 11.5 * by, true) <= item.w / item.cells.length - 6) : widthOf(item.label, 12.5 * by, true) <= item.w - 26 && panelRows(item.rows, item.w, by).height <= item.h - 34 - 4 * by;
}
/** Ways to grow, least first. */
const GROWTH = [0, 6, 12, 18, 24, 32, 40].flatMap((w) => [0, 6, 12, 18, 24, 32].map((h) => [w, h] as Point)).sort((a, b) => a[0] + a[1] - b[0] - b[1]);

/** Grows a part from its middle and takes the ends of its arrows along. Nothing when something is in the way. */
function grow(items: Item[], index: number, [w, h]: Point, k: number, { width, height }: { width: number; height: number }): Item[] | null {
  const old = items[index] as Growing;
  const box = { ...old, x: old.x - w / 2, y: old.y - h / 2, w: old.w + w, h: old.h + h };
  if (box.x < 4 || box.y < TOP + 2 || box.x + box.w > width - 4 || box.y + box.h > height - 2) return null;
  const near = around(box, 10);
  const out: Item[] = [];
  for (const [i, item] of items.entries()) {
    if (i === index) {
      out.push(box);
      continue;
    }
    const note = noteBox(item);
    if (note && meet(note, around(box, 3)) && !within(old, note)) return null;
    for (const solid of solids(item, k)) {
      if (within(solid, old) ? !within(solid, around(box, 6)) : !within(old, solid) && meet(solid, near)) return null;
    }
    if (item.kind !== "arrow") {
      out.push(item);
      continue;
    }
    const last = item.points.length - 1;
    const points = item.points.map((point, n): Point => {
      if ((n !== 0 && n !== last) || !holds(around(old, 10), point)) return point;
      // The end stays on the side it was on.
      const [x, y] = point;
      const sides: [number, Point][] = [[Math.abs(x - old.x), [-w / 2, 0]], [Math.abs(x - old.x - old.w), [w / 2, 0]], [Math.abs(y - old.y), [0, -h / 2]], [Math.abs(y - old.y - old.h), [0, h / 2]]];
      const [, [dx, dy]] = sides.sort((a, b) => a[0] - b[0])[0]!;
      return [x + dx, y + dy];
    });
    const moved = { ...item, points };
    const parts = runs(moved);
    const ours = points.map((p, n) => p !== item.points[n]);
    for (const [n, run] of parts.entries()) {
      const end = (n === 0 && ours[0]) || (n === parts.length - 1 && ours[last]);
      if (end ? Math.max(run.w, run.h) < 28 : meet(run, around(box, 5)) && !holds(around(old, 10), item.points[n]!)) return null;
    }
    out.push(moved);
  }
  return out;
}

/** Sets the words of some matching parts to one size, growing the parts when that is what it takes. */
function setWords(items: Item[], which: number[], k: number, drawing: { width: number; height: number }): { items: Item[]; by: number } {
  for (const [by, detail] of SIZES) {
    let next: Item[] | null = items;
    const larger = which.map((i) => words(items[i]!, by, detail) as Growing);
    const way = GROWTH.find(([w, h]) => {
      if (!larger.every((part) => holdsWords({ ...part, w: part.w + w, h: part.h + h }))) return false;
      next = items.map((item, i) => (which.includes(i) ? larger[which.indexOf(i)]! : item));
      if (w || h) for (const i of which) next = next && grow(next, i, [w, h], k, drawing);
      return next;
    });
    if (way && next) return { items: next, by: detail };
  }
  return { items, by: 1 };
}

/** The rows of a side list at a given size, and the height they need. */
export function panelRows(rows: string[], w: number, by = 1) {
  const lines = rowsOf(rows, w / by);
  return { lines, height: lines.reduce((sum, l) => sum + l.length * 15 * by + 13, 0) };
}

export function enlarge(drawing: Drawing): Drawing {
  const k = Math.min(TALLEST, Math.max(1, (drawing.width * TARGET) / (drawing.height - TOP)));
  const size = { width: drawing.width, height: TOP + (drawing.height - TOP) * k };
  let items = drawing.items.map((item) => stretch(item, k));
  // Parts of one kind and size match, so they grow together.
  const groups = new Map<string, number[]>();
  items.forEach((item, i) => {
    if (!canGrow(item)) return;
    const like = `${item.kind} ${Math.round(item.w)} ${Math.round(item.h)}`;
    groups.set(like, [...(groups.get(like) ?? []), i]);
  });
  for (const which of groups.values()) {
    const together = setWords(items, which, k, size);
    if (together.by >= GOOD || which.length === 1) items = together.items;
    else for (const i of which) items = setWords(items, [i], k, size).items;
  }
  // Then the notes, one at a time, as far as each has room.
  let already = clashes(items, k, drawing.width);
  items.forEach((item, i) => {
    if (item.kind !== "text" && item.kind !== "arrow" && item.kind !== "region") return;
    for (const [by, detail] of SIZES) {
      const next = items.with(i, words(item, by, detail));
      const now = clashes(next, k, drawing.width);
      if (now > already) continue;
      items = next;
      already = now;
      return;
    }
  });
  return { ...drawing, height: size.height, items };
}
