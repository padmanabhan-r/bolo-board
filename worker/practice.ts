// The learner answers in English, as they would in the interview. Sarvam Prism marks the answer and checks which parts of
// the diagram it covered; Sarvam 105B says what to fix and how a strong version sounds.
import { shapesOf, type Drawing, type Shape } from "../shared/drawing";
import type { Board, Marks, Topic } from "../shared/lesson";
import { sentencesOf } from "../shared/sentences";
import { voiceOf } from "../shared/voice";
import { EXPERIENCE } from "./coach";
import { byId, drawingFor, examplesFor, isAI } from "./knowledge";
import { Speech, drawPicture, type Before, type Clip, type Learner, type Send } from "./lesson";
import { factsFor } from "./facts";
import type { Question, Sarvam } from "./sarvam";
import { termsFor } from "./terms";

export interface Practice extends Before {
  learner: Learner;
  clips: Clip[];
  topic: Topic;
  /** The drawing an earlier answer to this question was checked against. */
  earlier?: Board;
}

const LEVELS = 4;
/** How sure Prism must be that a part was mentioned. Parts nobody mentioned score well under this, so it errs towards the learner. */
const SAID = 0.3;
const SCALES = {
  correct: {
    type: "score",
    instructions:
      "Is what the learner said true? Judge the main claim first: what the thing is and how it works. A fluent answer built on a wrong main claim is wrong. Do not take marks off here for what they left out.",
    criteria: ["The main claim is wrong, or it is not about the question", "The main claim is mostly wrong, with a true detail or two", "The main claim is right, but a real mistake comes with it", "Right, with a small slip", "Everything they said is right"],
  },
  complete: {
    type: "score",
    instructions: "Did the learner answer the interview question fully for a 90-second spoken answer? The reference is longer than anyone would say, so look for its main idea and main steps, not its details.",
    criteria: ["Says almost nothing about it", "Touches one main point", "Explains the main idea but skips several main steps", "Explains the main idea and most main steps", "Explains the main idea, the main steps and a trade-off or example"],
  },
  clear: {
    type: "score",
    instructions: "If an interviewer heard only the learner's answer, how easy would it be to follow?",
    criteria: ["Impossible to follow", "Hard to follow", "Can be followed with effort", "Easy to follow", "Clear, direct and in a sensible order"],
  },
} satisfies Record<string, Question>;

/** Marks out of 10 from Prism's answers. Being right counts most, and sounding clear cannot rescue a wrong answer. */
export function marksFrom(scores: Record<"correct" | "complete" | "clear", number>, covered: string[] | null): Marks {
  const outOfTen = (score: number) => Math.round((score / LEVELS) * 100) / 10;
  const correct = outOfTen(scores.correct);
  const complete = outOfTen(scores.complete);
  const clear = outOfTen(scores.clear);
  const total = Math.min(correct * 0.4 + complete * 0.35 + clear * 0.25, correct + 1);
  return { correct, complete, clear, covered, total: Math.round(total * 10) / 10 };
}

const STRONGER = `You give a learner their own spoken answer back, made stronger, so they can say it next time.
- Keep each of their sentences that is right, almost word for word and in their order. Fix only mistakes.
- Then add two sentences, or three at most: the missing step that explains why it works, and what it leads to. Leave the rest of what they missed out. Put each where it belongs in the story, joined with words such as "because", "so" or "later", as simply as the learner speaks.
- It must sound like one person explaining, never like a list of parts.
- If their main idea is wrong, replace it with the right one.
- The first sentence answers the question. Plain spoken English, at most 90 words in all.
- They will say it out loud, so every sentence has at most 18 words, one breath. Split a longer one in two, even one of theirs.
- No lists, symbols, headings or quotation marks. Reply with the answer only.`;

const GAP =
  "Tell them the one thing that would improve their answer most: something wrong if there is something wrong, otherwise the most important thing they left out. The first sentence names it. The second says what they could have said about it. No praise.";
const WHOLE =
  "They covered every part of the diagram. If something they said is wrong, name it first and then put it right. If nothing is wrong, the first sentence tells them they covered every part, and the second offers one short example they could add next time. Never say they left anything out.";

export async function mark({ learner, clips, topic, board, explanation, earlier }: Practice, sarvam: Sarvam, send: Send): Promise<void> {
  const { language } = learner;
  const heard = await Promise.all(clips.map((c) => sarvam.listen(c.wav, c.seconds, "en-IN", termsFor(board ?? earlier ?? null, isAI(topic.area)))));
  const said = heard.map((h) => h.text).join(" ").trim();
  const voice = voiceOf(heard.map((h) => h.words));
  if (said.split(/\s+/).length < 5) return send({ type: "error", code: "no_speech" });
  send({ type: "heard", text: said });

  const reference = byId(topic.id)?.answer.slice(0, 2600) || explanation || (topic.area === EXPERIENCE ? "" : (await factsFor(topic.question, sarvam)).text);
  const about = `Interview question: ${topic.question}\n${reference ? `\nReference answer:\n${reference}\n` : ""}\nWhat the learner said, written down by a machine that may mishear a word:\n${said}`;

  const lost = (what: string) => (error: unknown) => console.error(`${what} failed:`, error instanceof Error ? error.message : error);
  const picture = board ? Promise.resolve(board) : firstPicture(topic, reference, sarvam, send, earlier);
  const covered = picture.then((p) => partsCovered(p, said, sarvam)).catch((error) => (lost("Checking the parts")(error), null));

  // Each result is sent as soon as it is ready, and one that fails does not take the others with it.
  const marks = Promise.all([
    sarvam.decide({ interview_question: topic.question, reference: reference || "Judge by what an expert in the subject would expect.", learner_answer: said }, SCALES),
    covered,
  ]).then(([scores, parts]) => send({ type: "marks", marks: { ...marksFrom({ correct: scores.correct.score ?? 0, complete: scores.complete.score ?? 0, clear: scores.clear.score ?? 0 }, parts), ...(voice && { voice }) } }));
  // Their own words come first and the full answer is only for checking, or the model reads that back instead of theirs.
  const stronger = Promise.all([picture, covered])
    .then(([p, parts]) =>
      sarvam.writeAll(
        [
          { role: "system", content: STRONGER },
          { role: "user", content: `Question: ${topic.question}\n\nThe learner's answer, written down by a machine that may mishear a word:\n${said}\n${missing(p, parts)}${reference ? `\nFor checking facts only. Never copy a sentence from here:\n${reference}\n` : ""}\nNow the learner's answer, made stronger:` },
        ],
        400,
      ),
    )
    .then((text) => send({ type: "stronger", text }))
    .catch(lost("The stronger answer"));
  // The board shows what was left out, so the advice waits for that and speaks about the same gap.
  const advice = Promise.all([picture, covered])
    .then(([p, parts]) =>
      sarvam.writeAll(
        [
          {
            role: "system",
            content: `You coach someone who has to explain things well in English, in an interview, an exam or at work. They just answered out loud in English. ${coveredAll(p, parts) ? WHOLE : GAP} Two sentences of under 20 words each, in ${language.name === "English" ? "plain English" : `everyday spoken ${language.name} in ${language.script} script with technical terms kept in English letters`}. This is speech: no lists, symbols or headings. No greeting. Speak to them directly.`,
          },
          { role: "user", content: about + gapOn(p, parts) },
        ],
        350,
      ),
    )
    .catch((error) => (lost("The advice")(error), ""));

  const failure = await marks.then(
    () => null,
    (error: unknown) => ({ error }),
  );
  const speech = new Speech(sarvam, language, send, picture.catch(() => null));
  for (const sentence of sentencesOf(await advice)) speech.say(sentence);
  await Promise.all([speech.finished(), stronger]);
  if (failure) throw failure.error;
}

/** The parts of the drawing they did not mention, for the stronger answer. */
function missing(board: Board | null, covered: string[] | null): string {
  const shapes = board?.kind === "sketch" && covered ? shapesOf(board.drawing).filter((s) => !covered.includes(s.id)) : [];
  return shapes.length ? `\nWhat they left out: ${shapes.map((s) => s.label.replaceAll("\n", " ")).join("; ")}\n` : "";
}

function coveredAll(board: Board | null, covered: string[] | null): boolean {
  const shapes = board?.kind === "sketch" ? shapesOf(board.drawing).filter((s) => s.label.trim()) : [];
  return Boolean(covered && shapes.length) && shapes.every((s) => covered!.includes(s.id));
}

/** What the board is about to show as covered and as missing, for the coach. */
function gapOn(board: Board | null, covered: string[] | null): string {
  const shapes = board?.kind === "sketch" ? shapesOf(board.drawing) : [];
  if (!covered || !shapes.length) return "";
  const names = (some: Shape[]) => some.map((s) => s.label.replaceAll("\n", " ")).join("; ") || "none";
  const missed = shapes.filter((s) => !covered.includes(s.id));
  return `\n\nThe learner is looking at a diagram of the full answer.\nParts they covered, shown with a tick: ${names(shapes.filter((s) => covered.includes(s.id)))}\nParts they left out, shown as missing: ${names(missed)}\n${
    missed.length ? "If you name something they left out, it must be one of the parts shown as missing. Never say they left out a ticked part or its details." : "They left out no part."
  }`;
}

/** In an interview the board stays empty until they have answered. Then it shows what a full answer covers. */
async function firstPicture(topic: Topic, reference: string, sarvam: Sarvam, send: Send, earlier?: Board): Promise<Board | null> {
  if (earlier) {
    send({ type: "board", board: earlier });
    return earlier;
  }
  const drawing = drawingFor(topic.id);
  const board: Board | null = drawing
    ? { kind: "sketch", drawing }
    : await drawPicture("system", { question: topic.question, notes: reference.slice(0, 2400), examples: isAI(topic.area) ? await sarvam.embed(topic.question).then(examplesFor, () => []) : [] }, sarvam);
  if (board) send({ type: "board", board });
  return board;
}

/** The heading a part sits under. "Live virus" says more under "Second meeting: the real virus". */
function headingOf(drawing: Drawing, { x, y, w, h }: Shape): string {
  const across = x + w / 2;
  const down = y + h / 2;
  const around = drawing.items.flatMap((i) => (i.kind === "region" && i.label && across > i.x && across < i.x + i.w && down > i.y && down < i.y + i.h ? [i] : []));
  return around.sort((a, b) => a.w * a.h - b.w * b.h)[0]?.label.replaceAll("\n", " ") ?? "";
}

/** Which parts of the diagram the learner brought up themselves. Each is asked about in two ways, with the other parts in view, and the two are averaged. */
export async function partsCovered(board: Board | null, said: string, sarvam: Sarvam): Promise<string[]> {
  if (board?.kind !== "sketch") return [];
  const shapes = shapesOf(board.drawing).filter((s) => s.label.trim());
  if (!shapes.length) return [];
  const questions: Record<string, Question> = {};
  for (const [i, s] of shapes.entries()) {
    const smallPrint = s.lines?.length ? ` (small print: ${s.lines.join(", ")})` : "";
    const heading = headingOf(board.drawing, s);
    questions[`idea${i}`] = { type: "noul", instructions: `A diagram has a part called "${s.label}"${smallPrint}. Does the learner's answer talk about that idea? Other words for it count, and the small print does not have to be said.` };
    questions[`step${i}`] = { type: "noul", instructions: `This is about the part "${s.label}"${smallPrint}${heading && `, under the heading "${heading}"`}. Does the learner's answer include this thing or step? It counts under any other name, and naming it briefly is enough.` };
  }
  const answers = await sarvam.decide<Record<string, Question>>({ learner_answer: said, all_parts_of_the_diagram: shapes.map((s) => s.label.replaceAll("\n", " ")) }, questions);
  const sure = (i: number) => ((answers[`idea${i}`]?.noul ?? 0) + (answers[`step${i}`]?.noul ?? 0)) / 2;
  return shapes.filter((_, i) => sure(i) >= SAID).map((s) => s.id);
}
