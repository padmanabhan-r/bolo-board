// Records the sample lesson a visitor can play before signing in, once for each language. The words and the drawing are
// written by hand; the voices are Sarvam's, and the marks come from the same marker as a live lesson.
// Run it with: npx tsx --tsconfig worker/tsconfig.json scripts/build-samples.ts [hi-IN ta-IN ...]
// It costs about Rs 1.50 a language, stops at MOST rupees, and skips languages that already have a sample.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { Cue } from "../shared/follow";
import { LANGUAGES, languageFor, type LanguageCode } from "../shared/languages";
import type { LessonEvent, Marks, Scene, Topic } from "../shared/lesson";
import { mark } from "../worker/practice";
import { Sarvam } from "../worker/sarvam";
import { sampleBoard } from "./sample-board";
import { ANSWER, ANSWER_VOICE, STRONGER, WORDS } from "./sample-words";

const MOST = 22;
const ROOT = "public/samples";
/** What each of the tutor's sentences is about, and the word that names it. */
const TEACH: [id: string, word: string][][] = [
  [["chunks", "documents"]],
  [["chunks", "chunks"], ["index", "vector"]],
  [["index", "point"]],
  [["prompt", "prompt"], ["llm", "LLM"], ["answer", ""]],
  [["check", "chunk"]],
  [["fixsearch", "search"]],
  [["fixprompt", "prompt"]],
  [],
];
const ADVISE: typeof TEACH = [[["chunks", "facts"]], [["check", "chunk"], ["fixsearch", ""]]];
const cuesIn = (text: string, named: [string, string][]): Cue[] => named.map(([id, word]) => ({ id, at: word ? Math.max(0, text.indexOf(word) / text.length) : 0.75 }));

const topic: Topic = { id: "sample", question: "What is RAG, and why does it sometimes fail?", area: "Retrieval-Augmented Generation (RAG)" };
const key = readFileSync(".dev.vars", "utf8").match(/^SARVAM_API_KEY=(.+)$/m)?.[1]?.trim();
if (!key) throw new Error("Put SARVAM_API_KEY in .dev.vars first.");
const wanted = process.argv.slice(2);
const sarvam = new Sarvam(key);

async function voice(name: string, text: string, language: LanguageCode, speaker?: string): Promise<string> {
  if (sarvam.rupees > MOST - 1) throw new Error("The limit is reached");
  const mp3 = await sarvam.speak(text, language, speaker);
  // Smaller files, so a sample starts quickly on a phone.
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", "pipe:0", "-ac", "1", "-b:a", "48k", `${ROOT}/${name}.mp3`], { input: Buffer.from(mp3, "base64") });
  return name;
}

/** The English answer is the same in every language, so it is recorded and marked once. */
async function practice(): Promise<Marks> {
  if (existsSync(`${ROOT}/marks.json`)) return JSON.parse(readFileSync(`${ROOT}/marks.json`, "utf8")) as Marks;
  await voice("answer", ANSWER, "en-IN", ANSWER_VOICE);
  const wav = new Uint8Array(execFileSync("ffmpeg", ["-loglevel", "error", "-i", `${ROOT}/answer.mp3`, "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1"]));
  let marks: Marks | null = null;
  const learner = { language: languageFor("en-IN")!, goal: "", background: "", search: async () => [] };
  await mark({ topic, board: { kind: "sketch", drawing: sampleBoard }, explanation: STRONGER, history: [], learner, clips: [{ wav, seconds: wav.length / 32000 }] }, sarvam, (event) => {
    if (event.type === "marks") marks = event.marks;
  });
  if (!marks) throw new Error("The answer was not marked");
  writeFileSync(`${ROOT}/marks.json`, JSON.stringify(marks));
  return marks;
}

async function record({ code, name }: (typeof LANGUAGES)[number], marks: Marks) {
  const folder = `${ROOT}/${code}`;
  if (existsSync(`${folder}/lesson.json`) && !wanted.includes(code)) return console.log(name, "is already there");
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const words = WORDS[code];
  const said = (lines: string[], cues: typeof TEACH) => lines.flatMap((text, index): LessonEvent[] => [{ type: "say", index, text, cues: cuesIn(text, cues[index]!) }, { type: "audio", index, mp3: null }]);
  const clips = async (lines: string[], as: string) => Promise.all(lines.map((text, i) => voice(`${code}/${as}${i}`, text, code)));
  const scenes: Scene[] = [
    {
      kind: "ask",
      heard: words.ask,
      voice: await voice(`${code}/ask`, words.ask, code, words.learner),
      clips: await clips(words.teach, "teach"),
      events: [{ type: "topic", topic, drawing: true }, { type: "board", board: { kind: "sketch", drawing: sampleBoard } }, ...said(words.teach, TEACH)],
    },
    {
      kind: "practice",
      heard: ANSWER,
      voice: "answer",
      clips: await clips(words.advise, "advise"),
      events: [{ type: "marks", marks }, ...said(words.advise, ADVISE), { type: "stronger", text: STRONGER }],
    },
  ];
  writeFileSync(`${folder}/lesson.json`, JSON.stringify(scenes));
  console.log(name, "recorded");
}

writeFileSync("web/poster.json", JSON.stringify(sampleBoard));
mkdirSync(ROOT, { recursive: true });
const marks = await practice();
console.log("Marks", JSON.stringify(marks));
// Two languages at a time, to stay well inside the rate limits.
const queue = LANGUAGES.filter((l) => !wanted.length || wanted.includes(l.code));
await Promise.all(
  Array.from({ length: 2 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await record(next, marks).catch((error: Error) => console.error("FAILED", error.message));
  }),
);
console.log(`Spent Rs ${sarvam.rupees.toFixed(2)}`);
