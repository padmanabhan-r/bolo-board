// How the board shows what the tutor is explaining. Zoom brings the part forward and lets the rest fade; Circle puts a marker
// ring round it. The learner chooses in the account menu, and this browser remembers.
import { captionOf, isShape, type Drawing, type Item } from "../shared/drawing";
import { TOP, allOf, frameOf, meet, noteBox, solids, type Box } from "../shared/enlarge";
import { nameOf } from "../shared/follow";

export const WAYS = { zoom: "Zoom", circle: "Circle" } as const;
export type Pointing = keyof typeof WAYS;
const KEPT = "bolo-pointing";

export function pointing(): Pointing {
  try {
    return localStorage.getItem(KEPT) === "circle" ? "circle" : "zoom";
  } catch {
    return "zoom";
  }
}
/** Takes effect at once, also in the middle of a sentence: app.css reads it from the page. */
export function pointBy(way: Pointing) {
  document.documentElement.dataset.pointing = way;
  try {
    localStorage.setItem(KEPT, way);
  } catch {
    // Without storage the choice lasts until the page closes.
  }
}

/** How a part comes forward: how much larger it gets, and the point it grows from. */
export interface Pop {
  scale: number;
  x: number;
  y: number;
}
const SCALES = [1.3, 1.25, 1.2, 1.15, 1.1];
/** What a part grows by when there is no room at all, so it still stands out. */
const LEAST = 1.07;
/** Places inside a part to grow from, the middle first. From its top edge, for one, it only grows down. */
const FROM = [0.5, 0.25, 0.75, 0, 1].flatMap((x) => [0.5, 0.25, 0.75, 0, 1].map((y) => [x, y] as const)).sort((a, b) => far(a) - far(b));
function far([x, y]: readonly [number, number]) {
  return Math.abs(x - 0.5) + Math.abs(y - 0.5);
}
const CLEAR = 2;

const grown = ({ x, y, w, h }: Box, { scale, x: fromX, y: fromY }: Pop): Box => ({ x: fromX + (x - fromX) * scale, y: fromY + (y - fromY) * scale, w: w * scale, h: h * scale });

/** The most a part can grow without leaving the board or covering anything in `others`. */
export function popOf(part: Box, board: Box, others: Box[]): Pop {
  const inWay = others.filter((other) => !meet(other, part));
  for (const scale of SCALES) {
    for (const [fx, fy] of FROM) {
      const pop = { scale, x: part.x + part.w * fx, y: part.y + part.h * fy };
      const { x, y, w, h } = grown(part, pop);
      const near = { x: x - CLEAR, y: y - CLEAR, w: w + CLEAR * 2, h: h + CLEAR * 2 };
      if (near.x >= board.x && near.y >= board.y && near.x + near.w <= board.x + board.w && near.y + near.h <= board.y + board.h && !inWay.some((other) => meet(other, near))) return pop;
    }
  }
  return { scale: LEAST, x: part.x + part.w / 2, y: part.y + part.h / 2 };
}

/** What happens to a drawing while one of its parts is explained: how each part grows, and the loose words it then covers. */
export function popsOf({ items, width, height }: Drawing): Map<string, Pop & { covers: number[] }> {
  const board = { x: 0, y: TOP, w: width, h: height - TOP };
  const captions = items.flatMap((item) => (item.kind === "region" && item.label ? [captionOf(item)] : []));
  const boxes = items.map((item) => (item.kind === "region" ? [] : item.kind === "raw" ? frameOf(item) : solids(item, 1)));
  return new Map(
    items.flatMap((item, i) => {
      if (!isShape(item) && item.kind !== "panel" && item.kind !== "strip") return [];
      const name = nameOf(item, i);
      // A part with a picture of its own comes forward with it, and with the words on it, so all of that has to fit.
      const own = items.flatMap((other, n) => (belongsTo(other) === name ? [{ n, box: other.kind === "raw" ? frameOf(other) : other.kind === "text" ? [noteBox(other)!] : [] }] : []));
      const whole = own.some(({ n }) => items[n]!.kind === "raw" && boxes[n]!.length) ? allOf([item, ...own.flatMap(({ box }) => box)]) : item;
      const mine = new Set([i, ...own.map(({ n }) => n)]);
      const pop = popOf(whole, board, [...captions, ...boxes.filter((_, n) => !mine.has(n)).flat()]);
      const now = grown(whole, pop);
      const covers = items.flatMap((other, n) => {
        const words = belongsTo(other) === name ? null : noteBox(other);
        return words && meet(words, now) && !meet(words, whole) ? [n] : [];
      });
      return [[name, { ...pop, covers }] as const];
    }),
  );
}
export const belongsTo = (item: Item) => ("with" in item ? item.with : undefined);
