// The short language the tutor's hand draws in: one part per line, and arrows by name. Our own code works out the arrow
// paths and refuses anything that would not be readable, so a drawing is checked before anyone sees it.
import { captionOf, ROLES, SHAPES, isShape, roomIn, widthOf, wrap, type Arrow, type Drawing, type Item, type Point, type Role, type Shape, type ShapeKind } from "./drawing";

export const CANVAS = 900;
const TOP = 78;
const TALLEST = 780;
const EDGE = 20;
const isRole = (word: string | undefined): word is Role => (ROLES as readonly string[]).includes(word ?? "");

const nameOf = (words: string[]) => (/^-?\d/.test(words[1] ?? "") ? undefined : words[1]);

interface Link {
  from: string;
  to: string;
  role: Role;
  dashed: boolean;
  label: string;
  line: string;
}

/**
 * Reads a sketch. Small slips are repaired, and the drawing is null only when the board could not be read at all.
 * `problems` is written for whoever drew it, so it can be sent straight back. `mess` counts slips and what still looks
 * untidy, such as an arrow that has to cross a box, so the better of two sketches can be chosen.
 */
export function readSketch(text: string): { drawing: Drawing | null; problems: string[]; mess: number } {
  const items: Item[] = [];
  const links: Link[] = [];
  const boxed: Shape[] = [];
  const problems: string[] = [];
  let slips = 0;
  const slip = (cost: number, problem: string) => {
    slips += cost;
    problems.push(problem);
  };
  let title = "";
  let caption = "";

  for (const raw of text.split("\n")) {
    const line = raw.trim().replace(/^[-*]\s+(?=\w)/, "");
    if (!line || line.startsWith("```") || line.startsWith("#")) continue;
    const [head = "", ...labels] = line.split(/\s\|(?:\s|$)/).map((part) => part.trim());
    const words = head.split(/\s+/);
    const kind = words[0]!.toLowerCase();
    const numbers = words.filter((w) => /^-?\d+(\.\d+)?$/.test(w)).map(Number);
    const role = words.findLast(isRole) ?? "slate";

    if (kind === "title") title = line.slice(5).replace(/^\s*\|?\s*/, "");
    else if (kind === "caption") caption = line.slice(7).replace(/^\s*\|?\s*/, "");
    else if ((SHAPES as readonly string[]).includes(kind) || kind === "region") {
      const [x, y, w, h] = numbers.slice(-4);
      if (h === undefined) slip(3, `"${line}" needs x y width height.`);
      else if (kind === "region") items.push({ kind, x: x!, y: y!, w: w!, h, role, label: labels[0] ?? "", dashed: !words.includes("solid") });
      else items.push({ kind: kind as ShapeKind, id: words[1]!, x: x!, y: y!, w: w!, h, role, label: labels[0] || words[1]!, ...(labels.length > 1 ? { lines: labels.slice(1).filter(Boolean) } : {}) });
    } else if (kind === "strip" || kind === "panel") {
      const [x, y, w, h] = numbers.slice(-4);
      if (h === undefined) slip(3, `"${line}" needs x y width height.`);
      else if (kind === "strip") items.push({ kind, id: nameOf(words), x: x!, y: y!, w: w!, h: Math.max(h, 24), role, cells: labels });
      else items.push({ kind, id: nameOf(words), x: x!, y: y!, w: w!, h: panelHeight(labels, w!), role, label: labels[0] ?? "", rows: labels.slice(1) });
    } else if (kind === "arrow") {
      const [, from, to] = head.match(/^arrow\s+(\S+)\s*->\s*(\S+)/i) ?? [];
      const [x, y, w, h] = numbers.slice(-4);
      if (from && to) links.push({ from, to, role, dashed: words.includes("dashed"), label: h === undefined ? (labels[0] ?? "") : "", line });
      // An arrow with a place and a size is also drawing the box it points to.
      if (from && to && h !== undefined) boxed.push({ kind: "box", id: to, x: x!, y: y!, w: w!, h, role, label: labels[0] || to, ...(labels.length > 1 ? { lines: labels.slice(1).filter(Boolean) } : {}) });
      if (!from || !to) slip(3, `"${line}" must be written: arrow from -> to role | label`);
    } else if (kind === "text") {
      const [x, y] = numbers;
      if (y === undefined) slip(3, `"${line}" needs x y.`);
      else
        items.push({
          kind,
          x: x!,
          y,
          text: labels.join("\n"),
          size: words.includes("big") ? 15 : 12.5,
          weight: words.includes("bold") || words.includes("big") ? 700 : 400,
          fill: role,
          anchor: words.includes("middle") ? "middle" : words.includes("end") ? "end" : "start",
          ...(words.includes("mono") ? { mono: true } : {}),
        });
    } else if (kind === "cells") {
      const [x, y, cell] = numbers;
      const rows = labels.map((row) => row.split(/[\s,]+/).filter(Boolean).map(Number));
      if (cell === undefined || !rows.length || rows.some((row) => row.some(Number.isNaN))) slip(3, `"${line}" needs x y size and rows of numbers from 0 to 1.`);
      else items.push({ kind, x: x!, y: y!, cell, rows, role });
    } else slip(3, `"${words[0]}" is not something you can draw.`);
  }

  items.push(...boxed.filter((b) => !items.some((i) => "id" in i && i.id === b.id)));
  if (!title) slip(4, "There is no title.");
  const shapes = items.filter(isShape);
  if (shapes.length > 18) slip(2 * (shapes.length - 18), `Use at most 18 shapes, not ${shapes.length}.`);
  const named = items.filter((i): i is Named => "id" in i && Boolean(i.id));
  const ids = named.map((s) => s.id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) slip(6, `The name "${id}" is used twice.`);
  const lost = links.filter((l) => !ids.includes(l.from) || !ids.includes(l.to));
  // A stray arrow is left out. When most of them are, the drawing no longer says what was meant.
  for (const l of lost) slip(4, `"${l.line}" names something that is not on the board.`);

  for (const s of shapes) fit(s);
  settle(shapes);
  const crowded = makeRoom(items);
  centre(items);
  problems.push(...crowded);
  const height = Math.round(Math.max(0, ...items.map((i) => boxOf(i).y + boxOf(i).h)) + 26);
  if (height > TALLEST + 26) slip(3 + (height - TALLEST) / 25, "The drawing runs below the board. Use fewer parts.");
  if (shapes.length < 3) problems.push(`A drawing needs at least 3 shapes, not ${shapes.length}.`);
  if (crowded.length || shapes.length < 3 || lost.length * 2 > links.length || height > TALLEST * 1.4) return { drawing: null, problems, mess: Infinity };

  const blocks = items.filter((i) => i.kind !== "region").map(boxOf);
  // Arrow labels keep clear of the shapes, and of the captions the regions wear in their corners.
  const captioned = items.filter((i) => i.kind === "region").filter((r) => r.label);
  const names = () => captioned.map((r) => captionOf({ ...r, scale: 1.25 }));
  const joins = links.filter((l) => !lost.includes(l) && l.from !== l.to);
  let { arrows, mess } = route(named, joins, blocks, names(), 0);
  // A caption that an arrow has to run through moves to another corner of its region. If none is free, the arrow goes round.
  const words = arrows.flatMap((a) => (a.labelAt ? [labelBox(a.label!, a.labelAt, a.labelAnchor)] : []));
  const crossed = (cap: Box) => arrows.some((a) => crossings(a.points, [cap], 2));
  for (const r of captioned) {
    const covers = (at: string) => {
      const cap = captionOf({ ...r, at, scale: 1.25 });
      return crossed(cap) || crossings([[cap.x, cap.y], [cap.x + cap.w, cap.y + cap.h]], [...blocks, ...words], 2) > 0;
    };
    if (crossed(captionOf({ ...r, scale: 1.25 }))) r.at = ["tr", "bl", "br"].find((at) => !covers(at)) ?? "tl";
  }
  if (names().some(crossed)) ({ arrows, mess } = route(named, joins, blocks, names(), 160));
  // One that is still crossed out counts against the sketch, so a cleaner one is chosen when there is one.
  mess += 5 * names().filter(crossed).length;
  // Regions go behind everything; arrows come before words so that no label is crossed out.
  const rank = (i: Item) => (i.kind === "region" ? 0 : i.kind === "arrow" ? 2 : i.kind === "text" ? 3 : 1);
  return { drawing: { title, caption, width: CANVAS, height, items: inOrder([...items, ...arrows], rank) }, problems, mess: mess + slips };
}

type Named = Extract<Item, { w: number }> & { id: string };
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const inOrder = (items: Item[], rank: (i: Item) => number) => items.map((item, i) => ({ item, i })).sort((a, b) => rank(a.item) - rank(b.item) || a.i - b.i).map(({ item }) => item);

function boxOf(item: Item): Box {
  if (item.kind === "text") {
    const lines = item.text.split("\n");
    const w = Math.max(...lines.map((l) => widthOf(l, item.size, (item.weight ?? 400) >= 600)));
    const h = lines.length * item.size * 1.25;
    return { x: item.anchor === "middle" ? item.x - w / 2 : item.anchor === "end" ? item.x - w : item.x, y: item.y - h / 2, w, h };
  }
  if (item.kind === "cells") return { x: item.x, y: item.y, w: Math.max(...item.rows.map((r) => r.length)) * item.cell, h: item.rows.length * item.cell };
  if ("w" in item) return { x: item.x, y: item.y, w: item.w, h: item.h };
  return { x: 0, y: 0, w: 0, h: 0 };
}

const ROW = 11.5;
export const rowsOf = (rows: string[], w: number) => rows.map((row) => wrap(row, ROW, w - 40));
const panelHeight = ([, ...rows]: string[], w: number) => 38 + rowsOf(rows, w).reduce((sum, lines) => sum + lines.length * 15 + 13, 0) + 6;

/** The smallest words a new shape is given room for: names, small print, and a line of small print. */
const NAME = 12.5;
const DETAIL = 12.5;
const DETAIL_LINE = 16.5;
/** Makes a shape big enough for its words, and its words small enough for the shape. */
function fit(s: Shape) {
  s.size = s.lines?.length ? 14 : 13;
  s.w = Math.max(s.w, s.kind === "diamond" ? 110 : 70);
  s.h = Math.max(s.h, s.kind === "diamond" ? 72 : s.kind === "cylinder" ? 58 : 36);
  const tallest = () => {
    const title = wrap(s.label, s.size!, roomIn(s), true).length * s.size! * 1.25;
    const details = (s.lines ?? []).reduce((sum, line) => sum + wrap(line, DETAIL, roomIn(s)).length * DETAIL_LINE, 0);
    return title + details + (s.kind === "diamond" ? 34 : s.kind === "cylinder" ? 30 : 14);
  };
  while (s.size > NAME && (tallest() > s.h || widest(s) > roomIn(s))) s.size -= 0.5;
  // Growing a little is fine; the crowding check catches a shape that grows into its neighbour.
  if (tallest() > s.h) s.h = Math.ceil(tallest());
  if (widest(s) > roomIn(s)) {
    const more = widest(s) - roomIn(s) + 4;
    s.x -= more / 2;
    s.w += more;
  }
}
const widest = (s: Shape) =>
  Math.max(...wrap(s.label, s.size!, roomIn(s), true).map((l) => widthOf(l, s.size!, true)), ...(s.lines ?? []).flatMap((line) => wrap(line, DETAIL, roomIn(s)).map((l) => widthOf(l, DETAIL))));

/** Lines up shapes that were meant to be level, so arrows between them run straight. */
function settle(shapes: Shape[]) {
  for (const a of shapes)
    for (const b of shapes) {
      if (a === b) continue;
      const level = a.y + a.h / 2 - (b.y + b.h / 2);
      if (Math.abs(level) > 0 && Math.abs(level) <= 7) b.y += level;
      const plumb = a.x + a.w / 2 - (b.x + b.w / 2);
      if (Math.abs(plumb) > 0 && Math.abs(plumb) <= 7) b.x += plumb;
    }
}

const GAP = 14;
/** Where two boxes are closer than `gap`: how far they would have to move apart, across and down. */
function tooClose(a: Box, b: Box, gap: number): Point | null {
  const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + gap;
  const y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + gap;
  return x > 0 && y > 0 ? [x, y] : null;
}

/**
 * Fixes a crowded board without changing what it says: long notes are wrapped, parts that touch are moved apart by
 * opening a gap across the whole board, and every region is stretched round the parts inside it.
 */
function makeRoom(items: Item[]): string[] {
  const regions = items.filter((i) => i.kind === "region");
  const parts = items.filter((i) => i.kind !== "region" && i.kind !== "arrow" && i.kind !== "raw") as Exclude<Item, Arrow | { kind: "raw" } | { kind: "region" }>[];

  for (const part of parts) {
    if (part.kind === "strip") {
      const needed = Math.max(...part.cells.map((c) => widthOf(c, ROW, true))) + 12;
      part.w = Math.min(CANVAS - 2 * EDGE, Math.max(part.w, needed * part.cells.length));
    }
    const box = boxOf(part);
    if (part.kind === "text" && (box.x < EDGE || box.x + box.w > CANVAS - EDGE)) {
      const room = Math.max(150, part.anchor === "end" ? part.x - EDGE : part.anchor === "middle" ? 2 * Math.min(part.x, CANVAS - part.x) - 2 * EDGE : CANVAS - EDGE - part.x);
      part.text = part.text.split("\n").flatMap((l) => wrap(l, part.size, room, (part.weight ?? 400) >= 600, 4)).join("\n");
    }
    const { x, w } = boxOf(part);
    part.x += Math.max(0, EDGE - x) - Math.max(0, x + w - (CANVAS - EDGE));
  }

  const inside = new Map(
    regions.map((r) => [
      r,
      parts.filter((p) => {
        const b = boxOf(p);
        const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2];
        return cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h;
      }),
    ]),
  );
  /** Moves everything from `from` downwards, and stretches the regions that span that line. */
  const open = (from: number, by: number, stay?: Item) => {
    for (const p of parts) if (p !== stay && boxOf(p).y >= from - 1) p.y += by;
    for (const r of regions)
      if (r.y >= from - 1) r.y += by;
      else if (r.y + r.h > from) r.h += by;
  };

  for (let round = 0; round < 60; round++) {
    const pair = firstPair(parts, (a, b) => tooClose(boxOf(a), boxOf(b), a.kind === "text" || b.kind === "text" ? 4 : GAP));
    if (pair) {
      const [a, b, [across, down]] = pair;
      const [boxA, boxB] = [boxOf(a), boxOf(b)];
      const level = Math.abs(boxA.y + boxA.h / 2 - boxB.y - boxB.h / 2) < Math.min(boxA.h, boxB.h) / 2;
      const right = boxA.x + boxA.w / 2 > boxB.x + boxB.w / 2 ? a : b;
      const spare = CANVAS - EDGE - (boxOf(right).x + boxOf(right).w);
      if (level && across <= spare) right.x += across;
      else {
        const [upper, lower] = boxA.y <= boxB.y ? [a, b] : [b, a];
        open(boxOf(lower).y, down, upper);
      }
      continue;
    }
    for (const r of regions) {
      const boxes = inside.get(r)!.map(boxOf);
      if (!boxes.length) continue;
      const top = Math.min(...boxes.map((b) => b.y)) - (r.label ? 34 : 16);
      const left = Math.min(r.x, ...boxes.map((b) => b.x - 16));
      const end = Math.max(r.x + r.w, ...boxes.map((b) => b.x + b.w + 16));
      r.h = Math.max(...boxes.map((b) => b.y + b.h)) + 18 - top;
      r.y = top;
      r.x = Math.max(6, left);
      r.w = Math.min(CANVAS - 6, end) - r.x;
    }
    const highest = Math.min(...[...regions, ...parts].map((i) => boxOf(i).y));
    if (highest < TOP) {
      open(-1000, TOP - highest);
      continue;
    }
    // A stage must not run into the next one, or into a part that is not its own.
    const clash = regions.flatMap((r) => [...regions, ...parts.filter((p) => !inside.get(r)!.includes(p))].map((other) => ({ r, other, by: other === r ? null : tooClose(r, boxOf(other), 12) }))).find(({ r, other, by }) => by && boxOf(other).y > r.y && !(other.kind === "region" && holds(r, other)));
    if (!clash) break;
    const { r, other, by } = clash;
    const mine = new Set<Item>([r, ...inside.get(r)!]);
    const from = boxOf(other).y;
    for (const p of parts) if (!mine.has(p) && boxOf(p).y >= from - 1) p.y += by![1];
    for (const next of regions) if (!mine.has(next) && next.y >= from - 1) next.y += by![1];
  }

  const problems: string[] = [];
  const crowded = firstPair(parts, (a, b) => tooClose(boxOf(a), boxOf(b), 1));
  if (crowded) problems.push(`${called(crowded[0])} and ${called(crowded[1])} are on top of each other.`);
  for (const p of parts) {
    const b = boxOf(p);
    if (b.x < 0 || b.x + b.w > CANVAS) problems.push(`${called(p)} does not fit across the board.`);
  }
  return problems;
}
/** Parts that all stand on one side of their region move to its middle, so half a panel is never left empty. */
function centre(items: Item[]) {
  const regions = items.filter((i) => i.kind === "region");
  for (const region of regions) {
    const others = regions.filter((r) => r !== region);
    // Regions that overlap or sit inside each other are left as they were drawn.
    if (others.some((r) => tooClose(region, r, 0))) continue;
    const parts = items.filter((i) => i.kind !== "region" && i.kind !== "arrow" && i.kind !== "raw" && holds(region, boxOf(i))) as Exclude<Item, Arrow | { kind: "raw" }>[];
    if (!parts.length) continue;
    const boxes = parts.map(boxOf);
    const left = Math.min(...boxes.map((b) => b.x)) - region.x;
    const right = region.x + region.w - Math.max(...boxes.map((b) => b.x + b.w));
    if (Math.abs(right - left) < 80) continue;
    for (const part of parts) part.x += Math.round((right - left) / 2);
  }
}

const holds = (outer: Box, inner: Box) => inner.x >= outer.x && inner.x + inner.w <= outer.x + outer.w && inner.y >= outer.y && inner.y + inner.h <= outer.y + outer.h;
const called = (item: Item) => ("id" in item && item.id ? `"${item.id}"` : item.kind === "text" ? `The text "${item.text.split("\n")[0]}"` : `A ${item.kind}`);
function firstPair<T>(all: T[], test: (a: T, b: T) => Point | null): [T, T, Point] | null {
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const by = test(all[i]!, all[j]!);
      if (by) return [all[i]!, all[j]!, by];
    }
  return null;
}

type Side = "left" | "right" | "top" | "bottom";
const OUT: Record<Side, Point> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
const port = (s: Box, side: Side, shift = 0): Point =>
  side === "left" ? [s.x, s.y + s.h / 2 + shift] : side === "right" ? [s.x + s.w, s.y + s.h / 2 + shift] : side === "top" ? [s.x + s.w / 2 + shift, s.y] : [s.x + s.w / 2 + shift, s.y + s.h];

/** Finds a path for every arrow that goes round the other shapes, with as few bends as it can. */
function route(named: Named[], links: Link[], blocks: Box[], names: Box[], round: number): { arrows: Arrow[]; mess: number } {
  // When a name was used twice, arrows go to the shape that had it first.
  const byId = new Map(named.toReversed().map((s) => [s.id, s]));
  const others = (a: Named, b: Named) => blocks.filter((o) => ![a, b].some((s) => o.x === s.x && o.y === s.y));
  const busy = new Map<string, number>();
  /** A side where one arrow arrives and another leaves reads as one line. It matters most at a decision, where each way out is an answer. */
  const shared = (end: string, other: string, s: Named) => (busy.has(`${end} ${other}`) ? (s.kind === "diamond" ? 400 : 90) : 0);
  const taken: Point[][] = [];
  const labels = [...blocks, ...names];
  let mess = 0;
  const arrows = links.map((link): Arrow => {
    const a = byId.get(link.from)!;
    const b = byId.get(link.to)!;
    const inTheWay = others(a, b);
    let best: { points: Point[]; cost: number; ends: [string, string] } | undefined;
    for (const out of ["right", "bottom", "left", "top"] as Side[])
      for (const into of ["left", "top", "right", "bottom"] as Side[]) {
        const ends: [string, string] = [`${a.id} ${out}`, `${b.id} ${into}`];
        for (const points of paths(a, b, out, into, blocks)) {
          const cost =
            length(points) +
            points.length * 26 +
            (crossings(points, inTheWay, 7) + crossings(points, [a, b], -3)) * 900 +
            crossings(points, names, 2) * round +
            taken.reduce((sum, other) => sum + clashes(points, other), 0) * 60 +
            (busy.get(ends[0]) ?? 0) * 18 +
            (busy.get(ends[1]) ?? 0) * 18 +
            shared(ends[0], "in", a) +
            shared(ends[1], "out", b);
          if (!best || cost < best.cost) best = { points, cost, ends };
        }
      }
    for (const end of best!.ends) busy.set(end, (busy.get(end) ?? 0) + 1);
    busy.set(`${best!.ends[0]} out`, 1).set(`${best!.ends[1]} in`, 1);
    mess += 3 * crossings(best!.points, inTheWay, 0) + taken.reduce((sum, other) => sum + clashes(best!.points, other), 0) / 2;
    taken.push(best!.points);
    const { labelAt, labelAnchor, free } = place(best!.points, link.label, labels);
    if (link.label) {
      if (!free) mess += 1;
      labels.push(labelBox(link.label, labelAt, labelAnchor));
    }
    return {
      kind: "arrow",
      points: best!.points,
      role: link.role,
      head: true,
      ...(link.dashed ? { dashed: true } : {}),
      ...(link.label ? { label: link.label, labelAt, labelAnchor } : {}),
    };
  });
  return { arrows, mess };
}

function* paths(a: Box, b: Box, out: Side, into: Side, shapes: Box[]): Generator<Point[]> {
  const flatOut = OUT[out][0] !== 0;
  const flatIn = OUT[into][0] !== 0;
  // Two shapes that share a row or a column are joined by one straight line, even when their middles differ.
  if (flatOut && flatIn && out !== into) {
    const low = Math.max(a.y, b.y) + 8;
    const high = Math.min(a.y + a.h, b.y + b.h) - 8;
    const forwards = out === "right" ? a.x + a.w < b.x : b.x + b.w < a.x;
    if (forwards && low <= high) {
      const y = Math.min(high, Math.max(low, b.h <= a.h ? b.y + b.h / 2 : a.y + a.h / 2));
      yield [[port(a, out)[0], y], [port(b, into)[0], y]];
    }
  }
  if (!flatOut && !flatIn && out !== into) {
    const low = Math.max(a.x, b.x) + 10;
    const high = Math.min(a.x + a.w, b.x + b.w) - 10;
    const forwards = out === "bottom" ? a.y + a.h < b.y : b.y + b.h < a.y;
    if (forwards && low <= high) {
      const x = Math.min(high, Math.max(low, b.w <= a.w ? b.x + b.w / 2 : a.x + a.w / 2));
      yield [[x, port(a, out)[1]], [x, port(b, into)[1]]];
    }
  }
  const p = port(a, out);
  const q = port(b, into);
  const leaves = (to: Point) => (to[0] - p[0]) * OUT[out][0] + (to[1] - p[1]) * OUT[out][1] > 9;
  const arrives = (from: Point) => (from[0] - q[0]) * OUT[into][0] + (from[1] - q[1]) * OUT[into][1] > 9;
  if (flatOut !== flatIn) {
    const corner: Point = flatOut ? [q[0], p[1]] : [p[0], q[1]];
    if (leaves(corner) && arrives(corner)) yield [p, corner, q];
    return;
  }
  // One channel across: halfway between, or just outside the shapes when an arrow has to go back round.
  const axis = flatOut ? 0 : 1;
  const edges = shapes.flatMap((s) => (flatOut ? [s.x - 16, s.x + s.w + 16] : [s.y - 16, s.y + s.h + 16]));
  for (const at of [(p[axis] + q[axis]) / 2, ...edges]) {
    const c1: Point = flatOut ? [at, p[1]] : [p[0], at];
    const c2: Point = flatOut ? [at, q[1]] : [q[0], at];
    if (at > 6 && at < (flatOut ? CANVAS - 6 : TALLEST + 20) && leaves(c1) && arrives(c2)) yield [p, c1, c2, q];
  }
  // Something stands right between the two: step out, go round it, and come back in line.
  const near = p[axis] + 14 * OUT[out][axis];
  const far = q[axis] + 14 * OUT[into][axis];
  if (out === into || (far - near) * OUT[out][axis] < 0) return;
  for (const s of shapes)
    for (const side of flatOut ? [s.y - 14, s.y + s.h + 14] : [s.x - 14, s.x + s.w + 14]) {
      if (side < 6 || side > (flatOut ? TALLEST + 20 : CANVAS - 6)) continue;
      const bend = (along: number, across: number): Point => (flatOut ? [along, across] : [across, along]);
      const across = flatOut ? 1 : 0;
      yield [p, bend(near, p[across]), bend(near, side), bend(far, side), bend(far, q[across]), q];
    }
}

const segments = (points: Point[]) => points.slice(1).map((end, i): [Point, Point] => [points[i]!, end]);
const length = (points: Point[]) => segments(points).reduce((sum, [a, b]) => sum + Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), 0);
const crossings = (points: Point[], boxes: Box[], pad: number) =>
  segments(points).reduce(
    (count, [p, q]) =>
      count + boxes.filter((s) => Math.max(p[0], q[0]) > s.x - pad && Math.min(p[0], q[0]) < s.x + s.w + pad && Math.max(p[1], q[1]) > s.y - pad && Math.min(p[1], q[1]) < s.y + s.h + pad).length,
    0,
  );
/** Counts places where two arrows cross or run along the same line. */
function clashes(one: Point[], two: Point[]): number {
  let count = 0;
  for (const [a, b] of segments(one))
    for (const [c, d] of segments(two)) {
      const apart = Math.max(a[0], b[0]) < Math.min(c[0], d[0]) - 5 || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) - 5 || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) - 5 || Math.max(c[1], d[1]) < Math.min(a[1], b[1]) - 5;
      if (!apart) count += (a[0] === b[0]) === (c[0] === d[0]) ? 3 : 1;
    }
  return count;
}

function labelBox(label: string, [x, y]: Point, anchor: Arrow["labelAnchor"]): Box {
  const w = widthOf(label, 11.5, true);
  return { x: anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x, y: y - 7, w, h: 14 };
}

/** Puts an arrow's label beside its longest stretch, where it covers no shape. */
function place(points: Point[], label: string, shapes: Box[]): { labelAt: Point; labelAnchor: Arrow["labelAnchor"]; free: boolean } {
  const w = widthOf(label, 11.5, true);
  const options = segments(points)
    .sort((a, b) => length(b) - length(a))
    .flatMap(([p, q]): { at: Point; anchor: Arrow["labelAnchor"]; x: number }[] => {
      const x = (p[0] + q[0]) / 2;
      const y = (p[1] + q[1]) / 2;
      return p[1] === q[1]
        ? [-10, 13, -26, 29, -40, 43, -54, 57].map((dy) => ({ at: [x, y + dy], anchor: "middle", x: x - w / 2 }))
        : [y, y + (q[1] - p[1]) * 0.25, y - (q[1] - p[1]) * 0.25].flatMap((at): { at: Point; anchor: Arrow["labelAnchor"]; x: number }[] => [
            { at: [x + 9, at], anchor: "start", x: x + 9 },
            { at: [x - 9, at], anchor: "end", x: x - 9 - w },
          ]);
    });
  const free = options.find((o) => o.x > 4 && o.x + w < CANVAS - 4 && !shapes.some((s) => o.x < s.x + s.w + 1 && o.x + w > s.x - 1 && o.at[1] - 7 < s.y + s.h && o.at[1] + 7 > s.y));
  const { at, anchor } = free ?? options[0]!;
  return { labelAt: at, labelAnchor: anchor, free: Boolean(free) };
}

/** Writes a finished drawing in the sketch language, so it can be shown as an example of good work. */
export function toSketch(drawing: Drawing): string {
  const shapes = drawing.items.filter(isShape);
  const names = new Map<Shape, string>();
  for (const s of shapes) {
    const base = s.label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 14) || "part";
    let name = base;
    for (let n = 2; [...names.values()].includes(name); n++) name = `${base}${n}`;
    names.set(s, name);
  }
  const at = ([x, y]: Point) => shapes.find((s) => x >= s.x - 12 && x <= s.x + s.w + 12 && y >= s.y - 12 && y <= s.y + s.h + 12);
  const n = Math.round;
  const flat = (text: string) => text.replaceAll("\n", " ").replaceAll("|", "/");
  const lines = drawing.items.flatMap((item): string[] => {
    if (isShape(item)) return [`${item.kind} ${names.get(item)} ${n(item.x)} ${n(item.y)} ${n(item.w)} ${n(item.h)} ${item.role} | ${[item.label, ...(item.lines ?? [])].map(flat).join(" | ")}`];
    if (item.kind === "region") return [`region ${n(item.x)} ${n(item.y)} ${n(item.w)} ${n(item.h)} ${item.role}${item.dashed ? "" : " solid"} | ${flat(item.label)}`];
    if (item.kind === "arrow") {
      const from = at(item.points[0]!);
      const to = at(item.points.at(-1)!);
      return from && to && from !== to ? [`arrow ${names.get(from)} -> ${names.get(to)} ${item.role}${item.dashed ? " dashed" : ""}${item.label ? ` | ${flat(item.label)}` : ""}`] : [];
    }
    if (item.kind === "text") return [`text ${n(item.x)} ${n(item.y)} ${item.anchor ?? "middle"}${(item.weight ?? 400) >= 600 ? " bold" : ""}${item.mono ? " mono" : ""} | ${item.text.split("\n").map(flat).join(" | ")}`];
    return [];
  });
  return [`title ${flat(drawing.title)}`, `caption ${flat(drawing.caption)}`, ...lines].join("\n");
}
