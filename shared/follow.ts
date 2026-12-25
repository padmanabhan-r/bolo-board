// Works out which part of the drawing the tutor is talking about. Technical terms stay in English in every language, so
// the English words in a sentence can be matched to the labels on the board.
import type { Shape } from "./drawing";

export interface Cue {
  id: string;
  /** How far into the sentence the part is named, from 0 to 1. */
  at: number;
}

const COMMON = new Set("the and for with from into that this your you are not one two its per each any all how what why when then than top new out has have can will use used uses using get gets".split(" "));
const stem = (word: string) => word.replace(/(?:ies)$/, "y").replace(/(?:ing|ed|er|es|s)$/, "");
const wordsIn = (text: string) => [...text.toLowerCase().matchAll(/[a-z][a-z0-9]{2,}/g)].filter((m) => !COMMON.has(m[0])).map((m) => ({ word: stem(m[0]), at: m.index }));

export function cuesFor(sentence: string, shapes: Shape[]): Cue[] {
  const spoken = wordsIn(sentence);
  const found = new Map<number, { id: string; score: number }>();
  for (const { id, label } of shapes) {
    const wanted = [...new Set(wordsIn(label).map((w) => w.word))];
    const heard = wanted.flatMap((word) => spoken.find((s) => s.word === word) ?? []);
    const score = heard.length / wanted.length;
    if (!heard.length || score < 0.5) continue;
    const at = Math.min(...heard.map((h) => h.at));
    // When two labels share a word, the one that was named more fully wins.
    const other = found.get(at);
    if (!other || score * heard.length > other.score) found.set(at, { id, score: score * heard.length });
  }
  return [...found].sort(([a], [b]) => a - b).map(([at, { id }]) => ({ id, at: at / sentence.length }));
}
