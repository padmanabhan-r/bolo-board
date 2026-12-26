// Saves a real lesson for the first page: the question goes through the same code as a live one, and whatever the tutor says,
// draws and marks is kept as it came. Only the learner's two lines are written here, and spoken by Sarvam's voices.
// Run it with: npx tsx --tsconfig worker/tsconfig.json scripts/record-lesson.ts [en-IN hi-IN]
// It costs about Rs 4 a language and stops at MOST rupees.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { languageFor, type LanguageCode } from "../shared/languages";
import type { Board, LessonEvent, Scene, Topic } from "../shared/lesson";
import { teach, type Learner } from "../worker/lesson";
import { mark } from "../worker/practice";
import { Sarvam } from "../worker/sarvam";
import { ANSWER_VOICE, WORDS } from "./sample-words";

const MOST = 10;
const ROOT = "public/samples/real";
const ASK: Partial<Record<LanguageCode, string>> = {
  "en-IN": "How does a vaccine protect you from a virus you have never met?",
  "hi-IN": "Vaccine हमें उस virus से कैसे बचाती है, जो हमें कभी हुआ ही नहीं?",
};
const ANSWER = "A vaccine shows your immune system a harmless piece of the virus. Your body learns to recognise it and makes antibodies. So when the real virus comes, you can fight it off quickly.";

const key = readFileSync(".dev.vars", "utf8").match(/^SARVAM_API_KEY=(.+)$/m)?.[1]?.trim();
if (!key) throw new Error("Put SARVAM_API_KEY in .dev.vars first.");
let spent = 0;

const save = (name: string, mp3: string) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", "pipe:0", "-ac", "1", "-b:a", "48k", `${ROOT}/${name}.mp3`], { input: Buffer.from(mp3, "base64") });
const clipOf = (mp3: string) => {
  const wav = new Uint8Array(execFileSync("ffmpeg", ["-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1"], { input: Buffer.from(mp3, "base64") }));
  return { wav, seconds: wav.length / 32_000 };
};

async function record(code: LanguageCode) {
  if (spent > MOST / 2) throw new Error("The limit is reached");
  const sarvam = new Sarvam(key!);
  rmSync(`${ROOT}/${code}`, { recursive: true, force: true });
  mkdirSync(`${ROOT}/${code}`, { recursive: true });
  const learner: Learner = { language: languageFor(code)!, goal: "", background: "", search: async () => [] };

  const scene = async (kind: Scene["kind"], voice: string, run: (send: (event: LessonEvent) => void) => Promise<void>) => {
    const began = Date.now();
    const at: Record<string, number> = {};
    const made: Scene = { kind, heard: "", voice, clips: [], events: [] };
    await run((event) => {
      at[event.type] ??= (Date.now() - began) / 1000;
      if (event.type === "error") throw new Error(event.code);
      if (event.type === "heard") made.heard = event.text;
      else if (event.type === "audio") {
        if (!event.mp3) throw new Error("A sentence has no voice");
        made.clips[event.index] = `real/${code}/${kind}${event.index}`;
        save(`${code}/${kind}${event.index}`, event.mp3);
        made.events.push({ ...event, mp3: null });
      } else made.events.push(event);
    });
    console.log(code, kind, "seconds:", JSON.stringify(Object.fromEntries(["heard", "audio", "board", "marks", "stronger"].flatMap((k) => (k in at ? [[k, Math.round(at[k]! * 10) / 10]] : [])))));
    return made;
  };

  const question = await sarvam.speak(ASK[code]!, code, WORDS[code].learner);
  save(`${code}/ask`, question);
  const asked = await scene("ask", `real/${code}/ask`, (send) => teach({ topic: null, board: null, explanation: "", history: [], learner, clip: clipOf(question) }, sarvam, send));
  const topic = (asked.events.find((e) => e.type === "topic") as { topic: Topic }).topic;
  const board = (asked.events.findLast((e) => e.type === "board") as { board: Board } | undefined)?.board ?? null;
  const explanation = asked.events.flatMap((e) => (e.type === "say" ? [e.text] : [])).join(" ");

  const answer = await sarvam.speak(ANSWER, "en-IN", ANSWER_VOICE);
  save(`${code}/answer`, answer);
  const practised = await scene("practice", `real/${code}/answer`, (send) => mark({ topic, board, explanation, history: [], learner, clips: [clipOf(answer)] }, sarvam, send));
  // The page shows a lesson in the order it is heard: the board first, then the words.
  asked.events.sort((a, b) => Number(b.type === "board" || b.type === "topic" || b.type === "sources") - Number(a.type === "board" || a.type === "topic" || a.type === "sources"));
  practised.events.sort((a, b) => Number(b.type === "marks") - Number(a.type === "marks") || Number(a.type === "stronger") - Number(b.type === "stronger"));
  writeFileSync(`${ROOT}/${code}/lesson.json`, JSON.stringify([asked, practised]));
  // The first page opens on the English lesson's drawing.
  if (code === "en-IN" && board?.kind === "sketch") writeFileSync("web/poster.json", JSON.stringify(board.drawing));
  spent += sarvam.rupees;
  console.log(code, `Rs ${sarvam.rupees.toFixed(2)}\nASKED ${asked.heard}\nSAID ${explanation}\nBOARD ${board?.kind === "sketch" ? board.drawing.items.flatMap((i) => ("label" in i && i.label ? [i.label] : [])).join(" | ") : board?.kind}`);
  for (const e of practised.events) if (e.type === "marks" || e.type === "say" || e.type === "stronger") console.log(e.type.toUpperCase(), e.type === "marks" ? JSON.stringify(e.marks) : e.text);
}

for (const code of (process.argv.slice(2) as LanguageCode[]).length ? (process.argv.slice(2) as LanguageCode[]) : (["en-IN", "hi-IN"] as const)) await record(code);
console.log(`Spent Rs ${spent.toFixed(2)}`);
