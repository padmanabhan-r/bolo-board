// The interviewer: picks the next question from the learner's resume, their weakest subject or the public set, and asks it.
import { languageFor } from "../shared/languages";
import type { Progress, Topic } from "../shared/lesson";
import { takeSentences } from "../shared/sentences";
import { byId, everyQuestion, topicFor, type Known } from "./knowledge";
import { Speech, type Learner, type Send } from "./lesson";
import type { Sarvam } from "./sarvam";

export type Source = "resume" | "weak" | "any";
export interface Interview {
  learner: Learner;
  source: Source;
  /** Questions this person was asked before, newest first. */
  asked: Topic[];
  progress: Progress;
}

/** Coding and behavioural questions do not suit a spoken answer with a diagram. */
const SKIPPED = /^(13|14)-/;

export function pickQuestion({ source, asked, progress }: Omit<Interview, "learner">, random = Math.random): Known {
  const seen = new Set(asked.map((t) => t.id));
  const fresh = everyQuestion().filter((q) => !SKIPPED.test(q.id) && !seen.has(q.id));
  const all = fresh.length ? fresh : everyQuestion();
  const weakest = progress.areas.find((a) => a.average < 7)?.area;
  const pool = source === "weak" && weakest ? all.filter((q) => q.area === weakest) : all.filter((q) => q.id.startsWith("00-"));
  const from = pool.length ? pool : all;
  return from[Math.floor(random() * from.length)]!;
}

export async function askNext(interview: Interview, sarvam: Sarvam, send: Send): Promise<void> {
  const { learner, source, asked } = interview;
  let topic: Topic;
  if (source === "resume" && learner.background) {
    const question = await sarvam.writeAll(
      [
        {
          role: "system",
          content:
            "You are interviewing someone for an AI engineering job. From the background below, ask one question about something they really did. Make them explain how it works, why they chose it, or what went wrong. One or two short spoken sentences in plain English, under 35 words. Do not greet them. Do not ask two things. Reply with the question only.",
        },
        { role: "user", content: `Background:\n${learner.background}${learner.goal ? `\n\nJob they want: ${learner.goal}` : ""}${asked.length ? `\n\nAlready asked, so choose something else:\n${asked.slice(0, 12).map((t) => `- ${t.question}`).join("\n")}` : ""}` },
      ],
      120,
    );
    topic = { id: "", question: question.replace(/^["']|["']$/g, "").slice(0, 400), area: "Your experience" };
  } else topic = topicFor(byId(pickQuestion(interview).id)!);

  send({ type: "topic", topic, drawing: false });
  // Interviews are held in English, so the question is asked in English whatever language they study in.
  const speech = new Speech(sarvam, languageFor("en-IN")!, send);
  const { ready, rest } = takeSentences(topic.question);
  for (const sentence of [...ready, rest.trim()].filter(Boolean)) speech.say(sentence);
  await speech.finished();
}
