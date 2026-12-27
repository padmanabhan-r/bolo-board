// Works out what the tutor is pointing at. The server asks which parts of the drawing a sentence is about, and this turns the
// answers into moments. When there are no answers, the English words in the sentence are matched to the labels on the board:
// technical terms stay in English in every language.
import { isShape, type Drawing, type Item, type Point, type Region, type Shape } from "./drawing";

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
/** What an item is called when the tutor points at it. Parts have a name of their own; the rest go by their place in the list. */
export const nameOf = (item: Item, index: number) => (isShape(item) ? item.id : `#${index}`);

/** Something the tutor can point at. The same words in the same area count once, however often they are drawn. */
export interface Target {
  ids: string[];
  label: string;
  /** Everything written on it, and the area it is in. */
  about: string;
  area: boolean;
  /** Someone in a sequence diagram. What they send says more, so they are pointed at only when no message fits. */
  person?: boolean;
}
function writingOn(item: Item): string[] {
  if (isShape(item)) return [item.label, ...(item.lines ?? [])];
  if (item.kind === "panel") return [item.label, ...item.rows];
  if (item.kind === "region") return [item.label];
  if (item.kind === "strip") return item.cells;
  // Words that belong to a part are pointed at with it.
  return item.kind === "text" && !item.with ? [item.text] : [];
}
export function targetsOf({ items }: Drawing): Target[] {
  const areas = items.filter((i): i is Region => i.kind === "region" && Boolean(i.label));
  const found = new Map<string, Target>();
  items.forEach((item, i) => {
    const words = writingOn(item).filter(Boolean).map((w) => w.replaceAll("\n", " "));
    if (!/\p{L}{2}/u.test(words.join(" "))) return;
    const area = item.kind === "region";
    const middle: Point = "w" in item && "h" in item ? [item.x + item.w / 2, item.y + item.h / 2] : "x" in item ? [item.x, item.y] : [0, 0];
    const around = area ? undefined : areas.find((a) => inside(a, middle, 0));
    const about = `${words.join(", ")}${area ? " (the whole area)" : around ? ` (inside "${around.label.replaceAll("\n", " ")}")` : ""}`;
    const same = found.get(about);
    if (same) same.ids.push(nameOf(item, i));
    else found.set(about, { ids: [nameOf(item, i)], label: item.kind === "strip" ? words.join(" ") : words[0]!, about, area });
  });
  return [...found.values()];
}

/** How likely it must be that a sentence is about a part. In a trial on real answers, wrong parts scored 0.5 and down. */
const LIKELY = 0.55;
/** When it is about none of them, the part that most likely plays a role in it is pointed at, if it is at least this likely. */
const INVOLVED = 0.7;
/** Others this near the best one are pointed at too. */
const NEAR = 0.12;
const MOST = 3;
/** Two parts named within this share of a sentence are pointed at together, so nothing flickers. */
const TOGETHER = 0.12;

/** Turns how likely it is that a sentence is about each target, and that each plays a role in it, into what to point at and when. Cues with the same `at` belong together; later ones take over. */
export function pointAt(sentence: string, targets: Target[], about: number[], involved: number[] = []): Cue[] {
  const rank = (scores: number[], least: number) => targets.map((target, i) => ({ target, score: scores[i] ?? 0 })).filter((t) => t.score >= least).sort((a, b) => b.score - a.score);
  const likely = rank(about, LIKELY);
  const messages = likely.filter((t) => !t.target.person);
  const direct = messages.length ? messages : likely;
  const ranked = direct.length ? direct : rank(involved, INVOLVED).slice(0, 1);
  const best = ranked[0];
  if (!best) return [];
  // An area is pointed at by itself. Beside one of its own parts it would only blur which is meant.
  const chosen = best.target.area ? [best] : ranked.filter((t) => !t.target.area && t.score >= best.score - NEAR).slice(0, MOST);
  const spoken = wordsIn(sentence);
  const found = chosen.map(({ target }) => {
    const label = setOf(target.label);
    return { ids: target.ids, said: spoken.find((w) => label.has(w.word))?.at };
  });
  // Parts the sentence names come before others that are only close to its subject. The best one always stays.
  const named = found.some((f) => f.said !== undefined);
  const placed = found
    .filter((f, i) => i === 0 || !named || f.said !== undefined)
    .map(({ ids, said = 0 }) => ({ ids, at: said / sentence.length }))
    .sort((a, b) => a.at - b.at);
  // The first is pointed at from the start of the sentence.
  let now = 0;
  let from = placed[0]!.at;
  return placed.flatMap(({ ids, at }) => {
    if (at - from > TOGETHER) now = from = at;
    return ids.map((id) => ({ id, at: now }));
  });
}
