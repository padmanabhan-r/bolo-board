// The interviewer: picks the next question from the learner's resume, their weakest subject or the public set, and asks it.
import { languageFor, writtenIn, type Language } from "../shared/languages";
import { isAboutAI, type Progress, type Topic } from "../shared/lesson";
import { takeSentences } from "../shared/sentences";
import { byId, everyQuestion, isAI, topicFor, type Known } from "./knowledge";
import { Speech, type Learner, type Send } from "./lesson";
import { examQuestion } from "./facts";
import type { Sarvam } from "./sarvam";

export type Source = "resume" | "goal" | "weak" | "any";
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
  const weakest = progress.areas[0]?.area;
  const pool = source === "weak" && weakest ? all.filter((q) => q.area === weakest) : all.filter((q) => q.id.startsWith("00-"));
  const from = pool.length ? pool : all;
  return from[Math.floor(random() * from.length)]!;
}

const ASKING = "Make them explain how something works, why it is so, or what they would do. One or two short spoken sentences in plain English, under 35 words. Do not greet them. Do not ask two things. Reply with the question only.";
/** What the question is about, as told to the interviewer, and the subject its marks are filed under. */
function brief({ learner, source, progress }: Interview): { system: string; about: string; area: string } | null {
  const { goal, background } = learner;
  const weakest = source === "weak" ? (progress.areas[0]?.area ?? "") : "";
  if (background && (source === "resume" || weakest === EXPERIENCE))
    return {
      system: `You are interviewing someone${goal ? "" : " for the kind of job their background fits"}. From the background below, ask one question about something they really did. ${ASKING}`,
      about: `Background:\n${background}${goal ? `\n\nWhat they are preparing for: ${goal}` : ""}`,
      area: EXPERIENCE,
    };
  const subject = source === "goal" ? goal : weakest;
  if (!subject || isAI(subject) || isAboutAI(subject) || subject === EXPERIENCE) return null;
  return {
    system: `You are a fair interviewer or examiner. Ask one question that people are often asked about the subject below, on a point where understanding shows. It must have a clear right answer that can be explained aloud in a minute. ${ASKING}`,
    about: `Subject: ${subject}${goal && goal !== subject ? `\n\nWhat they are preparing for: ${goal}` : ""}`,
    area: subject.slice(0, 60),
  };
}
/** Questions about their own work. Only they know the facts. */
export const EXPERIENCE = "Your experience";

export async function askNext(interview: Interview, sarvam: Sarvam, send: Send): Promise<void> {
  const { asked } = interview;
  const wanted = brief(interview);
  let topic: Topic;
  if (wanted) {
    const before = asked.length ? `\n\nAlready asked, so choose something else:\n${asked.slice(0, 12).map((t) => `- ${t.question}`).join("\n")}` : "";
    const question = (await examQuestion(wanted.system, wanted.about + before, sarvam)).trim();
    topic = { id: "", question: question.replace(/^["']|["']$/g, "").slice(0, 400), area: wanted.area };
  } else topic = topicFor(byId(pickQuestion(interview).id)!);

  send({ type: "topic", topic, drawing: false });
  // Interviews are held in English, so the question is asked in English whatever language they study in.
  await say(topic.question, languageFor("en-IN")!, sarvam, send);
}

/** Asks something again that an earlier answer left parts of out, in the words it was first asked in. */
export async function askAgain(topic: Topic, { language }: Learner, sarvam: Sarvam, send: Send): Promise<void> {
  send({ type: "topic", topic, drawing: false });
  await say(topic.question, writtenIn(topic.question, language), sarvam, send);
}

async function say(question: string, language: Language, sarvam: Sarvam, send: Send): Promise<void> {
  const speech = new Speech(sarvam, language, send);
  const { ready, rest } = takeSentences(question);
  for (const sentence of [...ready, rest.trim()].filter(Boolean)) speech.say(sentence);
  await speech.finished();
}
