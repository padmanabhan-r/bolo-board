// Saves a real lesson for the first page: the question goes through the same code as a live one, and whatever the tutor says,
// draws and marks is kept as it came. Only the learner's two lines are written here, and spoken by Sarvam's voices.
// Run it with: npx tsx --tsconfig worker/tsconfig.json scripts/record-lesson.ts [en-IN hi-IN]
// It costs about Rs 4 a language and stops at MOST rupees.
// Add --again to keep a saved lesson and only record its second try: the learner says the stronger answer they were given.
// Add --answers to keep the lesson and have its first try marked afresh.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { languageFor, type LanguageCode } from "../shared/languages";
import { TRY, type Board, type LessonEvent, type Scene, type Topic } from "../shared/lesson";
import { teach, type Learner } from "../worker/lesson";
import { mark } from "../worker/practice";
import { Sarvam } from "../worker/sarvam";
import { ANSWER_VOICE, WORDS } from "./sample-words";

const MOST = 8;
const ROOT = "public/samples/real";
const ASK: Partial<Record<LanguageCode, string>> = {
  "en-IN": TRY.question,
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

/** Runs one part of a lesson and keeps everything it sends. Its clips are saved as `name` and a number. */
const sceneIn =
  (code: LanguageCode) =>
  async (kind: Scene["kind"], voice: string, run: (send: (event: LessonEvent) => void) => Promise<void>, name: string = kind) => {
    const began = Date.now();
    const at: Record<string, number> = {};
    const made: Scene = { kind, heard: "", voice, clips: [], events: [] };
    await run((event) => {
      at[event.type] ??= (Date.now() - began) / 1000;
      if (event.type === "error") throw new Error(event.code);
      if (event.type === "heard") made.heard = event.text;
      else if (event.type === "audio") {
        if (!event.mp3) throw new Error("A sentence has no voice");
        made.clips[event.index] = `real/${code}/${name}${event.index}`;
        save(`${code}/${name}${event.index}`, event.mp3);
        made.events.push({ ...event, mp3: null });
      } else made.events.push(event);
    });
    console.log(code, name, "seconds:", JSON.stringify(Object.fromEntries(["heard", "audio", "board", "marks", "stronger"].flatMap((k) => (k in at ? [[k, Math.round(at[k]! * 10) / 10]] : [])))));
    return made;
  };

/** What the marks are checked against. */
const lessonOf = (asked: Scene) => ({
  topic: (asked.events.find((e) => e.type === "topic") as { topic: Topic }).topic,
  board: (asked.events.findLast((e) => e.type === "board") as { board: Board } | undefined)?.board ?? null,
  explanation: asked.events.flatMap((e) => (e.type === "say" ? [e.text] : [])).join(" "),
});
/** The page shows the marks first, then the words, then the stronger answer. */
const inOrder = (scene: Scene) => scene.events.sort((a, b) => Number(b.type === "marks") - Number(a.type === "marks") || Number(a.type === "stronger") - Number(b.type === "stronger"));
const print = (scene: Scene) => {
  for (const e of scene.events) if (e.type === "marks" || e.type === "say" || e.type === "stronger") console.log(e.type.toUpperCase(), e.type === "marks" ? JSON.stringify(e.marks) : e.text);
};
const learnerOf = (code: LanguageCode): Learner => ({ language: languageFor(code)!, goal: "", background: "", search: async () => [] });

async function recordAgain(code: LanguageCode) {
  if (spent > MOST / 2) throw new Error("The limit is reached");
  const sarvam = new Sarvam(key!);
  const file = `${ROOT}/${code}/lesson.json`;
  const [asked, first] = JSON.parse(readFileSync(file, "utf8")) as Scene[];
  const stronger = first!.events.find((e) => e.type === "stronger");
  if (stronger?.type !== "stronger") throw new Error("The first try has no stronger answer");
  const answer = await sarvam.speak(stronger.text, "en-IN", ANSWER_VOICE);
  save(`${code}/answer-again`, answer);
  const again = await sceneIn(code)("practice", `real/${code}/answer-again`, (send) => mark({ ...lessonOf(asked!), history: [], learner: learnerOf(code), clips: [clipOf(answer)] }, sarvam, send), "again");
  inOrder(again);
  writeFileSync(file, JSON.stringify([asked, first, again]));
  spent += sarvam.rupees;
  console.log(code, `Rs ${sarvam.rupees.toFixed(2)}\nHEARD ${again.heard}`);
  print(again);
}

/** Marks the learner's saved first answer again. */
async function recordAnswer(code: LanguageCode) {
  if (spent > MOST / 2) throw new Error("The limit is reached");
  const sarvam = new Sarvam(key!);
  const file = `${ROOT}/${code}/lesson.json`;
  const [asked] = JSON.parse(readFileSync(file, "utf8")) as Scene[];
  const answer = readFileSync(`${ROOT}/${code}/answer.mp3`).toString("base64");
  const practised = await sceneIn(code)("practice", `real/${code}/answer`, (send) => mark({ ...lessonOf(asked!), history: [], learner: learnerOf(code), clips: [clipOf(answer)] }, sarvam, send));
  inOrder(practised);
  writeFileSync(file, JSON.stringify([asked, practised]));
  spent += sarvam.rupees;
  console.log(code, `Rs ${sarvam.rupees.toFixed(2)}`);
  print(practised);
}

async function record(code: LanguageCode) {
  if (spent > MOST / 2) throw new Error("The limit is reached");
  const sarvam = new Sarvam(key!);
  rmSync(`${ROOT}/${code}`, { recursive: true, force: true });
  mkdirSync(`${ROOT}/${code}`, { recursive: true });
  const learner = learnerOf(code);
  const scene = sceneIn(code);

  const question = await sarvam.speak(ASK[code]!, code, WORDS[code].learner);
  save(`${code}/ask`, question);
  const asked = await scene("ask", `real/${code}/ask`, (send) => teach({ topic: null, board: null, explanation: "", history: [], learner, clip: clipOf(question) }, sarvam, send));
  const { topic, board, explanation } = lessonOf(asked);

  const answer = await sarvam.speak(ANSWER, "en-IN", ANSWER_VOICE);
  save(`${code}/answer`, answer);
  const practised = await scene("practice", `real/${code}/answer`, (send) => mark({ topic, board, explanation, history: [], learner, clips: [clipOf(answer)] }, sarvam, send));
  // The page shows a lesson in the order it is heard: the board first, then the words.
  asked.events.sort((a, b) => Number(b.type === "board" || b.type === "topic" || b.type === "sources") - Number(a.type === "board" || a.type === "topic" || a.type === "sources"));
  inOrder(practised);
  writeFileSync(`${ROOT}/${code}/lesson.json`, JSON.stringify([asked, practised]));
  // The first page opens on the English lesson's drawing.
  spent += sarvam.rupees;
  console.log(code, `Rs ${sarvam.rupees.toFixed(2)}\nASKED ${asked.heard}\nSAID ${explanation}\nBOARD ${board?.kind === "sketch" ? board.drawing.items.flatMap((i) => ("label" in i && i.label ? [i.label] : [])).join(" | ") : board?.kind}`);
  print(practised);
}

const asked = process.argv.slice(2);
const codes = asked.filter((a) => !a.startsWith("--")) as LanguageCode[];
for (const code of codes.length ? codes : (["en-IN", "hi-IN"] as const)) await (asked.includes("--again") ? recordAgain : asked.includes("--answers") ? recordAnswer : record)(code);
console.log(`Spent Rs ${spent.toFixed(2)}`);
