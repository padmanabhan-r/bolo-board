// The learner answers in English, as they would in the interview. Sarvam Prism marks the answer and checks which parts of
// the diagram it covered; Sarvam 105B says what to fix and how a strong version sounds.
import { isShape } from "../shared/drawing";
import type { Board, Marks, Topic } from "../shared/lesson";
import { takeSentences } from "../shared/sentences";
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
/** How sure Prism must be that a part was mentioned. Parts nobody mentioned score under 0.2, so this errs towards the learner. */
const SAID = 0.35;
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
export function marksFrom(scores: Record<"correct" | "complete" | "clear", number>, covered: string[]): Marks {
  const outOfTen = (score: number) => Math.round((score / LEVELS) * 100) / 10;
  const correct = outOfTen(scores.correct);
  const complete = outOfTen(scores.complete);
  const clear = outOfTen(scores.clear);
  const total = Math.min(correct * 0.4 + complete * 0.35 + clear * 0.25, correct + 1);
  return { correct, complete, clear, covered, total: Math.round(total * 10) / 10 };
}

export async function mark({ learner, clips, topic, board, explanation, earlier }: Practice, sarvam: Sarvam, send: Send): Promise<void> {
  const { language } = learner;
  const parts = await Promise.all(clips.map((c) => sarvam.transcribe(c.wav, c.seconds, "en-IN", termsFor(board ?? earlier ?? null, isAI(topic.area)))));
  const said = parts.join(" ").trim();
  if (said.split(/\s+/).length < 5) return send({ type: "error", code: "no_speech" });
  send({ type: "heard", text: said });

  const reference = byId(topic.id)?.answer.slice(0, 2600) || explanation || (topic.area === EXPERIENCE ? "" : (await factsFor(topic.question, sarvam)).text);
  const about = `Interview question: ${topic.question}\n${reference ? `\nReference answer:\n${reference}\n` : ""}\nWhat the learner said, written down by a machine that may mishear a word:\n${said}`;

  const [picture, scores, gap] = await Promise.all([
    board ?? firstPicture(topic, reference, sarvam, send, earlier),
    sarvam.decide({ interview_question: topic.question, reference: reference || "Judge by what an expert in the subject would expect.", learner_answer: said }, SCALES),
    sarvam.writeAll(
      [
        {
          role: "system",
          content: `You coach someone who has to explain things well in English, in an interview, an exam or at work. They just answered out loud in English. Tell them, in ${language.name === "English" ? "plain English" : `everyday spoken ${language.name} in ${language.script} script with technical terms kept in English letters`}, the one thing that would improve their answer most: something wrong if there is something wrong, otherwise the most important thing they left out. Say what it is and what they should have said. Two short sentences. This is speech: no lists, symbols or headings. No praise and no greeting. Speak to them directly.`,
        },
        { role: "user", content: about },
      ],
      350,
    ),
    sarvam
      .writeAll(
        [
          {
            role: "system",
            content:
              "Rewrite the learner's interview answer as the strong version they could say next time. Keep their order and their good phrases, correct what is wrong, and add what is missing from the reference. Plain spoken English. The first sentence answers the question. Five or six short sentences, at most 95 words in all. No lists, symbols, headings or quotation marks. Reply with the answer only.",
          },
          { role: "user", content: about },
        ],
        400,
      )
      .then((text) => send({ type: "stronger", text })),
  ]);

  const covered = await partsCovered(picture, said, sarvam);
  send({ type: "marks", marks: marksFrom({ correct: scores.correct.score ?? 0, complete: scores.complete.score ?? 0, clear: scores.clear.score ?? 0 }, covered) });

  const speech = new Speech(sarvam, language, send);
  const { ready, rest } = takeSentences(gap);
  for (const sentence of [...ready, rest.trim()].filter(Boolean)) speech.say(sentence);
  await speech.finished();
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
    : await drawPicture("system", { question: topic.question, notes: reference.slice(0, 2400), examples: isAI(topic.area) ? examplesFor(await sarvam.embed(topic.question)) : [] }, sarvam);
  if (board) send({ type: "board", board });
  return board;
}

/** Which parts of the diagram the learner brought up themselves. */
async function partsCovered(board: Board | null, said: string, sarvam: Sarvam): Promise<string[]> {
  const shapes = board?.kind === "sketch" ? board.drawing.items.filter(isShape) : [];
  if (!shapes.length) return [];
  const questions = Object.fromEntries(
    shapes.map((s, i): [string, Question] => {
      const smallPrint = s.lines?.length ? ` (small print: ${s.lines.join(", ")})` : "";
      return [`part${i}`, { type: "noul", instructions: `A diagram has a part called "${s.label}"${smallPrint}. Does the learner's answer talk about that idea? Other words for it count, and the small print does not have to be said.` }];
    }),
  );
  const answers = await sarvam.decide<Record<string, Question>>({ learner_answer: said }, questions);
  return shapes.filter((_, i) => (answers[`part${i}`]?.noul ?? 0) >= SAID).map((s) => s.id);
}
