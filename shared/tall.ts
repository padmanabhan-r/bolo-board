// Lays a drawing out again for a phone: one part under another at a size that can be read, in the order the arrows go.
// Shrinking a wide board to a phone makes its words too small, and sliding it about hides most of it.
import { captionOf, isShape, widthOf, wrap, type Arrow, type Drawing, type Item, type Panel, type Point, type Region, type Shape, type Strip } from "./drawing";
import { TOP, allOf, fits, frameOf, meet, noteBox, panelRows, rawBox, wordsOf, type Box } from "./enlarge";
import { nameOf } from "./follow";

export const NARROW = 380;
const EDGE = 6;
const GAP = 34;
const INSET = 12;
const LANE = 16;
const NAME = 18;
const DETAIL = 15;
const PRINT = 1.28;
const LINE = 19;
/** How close an arrow has to end to a part to belong to it. */
const NEAR = 16;

type Block = { at: number; item: Shape | Panel | Strip; from: Box; own: number[]; notes: string[]; picture: boolean; box: Box };
type Group = { at: number; item: Region | null; from: Box; inside: (Block | Group)[]; box: Box };
interface Link {
  at: number;
  item: Arrow;
  from: Block;
  to: Block;
  label: string;
  /** Its name, broken over as many lines as the room beside it asks for. */
  lines: string[];
}
const isGroup = (node: Block | Group): node is Group => "inside" in node;
const middleOf = ({ x, y, w, h }: Box): Point => [x + w / 2, y + h / 2];
const holds = (box: Box, [x, y]: Point) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
const gapTo = (box: Box, [x, y]: Point) => Math.hypot(Math.max(box.x - x, 0, x - box.x - box.w), Math.max(box.y - y, 0, y - box.y - box.h));
/** How far a point is from an arrow. */
const gapToWay = ({ points }: Arrow, [x, y]: Point) =>
  Math.min(
    ...points.slice(1).map(([bx, by], i) => {
      const [ax, ay] = points[i]!;
      const long = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long));
      return Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y);
    }),
  );
const isFrame = (item: Item) => item.kind === "raw" && frameOf(item).length > 0;

/** The drawing for a phone, or null when it holds loose artwork that only makes sense where it was put. Every item keeps its place in the list. */
export function tall(drawing: Drawing): Drawing | null {
  const { items } = drawing;
  if (items.some((item) => item.kind === "cells" || (item.kind === "raw" && !item.with))) return null;

  // A part with a picture of its own moves in one piece with it.
  const blocks: Block[] = items.flatMap((item, at) => {
    if (!isShape(item) && item.kind !== "panel" && item.kind !== "strip") return [];
    const mine = items.flatMap((other, n) => ("with" in other && other.with && other.with === item.id && other.kind !== "arrow" ? [n] : []));
    const picture = mine.some((n) => isFrame(items[n]!));
    const from = picture ? allOf([item, ...mine.flatMap((n) => { const other = items[n]!; return other.kind === "text" ? [noteBox(other)!] : other.kind === "raw" ? frameOf(other) : []; })]) : { x: item.x, y: item.y, w: item.w, h: item.h };
    return [{ at, item, from, own: picture ? mine : [], notes: [], picture, box: from }];
  });
  if (!blocks.length) return null;
  const nearest = (point: Point) => blocks.map((block) => ({ block, gap: gapTo(block.from, point) })).sort((a, b) => a.gap - b.gap)[0]!;

  // Loose words belong to the arrow they name, or else to the nearest part, as one more line inside it.
  const names = new Map<number, string>();
  const now: Record<string, string> = {};
  const taken = new Set(blocks.flatMap((b) => b.own));
  items.forEach((item, n) => {
    if (item.kind !== "text" || taken.has(n)) return;
    const at = middleOf(noteBox(item)!);
    const ways = items.flatMap((other, i) => (other.kind === "arrow" && !other.label && !names.has(i) ? [{ i, gap: gapToWay(other, at) }] : [])).sort((a, b) => a.gap - b.gap);
    const owner = (item.with && blocks.find((b) => b.item.id === item.with)) || nearest(at).block;
    if (!item.with && ways[0] && ways[0].gap < 26 && ways[0].gap < gapTo(owner.from, at) + 6) {
      names.set(ways[0].i, item.text.replaceAll("\n", " "));
      now[nameOf(item, n)] = nameOf(items[ways[0].i]!, ways[0].i);
    } else {
      if (isShape(owner.item) && !owner.picture) owner.notes.push(item.text.replaceAll("\n", " "));
      now[nameOf(item, n)] = nameOf(owner.item, owner.at);
    }
  });
  if (blocks.some((b) => b.notes.join(" ").length > 170)) return null;

  // Who is inside which area. The smallest area that holds a part has it.
  const top: Group = { at: -1, item: null, from: { x: 0, y: 0, w: drawing.width, h: drawing.height }, inside: [], box: { x: 0, y: 0, w: 0, h: 0 } };
  const groups: Group[] = items.flatMap((item, at) => (item.kind === "region" ? [{ at, item, from: { x: item.x, y: item.y, w: item.w, h: item.h }, inside: [], box: item }] : []));
  const homeOf = (box: Box, not?: Group) => groups.filter((g) => g !== not && holds(g.from, middleOf(box)) && g.from.w * g.from.h > box.w * box.h).sort((a, b) => a.from.w * a.from.h - b.from.w * b.from.h)[0] ?? top;
  for (const group of groups) homeOf(group.from, group).inside.push(group);
  for (const block of blocks) homeOf(block.from).inside.push(block);
  const all = (group: Group): Block[] => group.inside.flatMap((node) => (isGroup(node) ? all(node) : [node]));

  // Which parts each arrow joins.
  const links: Link[] = [];
  for (const [at, item] of items.entries()) {
    if (item.kind !== "arrow") continue;
    const end = (point: Point, last: boolean) => {
      const { block, gap } = nearest(point);
      if (gap <= NEAR) return block;
      const area = groups.filter((g) => g.inside.length && Math.abs(gapTo(g.from, point)) <= NEAR).sort((a, b) => a.from.w * a.from.h - b.from.w * b.from.h)[0];
      return area ? all(area).at(last ? 0 : -1) : gap <= NEAR * 2 ? block : undefined;
    };
    const from = end(item.points[0]!, false);
    const to = end(item.points.at(-1)!, true);
    if (!from || !to || from === to) return null;
    const label = (item.label ?? names.get(at) ?? "").replaceAll("\n", " ");
    links.push({ at, item, from, to, label, lines: label ? [label] : [] });
  }

  // The order: along the arrows, and from the top left where they leave it open.
  const inside = (node: Block | Group) => new Set(isGroup(node) ? all(node) : [node]);
  const sorted = (group: Group): Block[] => {
    const left = group.inside.filter((node) => !isGroup(node) || all(node).length).map((node) => ({ node, has: inside(node) }));
    const place = ({ node }: { node: Block | Group }) => node.from.y + node.from.x * 0.4;
    const out: Block[] = [];
    const order: (Block | Group)[] = [];
    let last = new Set<Block>();
    while (left.length) {
      const waits = ({ has }: { has: Set<Block> }) => links.some((l) => has.has(l.to) && !has.has(l.from) && left.some((other) => other.has.has(l.from)));
      const free = left.filter((one) => !waits(one));
      const follows = (one: { has: Set<Block> }) => links.some((l) => last.has(l.from) && one.has.has(l.to));
      const next = [...(free.length ? free : left)].sort((a, b) => Number(follows(b)) - Number(follows(a)) || place(a) - place(b))[0]!;
      left.splice(left.indexOf(next), 1);
      order.push(next.node);
      last = next.has;
      out.push(...(isGroup(next.node) ? sorted(next.node) : [next.node]));
    }
    group.inside = order;
    return out;
  };
  const line = sorted(top);
  const spot = new Map(line.map((block, i) => [block, i]));
  const isNext = ({ from, to }: Link) => Math.abs(spot.get(from)! - spot.get(to)!) === 1;

  // Arrows between neighbours go straight down. The others run beside the parts, each in a lane of its own.
  const far = links.filter((l) => !isNext(l)).map((link) => ({ link, a: Math.min(spot.get(link.from)!, spot.get(link.to)!), b: Math.max(spot.get(link.from)!, spot.get(link.to)!), lane: 0 })).sort((a, b) => a.b - a.a - (b.b - b.a));
  for (const one of far) while (far.some((other) => other !== one && far.indexOf(other) < far.indexOf(one) && other.lane === one.lane && other.a < one.b && one.a < other.b)) one.lane += 1;
  const lanes = far.length ? Math.max(...far.map((f) => f.lane)) + 1 : 0;
  if (lanes > 4) return null;
  const room = NARROW - EDGE * 2 - (lanes ? lanes * LANE + 6 : 0);

  // Down the page. The names on the arrows need rows of their own, and how many depends on the widths, so it is done twice.
  let y = 0;
  const print = 11.5 * PRINT;
  const between = (i: number) => links.filter((l) => isNext(l) && Math.min(spot.get(l.from)!, spot.get(l.to)!) === i);
  const arriving = (block: Block) => far.map((f) => f.link).filter((l) => l.to === block && l.label);
  const count = (some: Link[]) => some.reduce((sum, l) => sum + l.lines.length, 0);
  // Two arrows between the same two parts have their names on either side, so those share their rows.
  const rowsIn = (pair: Link[]) => (pair.length === 2 ? Math.max(...pair.map((l) => l.lines.length)) : count(pair));
  let unreadable = false;
  const lay = (group: Group, x: number, w: number) => {
    for (const node of group.inside) {
      if (isGroup(node)) {
        const from = y;
        const cap = node.item!.label ? captionOf({ ...node.item!, scale: capScale(node.item!, w) }).h : 0;
        y += cap ? cap + 18 : INSET;
        lay(node, x + INSET, w - INSET * 2);
        y += INSET - GAP;
        node.box = { x, y: from, w, h: y - from };
        y += GAP + (all(node).some((b) => spot.get(b) === line.length - 1) ? 0 : 6);
        continue;
      }
      y += count(arriving(node)) * LINE;
      node.box = sized(node, x, y, w);
      if (node.item.kind === "strip" && stripScale(node.item, w) < 0.95) unreadable = true;
      if (isShape(node.item) && !node.picture && !fits(dressed(node, node.box.w, node.box) as Shape)) unreadable = true;
      y += node.box.h + GAP + Math.max(0, rowsIn(between(spot.get(node)!)) * LINE - 14);
    }
  };
  /** Where the arrow between two neighbours runs, and where its name goes. */
  const wayOf = (link: Link) => {
    const [upper, lower] = spot.get(link.from)! < spot.get(link.to)! ? [link.from, link.to] : [link.to, link.from];
    const pair = between(spot.get(upper)!);
    const i = pair.indexOf(link);
    const left = Math.max(upper.box.x, lower.box.x);
    const right = Math.min(upper.box.x + upper.box.w, lower.box.x + lower.box.w);
    // A caption between the two would be crossed, so the arrow keeps to the right of it.
    const caps = groups.flatMap((g) => (g.item!.label && all(g).length && g.box.y > upper.box.y && g.box.y < lower.box.y ? [captionOf({ ...g.item!, ...g.box, at: "tl", scale: capScale(g.item!, g.box.w) })] : []));
    const clear = Math.max(left + 14, ...caps.map((c) => c.x + c.w + 14));
    const end = EDGE + room;
    const middle = (left + right) / 2;
    const step = pair.length === 2 ? 26 : 20;
    const long = widthOf(link.label, print, true) > end - middle - 9;
    const start = pair.length === 1 ? (long ? left + 34 : middle) : pair.length === 2 ? middle - step / 2 : left + 24;
    const first = Math.min(right - 14 - step * (pair.length - 1), Math.max(clear, start));
    const x = first + step * i;
    const last = first + step * (pair.length - 1);
    const toRight = pair.length === 2 ? i === 1 : pair.length > 2 || end - x >= x - EDGE;
    const row = pair.length === 2 ? 0 : count(pair.slice(0, i));
    return { upper, lower, x, toRight, name: toRight ? (pair.length > 2 ? last : x) + 9 : x - 9, width: toRight ? end - (pair.length > 2 ? last : x) - 9 : x - 9 - EDGE, row };
  };
  const lines = (label: string, width: number) => (label ? wrap(label, print, width, true, 6) : []);
  for (const pass of [1, 2]) {
    y = TOP + EDGE;
    lay(top, EDGE, room);
    if (pass === 1) {
      const widths = links.map((link) => (isNext(link) ? wayOf(link).width : link.to.box.w * (links.some((l) => l !== link && isNext(l) && (l.to === link.to || l.from === link.to)) ? 0.5 : 1) - 24));
      links.forEach((link, i) => (link.lines = lines(link.label, widths[i]!)));
    }
  }
  if (unreadable) return null;

  const moved = new Map<number, Item>();
  for (const group of groups) moved.set(group.at, all(group).length ? { ...group.item!, ...group.box, at: "tl", scale: capScale(group.item!, group.box.w) } : { kind: "text", x: 0, y: TOP, text: "", size: 1 });
  for (const block of blocks) {
    const k = block.picture ? block.box.w / block.from.w : 1;
    const go = { x: block.box.x - block.from.x * k, y: block.box.y - block.from.y * k };
    if (!block.picture) {
      moved.set(block.at, dressed(block, block.box.w, block.box));
      continue;
    }
    for (const n of [block.at, ...block.own]) {
      const item = items[n]!;
      if (item.kind !== "raw" || isFrame(item)) moved.set(n, shifted(item, go, k));
    }
  }
  // A small mark goes along with the picture it was put on.
  items.forEach((item, n) => {
    if (item.kind !== "raw" || moved.has(n)) return;
    const box = rawBox(item.svg, 1);
    const [on] = blocks.filter((b) => b.picture && gapTo(b.from, middleOf(box)) < 40).sort((a, b) => gapTo(a.from, middleOf(box)) - gapTo(b.from, middleOf(box)));
    if (!on) return void moved.set(n, { kind: "raw", svg: "", with: item.with });
    const k = on.box.w / on.from.w;
    moved.set(n, shifted(item, { x: on.box.x - on.from.x * k, y: on.box.y - on.from.y * k }, k));
  });

  // The arrows.
  const beside = new Map<Block, Link[]>();
  for (const { link } of far) for (const block of [link.from, link.to]) beside.set(block, [...(beside.get(block) ?? []), link]);
  const sideOf = (block: Block, link: Link) => {
    const mine = beside.get(block)!.sort((a, b) => spot.get(a.from === block ? a.to : a.from)! - spot.get(b.from === block ? b.to : b.from)!);
    return block.box.y + (block.box.h * (mine.indexOf(link) + 1)) / (mine.length + 1);
  };
  for (const link of links) {
    const { item, from, to, label } = link;
    const words = { scale: PRINT, label: label ? link.lines.join("\n") : undefined };
    const lane = far.find((f) => f.link === link)?.lane;
    const straight = { ...item, ...words, curve: false, width: undefined };
    if (lane === undefined) {
      const { upper, lower, x, toRight, name, row } = wayOf(link);
      const high = upper.box.y + upper.box.h + (upper.item.kind === "diamond" ? edgeIn(upper.box, x) : 0);
      const low = lower.box.y - (lower.item.kind === "diamond" ? edgeIn(lower.box, x) : 0);
      const points: Point[] = [[x, high + 3], [x, low - 4]];
      moved.set(link.at, { ...straight, points: upper === from ? points : points.reverse(), labelAt: [name, upper.box.y + upper.box.h + 15 + row * LINE], labelAnchor: toRight ? "start" : "end" });
      continue;
    }
    const x = EDGE + room + 12 + lane * LANE;
    const a = sideOf(from, link);
    const b = sideOf(to, link);
    const right = ({ box, item: part }: Block, at: number) => box.x + box.w - (part.kind === "diamond" ? (box.w / 2) * (Math.abs(at - box.y - box.h / 2) / (box.h / 2)) : 0);
    const own = arriving(to);
    const above = count(own.slice(own.indexOf(link)));
    moved.set(link.at, { ...straight, points: [[right(from, a) + 3, a], [x, a], [x, b], [right(to, b) + 5, b]], labelAt: [to.box.x + to.box.w - 22, to.box.y + 7 - above * LINE], labelAnchor: "end" });
  }
  items.forEach((item, n) => {
    if (!moved.has(n)) moved.set(n, item.kind === "text" ? { ...item, text: "", x: 0, y: TOP, with: item.with ?? nearest(middleOf(noteBox(item)!)).block.item.id } : item);
  });
  return { ...drawing, width: NARROW, height: y - GAP + EDGE, items: items.map((_, n) => moved.get(n)!), full: true, moved: now };
}

/** How far in the edge of a diamond is, at a place along its width. */
const edgeIn = ({ x, w, h }: Box, at: number) => -(h / 2) * (Math.abs(at - x - w / 2) / (w / 2));
const capScale = (region: Region, w: number) => (region.label ? Math.min(1.16, (w - 24) / captionOf({ ...region, scale: 1 }).w) : 1);
const stripScale = ({ cells }: Strip, w: number) => Math.min(PRINT, ...cells.map((cell) => (w / cells.length - 10) / Math.max(1, widthOf(cell, 11.5, true))));

/** A part at the size of its words. */
function sized(block: Block, x: number, y: number, w: number): Box {
  const { item, from, picture } = block;
  if (picture) {
    const k = Math.min(1.2, w / from.w);
    return { x: x + (w - from.w * k) / 2, y, w: from.w * k, h: from.h * k };
  }
  if (item.kind === "panel") {
    const { lines } = panelRows(item.rows, w, PRINT);
    return { x, y, w, h: 34 + 4 * PRINT + lines.reduce((sum, l) => sum + l.length * 15 * PRINT + 13, 0) };
  }
  if (item.kind === "strip") return { x, y, w, h: 44 };
  const wide = item.kind === "diamond" ? w : Math.min(w, 340);
  let h = item.kind === "diamond" ? 84 : 48;
  while (h < 400 && !fits(dressed(block, wide, { x, y, w: wide, h }) as Shape)) h += 4;
  return { x: x + (w - wide) / 2, y, w: wide, h };
}
function dressed({ item, notes }: Block, w: number, box: Box): Item {
  if (item.kind === "panel") return { ...item, ...box, scale: PRINT };
  if (item.kind === "strip") return { ...item, ...box, scale: stripScale(item, w) };
  const label = item.label.replaceAll("\n", " ");
  return { ...item, ...box, label, lines: [...(item.lines ?? []), ...notes], size: NAME, detail: DETAIL };
}
/** Moves something in one piece. */
function shifted(item: Item, to: { x: number; y: number }, k: number): Item {
  if (item.kind === "raw") return { ...item, svg: `<g transform="translate(${to.x.toFixed(1)} ${to.y.toFixed(1)}) scale(${k.toFixed(3)})">${item.svg}</g>` };
  if (item.kind === "text") return { ...item, x: item.x * k + to.x, y: item.y * k + to.y, size: item.size * k };
  if (isShape(item)) return { ...item, x: item.x * k + to.x, y: item.y * k + to.y, w: item.w * k, h: item.h * k, size: (item.size ?? 13) * k, detail: (item.detail ?? 11.5) * k };
  return item;
}

/** What is still wrong with a drawing laid out this way. For the tests. */
export function faultsOf(drawing: Drawing): string[] {
  const out: string[] = [];
  const parts = drawing.items.filter((i): i is Shape | Panel | Strip => isShape(i) || i.kind === "panel" || i.kind === "strip");
  const say = (i: Shape | Panel | Strip) => ("label" in i ? i.label : i.cells[0]);
  parts.forEach((a, n) => {
    if (a.x < 0 || a.x + a.w > drawing.width || a.y < TOP || a.y + a.h > drawing.height) out.push(`"${say(a)}" leaves the board`);
    for (const b of parts.slice(n + 1)) if (meet(a, b)) out.push(`"${say(a)}" and "${say(b)}" overlap`);
    if (isShape(a) && !fits(a)) out.push(`the words of "${a.label}" do not fit: ${wordsOf(a).map((t) => t.text).join(" / ")}`);
  });
  for (const item of drawing.items) {
    if (item.kind !== "arrow") continue;
    const box = noteBox(item);
    if (box && (box.x < 0 || box.x + box.w > drawing.width)) out.push(`the name "${item.label}" leaves the board`);
    if (box) for (const part of parts) if (meet(box, part)) out.push(`the name "${item.label}" covers "${say(part)}"`);
    for (const [i, [bx, by]] of item.points.entries()) {
      if (!i) continue;
      const [ax, ay] = item.points[i - 1]!;
      const run = { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx), h: Math.abs(ay - by) };
      for (const part of parts) if (part.kind !== "diamond" && meet(run, { x: part.x + 1, y: part.y + 1, w: part.w - 2, h: part.h - 2 })) out.push(`an arrow crosses "${say(part)}"`);
    }
  }
  const notes = drawing.items.flatMap((i) => (i.kind === "arrow" || i.kind === "region" ? (noteBox(i) ? [noteBox(i)!] : []) : []));
  notes.forEach((a, n) => notes.slice(n + 1).some((b) => meet(a, b)) && out.push("two names overlap"));
  return out;
}
