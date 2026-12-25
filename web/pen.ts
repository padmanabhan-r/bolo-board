// The pen: outlines with small, steady slips, so a drawing looks inked by hand. The same part always gets the same ones.
import type { Point } from "../shared/drawing";

function slips(seed: string): () => number {
  let h = [...seed].reduce((sum, c) => Math.imul(sum ^ c.charCodeAt(0), 16777619), 2166136261);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) ^ (h >>> 13);
    return ((h >>> 4) % 1000) / 500 - 1;
  };
}
const towards = ([ax, ay]: Point, [bx, by]: Point, by_: number): Point => {
  const far = Math.hypot(bx - ax, by - ay) || 1;
  const share = Math.min(0.5, by_ / far);
  return [ax + (bx - ax) * share, ay + (by - ay) * share];
};
const at = ([x, y]: Point) => `${x.toFixed(1)},${y.toFixed(1)}`;
/** A side that bows a little, never enough to look like a mistake. */
function side(from: Point, to: Point, slip: number): string {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const bow = slip * Math.min(2.2, long * 0.02);
  return `Q${at([(from[0] + to[0]) / 2 - ((to[1] - from[1]) / long) * bow, (from[1] + to[1]) / 2 + ((to[0] - from[0]) / long) * bow])} ${at(to)}`;
}
/** Rounds a corner the way a circle would. */
function corner(from: Point, tip: Point, to: Point): string {
  const pull = (p: Point): Point => [p[0] + (tip[0] - p[0]) * 0.55, p[1] + (tip[1] - p[1]) * 0.55];
  return `C${at(pull(from))} ${at(pull(to))} ${at(to)}`;
}

/** A closed shape through these corners. */
export function outline(points: Point[], radius: number, seed: string): string {
  const slip = slips(seed);
  const last = points.length;
  const starts = points.map((p, i) => towards(p, points[(i + 1) % last]!, radius));
  const ends = points.map((p, i) => towards(p, points[(i - 1 + last) % last]!, radius));
  let path = `M${at(starts[0]!)}`;
  for (let i = 1; i <= last; i++) {
    const n = i % last;
    path += side(i === 1 ? starts[0]! : starts[i - 1]!, ends[n]!, slip()) + corner(ends[n]!, points[n]!, starts[n]!);
  }
  return `${path}Z`;
}
/** An open line that rounds its bends. */
export function trail(points: Point[], radius: number, seed: string): string {
  const slip = slips(seed);
  let from = points[0]!;
  let path = `M${at(from)}`;
  for (let i = 1; i < points.length; i++) {
    const tip = points[i]!;
    const next = points[i + 1];
    if (!next) path += side(from, tip, slip() * 0.7);
    else {
      const before = towards(tip, points[i - 1]!, radius);
      const after = towards(tip, next, radius);
      path += side(from, before, slip() * 0.7) + corner(before, tip, after);
      from = after;
    }
  }
  return path;
}
export const boxed = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
