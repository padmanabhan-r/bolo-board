// Makes a drawing fill the board. Drawings are wide and low, so there is room above and below: the parts grow taller, and
// the words grow as far as they fit.
import { captionOf, isShape, roomIn, widthOf, wrap, type Drawing, type Item, type Shape } from "./drawing";
import { rowsOf } from "./sketch";

/** Where the drawing starts: above this is its title, which the page shows itself. */
export const TOP = 66;
const TARGET = 0.66;
const TALLEST = 1.4;
const SIZES = [1.3, 1.25, 1.2, 1.15, 1.1, 1.05];

interface Box {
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
  return [...wrap(label, size, room, true).map((text) => ({ text, size, bold: true })), ...lines.flatMap((l) => wrap(l, detail, room).map((text) => ({ text, size: detail, bold: false })))];
}
const tall = (words: { size: number }[]) => words.reduce((sum, t) => sum + t.size * LINE, 0);

export function fits(shape: Shape): boolean {
  const words = wordsOf(shape);
  const spare = shape.kind === "cylinder" ? 22 : shape.kind === "diamond" ? shape.h * 0.3 : 8;
  return tall(words) <= shape.h - spare && words.every((t) => widthOf(t.text, t.size, t.bold) <= roomIn(shape) + 6);
}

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
      return { ...item, svg: `<g transform="translate(0 ${TOP * (1 - k)}) scale(1 ${k})">${item.svg}</g>` };
    default:
      return { ...item, y: y(item.y), h: item.h * k };
  }
}

const words = (item: Item, by: number): Item => {
  if (isShape(item)) return { ...item, size: (item.size ?? 13) * by, detail: (item.detail ?? 11.5) * by };
  if (item.kind === "text") return { ...item, size: item.size * by };
  if (item.kind === "arrow" || item.kind === "region" || item.kind === "strip" || item.kind === "panel") return { ...item, scale: by };
  return item;
};

/** Where free-standing words sit: notes, captions, and names on arrows. */
function noteBox(item: Item): Box | null {
  if (item.kind === "region") return item.label ? captionOf(item) : null;
  if (item.kind === "text") {
    const lines = item.text.split("\n");
    const w = Math.max(...lines.map((l) => (item.mono ? l.length * item.size * 0.61 : widthOf(l, item.size, (item.weight ?? 400) >= 600))));
    const h = lines.length * item.size * 1.25;
    return { x: item.x - (item.anchor === "start" ? 0 : item.anchor === "end" ? w : w / 2), y: item.y - h / 2, w, h };
  }
  if (item.kind === "arrow" && item.label && item.labelAt) {
    const size = 11.5 * (item.scale ?? 1);
    const w = widthOf(item.label, size, true);
    return { x: item.labelAt[0] - (item.labelAnchor === "start" ? 0 : item.labelAnchor === "end" ? w : w / 2), y: item.labelAt[1] - size * 0.6, w, h: size * 1.2 };
  }
  return null;
}
const RAW = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g;
const solids = (item: Item, k: number): Box[] =>
  isShape(item) || item.kind === "panel" || item.kind === "region" || item.kind === "strip"
    ? [item]
    : item.kind === "raw"
      ? [...item.svg.matchAll(RAW)].map(([, x, y, w, h]) => ({ x: Number(x), y: TOP + (Number(y) - TOP) * k, w: Number(w), h: Number(h) * k }))
      : [];
const meet = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const within = (outer: Box, b: Box) => b.x >= outer.x && b.x + b.w <= outer.x + outer.w && b.y >= outer.y && b.y + b.h <= outer.y + outer.h;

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

function listsFit(items: Item[]): boolean {
  return items.every((item) => {
    const by = "scale" in item ? (item.scale ?? 1) : 1;
    if (item.kind === "strip") return item.cells.every((c) => widthOf(c, 11.5 * by, true) <= item.w / item.cells.length - 6);
    if (item.kind === "panel") return panelRows(item.rows, item.w, by).height <= item.h - 30 * by;
    return true;
  });
}
/** The rows of a side list at a given size, and the height they need. */
export function panelRows(rows: string[], w: number, by = 1) {
  const lines = rowsOf(rows, w / by);
  return { lines, height: lines.reduce((sum, l) => sum + (l.length * 15 + 13) * by, 0) };
}

export function enlarge(drawing: Drawing): Drawing {
  const k = Math.min(TALLEST, Math.max(1, (drawing.width * TARGET) / (drawing.height - TOP)));
  const taller = drawing.items.map((item) => stretch(item, k));
  const height = TOP + (drawing.height - TOP) * k;
  const already = clashes(taller, k, drawing.width);
  const wasTight = new Set(taller.filter(isShape).filter((s) => !fits(s)).map((s) => s.id));
  for (const by of SIZES) {
    const items = taller.map((item) => words(item, by));
    if (items.every((i) => !isShape(i) || wasTight.has(i.id) || fits(i)) && listsFit(items) && clashes(items, k, drawing.width) <= already) return { ...drawing, height, items };
  }
  return { ...drawing, height, items: taller };
}
