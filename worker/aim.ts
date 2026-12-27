// Tells the page what to point at. Sarvam Prism answers two yes or no questions for each part of the drawing: is this sentence
// about it, and does it play a role in what the sentence describes? It works in every language, and when the tutor never
// says the words on the label.
import type { Drawing } from "../shared/drawing";
import { pointAt, targetsOf, type Cue } from "../shared/follow";
import type { Question, Sarvam } from "./sarvam";

export async function aim(sentence: string, before: string, drawing: Drawing, sarvam: Sarvam): Promise<Cue[]> {
  const targets = targetsOf(drawing);
  if (!targets.length) return [];
  const questions = Object.fromEntries(
    targets.flatMap((t, i): [string, Question][] => [
      [`about${i}`, { type: "noul", instructions: `A tutor explains a drawing aloud. Is \`sentence\` about the part of the drawing called "${t.about}"?` }],
      [`role${i}`, { type: "noul", instructions: `A tutor explains a drawing aloud. Does the thing called "${t.about}" on the drawing take part in what \`sentence\` describes?` }],
    ]),
  );
  const answers = await sarvam.decide<Record<string, Question>>({ drawing: `${drawing.title}. ${drawing.caption}`, said_just_before: before, sentence }, questions);
  const scores = (kind: "about" | "role") => targets.map((_, i) => answers[`${kind}${i}`]?.noul ?? 0);
  return pointAt(sentence, targets, scores("about"), scores("role"));
}
