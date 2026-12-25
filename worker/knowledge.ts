// The public question set: finds the written answer that fits what the learner asked, in any of the eleven languages,
// and the diagram that was drawn for it.
import drawings from "../data/drawings.json";
import questions from "../data/questions.json";
import type { Drawing } from "../shared/drawing";
import type { Topic } from "../shared/lesson";
import { readSketch, toSketch } from "../shared/sketch";
import { likeness, unpack } from "./vectors";

export interface Known {
  id: string;
  area: string;
  question: string;
  answer: string;
  formulas: string[];
}
interface Stored extends Known {
  vector: string;
}
export interface Match extends Known {
  score: number;
}

/** Below this, the closest question is about something else. In a trial, right matches scored 0.827 and up, wrong ones 0.812 and down. */
export const CLOSE_ENOUGH = 0.82;
const all = questions as Stored[];
const library = drawings as unknown as Record<string, Drawing>;

// Unpacked once when the server starts, so no lesson waits for it.
const vectors = all.map((q) => unpack(q.vector));
const nearest = (embedding: number[]): Match[] =>
  vectors
    .map((v, i) => ({ i, score: likeness(v, embedding) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 40)
    .map(({ i, score }) => ({ ...all[i]!, score }));

/** The questions nearest to what was asked, best first, leaving out any that are about something else. */
export const closest = (embedding: number[], most = 2): Match[] => nearest(embedding).slice(0, most).filter((m) => m.score >= CLOSE_ENOUGH);

/** What marks on an AI question are filed under when it is not in the set. */
export const AI = "AI and machine learning";
const areas = new Set([AI, ...all.map((q) => q.area)]);
export const isAI = (area: string) => areas.has(area);

export const byId = (id: string): Known | undefined => all.find((q) => q.id === id);
export const everyQuestion = (): Known[] => all;
export const drawingFor = (id: string): Drawing | undefined => library[id];
export const topicFor = ({ id, question, area, formulas }: Known): Topic => ({ id, question, area, ...(formulas.length ? { formulas } : {}) });

/** A finished diagram written in the sketch language, or null when it cannot be said in it. */
const written = new Map<string, string | null>();
function example(id: string): string | null {
  if (!written.has(id)) {
    const drawing = library[id];
    // A few diagrams rely on free-hand SVG, which the sketch language cannot say.
    const sketch = drawing && drawing.items.filter((i) => i.kind === "raw").length <= 2 ? toSketch(drawing) : null;
    written.set(id, sketch && readSketch(sketch).problems.length === 0 ? sketch : null);
  }
  return written.get(id)!;
}

/** Two finished diagrams on nearby subjects, to show the model what good looks like. */
export function examplesFor(embedding: number[]): string[] {
  const examples: string[] = [];
  for (const { id } of nearest(embedding)) {
    const sketch = example(id);
    if (sketch) examples.push(sketch);
    if (examples.length === 2) break;
  }
  return examples;
}
