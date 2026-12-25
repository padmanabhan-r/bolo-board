// Records the sample lesson a visitor can play before signing in, once for each language, with the same tutor, voice and
// drawings as a live lesson. Run it with: npx tsx --tsconfig worker/tsconfig.json scripts/build-samples.ts [hi-IN ta-IN ...]
// It costs about Rs 1.40 a language, stops at MOST rupees, and skips languages that already have a sample.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { LANGUAGES, type LanguageCode } from "../shared/languages";
import type { LessonEvent } from "../shared/lesson";
import { teach } from "../worker/lesson";
import { Sarvam } from "../worker/sarvam";

const MOST = 20;
const ASK: Record<LanguageCode, string> = {
  "en-IN": "What is RAG, and when does it fail?",
  "hi-IN": "RAG क्या होता है, और ये कब fail होता है?",
  "bn-IN": "RAG কী, আর এটা কখন fail করে?",
  "gu-IN": "RAG શું છે, અને એ ક્યારે fail થાય છે?",
  "kn-IN": "RAG ಅಂದ್ರೆ ಏನು, ಅದು ಯಾವಾಗ fail ಆಗುತ್ತೆ?",
  "ml-IN": "RAG എന്താണ്, അത് എപ്പോഴാണ് fail ആകുന്നത്?",
  "mr-IN": "RAG म्हणजे काय, आणि ते कधी fail होतं?",
  "od-IN": "RAG କ'ଣ, ଆଉ ଏହା କେବେ fail ହୁଏ?",
  "pa-IN": "RAG ਕੀ ਹੁੰਦਾ ਹੈ, ਤੇ ਇਹ ਕਦੋਂ fail ਹੁੰਦਾ ਹੈ?",
  "ta-IN": "RAG-னா என்ன, அது எப்போ fail ஆகும்?",
  "te-IN": "RAG అంటే ఏంటి, అది ఎప్పుడు fail అవుతుంది?",
};

const key = readFileSync(".dev.vars", "utf8").match(/^SARVAM_API_KEY=(.+)$/m)?.[1]?.trim();
if (!key) throw new Error("Put SARVAM_API_KEY in .dev.vars first.");
const wanted = process.argv.slice(2);
let spent = 0;

async function record(language: (typeof LANGUAGES)[number]) {
  const folder = `public/samples/${language.code}`;
  if (existsSync(`${folder}/lesson.json`) && !wanted.includes(language.code)) return console.log(language.name, "is already there");
  if (spent > MOST - 2) return console.log(language.name, "skipped: the limit is reached");
  const sarvam = new Sarvam(key!);
  const events: LessonEvent[] = [];
  const clips = new Map<number, string>();
  const learner = { language, goal: "", background: "", search: async () => [] };
  await teach({ topic: null, board: null, explanation: "", history: [], learner, text: ASK[language.code] }, sarvam, (event) => {
    if (event.type === "audio") {
      if (!event.mp3) throw new Error(`${language.name}: sentence ${event.index} has no voice`);
      clips.set(event.index, event.mp3);
      events.push({ ...event, mp3: null });
    } else events.push(event);
  });
  spent += sarvam.rupees;
  const says = events.filter((e) => e.type === "say").length;
  if (events.some((e) => e.type === "error") || !events.some((e) => e.type === "board" && e.board) || clips.size !== says) throw new Error(`${language.name}: the lesson is not complete`);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  // Smaller files, so a sample starts quickly on a phone.
  for (const [index, mp3] of clips) execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", "pipe:0", "-ac", "1", "-b:a", "48k", `${folder}/${index}.mp3`], { input: Buffer.from(mp3, "base64") });
  writeFileSync(`${folder}/lesson.json`, JSON.stringify({ events }));
  console.log(language.name.padEnd(10), `${says} sentences, ${Math.round(sarvam.spoken)} s, Rs ${sarvam.rupees.toFixed(2)}`);
}

const queue = LANGUAGES.filter((l) => !wanted.length || wanted.includes(l.code));
// Four at a time, to stay well inside the rate limits.
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await record(next).catch((error: Error) => console.error("FAILED", error.message));
  }),
);
console.log(`Spent Rs ${spent.toFixed(2)}`);
