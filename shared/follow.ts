// Works out which part of the drawing the tutor is talking about, and so what to draw next. Technical terms stay in English
// in every language, so the English words in a sentence can be matched to the labels on the board.
import { isShape, shapesOf, type Arrow, type Drawing, type Item, type Panel, type Point, type Shape } from "./drawing";

export interface Cue {
  id: string;
  /** How far into the sentence the part is named, from 0 to 1. */
  at: number;
}
type Named = Pick<Shape, "id" | "label" | "lines">;

const COMMON = new Set("the and for with from into that this your you are not one two its per each any all how what why when then than top new out has have can will use used uses using get gets".split(" "));
const stem = (word: string) => word.replace(/(?:ies)$/, "y").replace(/(?:ing|ed|er|es|s)$/, "");
const wordsIn = (text: string) => [...text.toLowerCase().matchAll(/[a-z][a-z0-9]{2,}/g)].filter((m) => !COMMON.has(m[0])).map((m) => ({ word: stem(m[0]), at: m.index }));
const setOf = (text: string) => new Set(wordsIn(text).map((w) => w.word));
/** How much of a label must be said, counting a word less when other labels share it. */
const ENOUGH = 0.6;

export function cuesFor(sentence: string, shapes: Named[]): Cue[] {
  const spoken = new Map<string, number>();
  for (const { word, at } of wordsIn(sentence)) if (!spoken.has(word)) spoken.set(word, at);
  const parts = shapes.map((s) => ({ id: s.id, label: setOf(s.label), detail: setOf((s.lines ?? []).join(" ")) }));
  const labelled = (word: string) => parts.filter((p) => p.label.has(word)).length;
  const anywhere = (word: string) => parts.filter((p) => p.label.has(word) || p.detail.has(word)).length;
  const found = new Map<number, { id: string; score: number }[]>();
  for (const { id, label, detail } of parts) {
    const heard = [...label].filter((word) => spoken.has(word));
    if (!heard.length) continue;
    // One word that half the board uses says nothing about which part is meant.
    if (heard.length === 1 && anywhere(heard[0]!) > 2) continue;
    const weigh = (words: Iterable<string>) => [...words].reduce((sum, word) => sum + 1 / labelled(word), 0);
    const said = weigh(heard) / weigh(label);
    const backing = [...detail].filter((word) => !label.has(word) && spoken.has(word)).length;
    if (said < ENOUGH && !(said >= 0.45 && backing)) continue;
    const at = Math.min(...heard.map((word) => spoken.get(word)!));
    found.set(at, [...(found.get(at) ?? []), { id, score: said * heard.length + backing * 0.3 }]);
  }
  return [...found]
    .sort(([a], [b]) => a - b)
    .flatMap(([at, rivals]) => {
      // When two labels share a word, the one that was named more fully wins. If neither was, light nothing.
      const [best, next] = rivals.sort((a, b) => b.score - a.score);
      return next && next.score > best!.score * 0.9 ? [] : [{ id: best!.id, at: at / sentence.length }];
    });
}

const inside = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }, [px, py]: Point, pad: number) => px >= x - pad && px <= x + w + pad && py >= y - pad && py <= y + h + pad;
/** The parts an arrow starts from and points to. */
export const endsOf = (arrow: Arrow, shapes: Shape[]) => ({
  from: shapes.find((s) => inside(s, arrow.points[0]!, 10))?.id,
  to: shapes.find((s) => inside(s, arrow.points.at(-1)!, 10))?.id,
});

function middleOf(item: Item): Point {
  if (item.kind === "text") return [item.x, item.y];
  if (item.kind === "cells") return [item.x + ((item.rows[0]?.length ?? 1) * item.cell) / 2, item.y + (item.rows.length * item.cell) / 2];
  if (item.kind === "raw") return [Number(item.svg.match(/\s(?:x|x1|cx)="([\d.]+)"/)?.[1] ?? 0), Number(item.svg.match(/\s(?:y|y1|cy)="([\d.]+)"/)?.[1] ?? 0)];
  if (item.kind === "arrow") return item.points[Math.floor(item.points.length / 2)]!;
  return [item.x + item.w / 2, item.y + item.h / 2];
}

/** An answer is about this long. While the rest is still being written, the drawing is paced for it. */
const USUAL = 7;

/** For parts in reading order, the sentence each is drawn in. The ones nobody names are spread evenly between those that are, so the board fills up as the voice goes on. */
function paced(named: (number | undefined)[], last: number): number[] {
  const fixed = named.flatMap((at, i): Point[] => (at === undefined ? [] : [[i, at]]));
  if (named[0] === undefined) fixed.unshift([0, 0]);
  if (named.length > 1 && named.at(-1) === undefined) fixed.push([named.length - 1, last]);
  return named.map((at, i) => {
    if (at !== undefined) return at;
    const next = fixed.findIndex(([n]) => n >= i);
    const [b, to] = fixed[next]!;
    const [a, from] = fixed[next - 1] ?? [b, to];
    return b === a ? to : Math.round(from + ((to - from) * (i - a)) / (b - a));
  });
}

/** For each item of the drawing, the sentence it is drawn in. The board is complete by the end. */
export function planFor(drawing: Drawing, sentences: string[], known: (Cue[] | undefined)[] = [], whole = true): number[] {
  const shapes = shapesOf(drawing);
  const last = Math.max(0, sentences.length - 1, whole ? 0 : USUAL - 1);
  const named = new Map<string, number>();
  const nameable: Named[] = [...shapes, ...drawing.items.filter((i): i is Panel => i.kind === "panel").map((p) => ({ id: `panel ${p.label}`, label: p.label }))];
  sentences.forEach((sentence, i) => (known[i] ?? cuesFor(sentence, nameable)).forEach(({ id }) => named.has(id) || named.set(id, i)));
  const steps = paced(shapes.map((s) => named.get(s.id)), last);
  const step = new Map(shapes.map((s, i) => [s.id, steps[i]!]));
  const nearest = (item: Item) => {
    const [x, y] = middleOf(item);
    let best = 0;
    let gap = Infinity;
    for (const s of shapes) {
      const away = Math.hypot(Math.max(s.x - x, 0, x - s.x - s.w), Math.max(s.y - y, 0, y - s.y - s.h));
      if (away < gap) [best, gap] = [step.get(s.id)!, away];
    }
    return best;
  };
  return drawing.items.map((item) => {
    if (isShape(item)) return step.get(item.id)!;
    if ("with" in item && item.with && step.has(item.with)) return step.get(item.with)!;
    if (item.kind === "panel") return named.get(`panel ${item.label}`) ?? last;
    if (item.kind === "region") return Math.min(last, ...shapes.filter((s) => inside(item, middleOf(s), 0)).map((s) => step.get(s.id)!));
    if (item.kind === "arrow") {
      const { from, to } = endsOf(item, shapes);
      return from || to ? Math.max(step.get(from ?? to!)!, step.get(to ?? from!)!) : nearest(item);
    }
    return nearest(item);
  });
}
