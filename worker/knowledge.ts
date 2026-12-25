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

let vectors: Float32Array[] | undefined;
const nearest = (embedding: number[]): Match[] => {
  vectors ??= all.map((q) => unpack(q.vector));
  return vectors.map((v, i) => ({ ...all[i]!, score: likeness(v, embedding) })).sort((a, b) => b.score - a.score);
};

/** The questions nearest to what was asked, best first, leaving out any that are about something else. */
export const closest = (embedding: number[], most = 2): Match[] => nearest(embedding).slice(0, most).filter((m) => m.score >= CLOSE_ENOUGH);

export const byId = (id: string): Known | undefined => all.find((q) => q.id === id);
export const everyQuestion = (): Known[] => all;
export const drawingFor = (id: string): Drawing | undefined => library[id];
export const topicFor = ({ id, question, area, formulas }: Known): Topic => ({ id, question, area, ...(formulas.length ? { formulas } : {}) });

/** Two finished diagrams on nearby subjects, written in the sketch language, to show the model what good looks like. */
let shown: Map<string, string> | undefined;
export function examplesFor(embedding: number[]): string[] {
  shown ??= new Map(
    Object.entries(library)
      // A few diagrams rely on free-hand SVG, which the sketch language cannot say.
      .filter(([, d]) => d.items.filter((i) => i.kind === "raw").length <= 2)
      .map(([id, d]) => [id, toSketch(d)] as const)
      .filter(([, sketch]) => readSketch(sketch).drawing),
  );
  return nearest(embedding)
    .filter((m) => shown!.has(m.id))
    .slice(0, 2)
    .map((m) => shown!.get(m.id)!);
}
