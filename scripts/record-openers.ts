// Records what the tutor says while a drawing is being made: three short lines in each language, in that language's voice.
// Run it with: npx tsx --tsconfig worker/tsconfig.json scripts/record-openers.ts [say]
// Without "say" it only writes the lines, with each one translated back into English to check: Rs 3.89 for all of them. With it, it records them: Rs 2.30.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { LANGUAGES } from "../shared/languages";
import { Sarvam } from "../worker/sarvam";

const ROOT = "public/openers";
const LINES = "data/openers.json";
const ENGLISH = ["Let me draw this for you.", "One second, I am drawing it.", "Okay, let me sketch this out first."];
/** Only the Punjabi voice is a man's. */
const MEN = ["pa-IN"];

const key = readFileSync(".dev.vars", "utf8").match(/^SARVAM_API_KEY=(.+)$/m)![1]!.trim();
const sarvam = new Sarvam(key);
const translate = async (input: string, from: string, to: string, more: object) => {
  const res = await fetch("https://api.sarvam.ai/translate", {
    method: "POST",
    headers: { "api-subscription-key": key, "content-type": "application/json" },
    body: JSON.stringify({ input, source_language_code: from, target_language_code: to, model: "mayura:v1", ...more }),
  });
  if (!res.ok) throw new Error(`${to}: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { translated_text: string }).translated_text.trim();
};

const lines: Record<string, string[]> = existsSync(LINES) ? JSON.parse(readFileSync(LINES, "utf8")) : {};
await Promise.all(
  LANGUAGES.map(async ({ code }) => {
    lines[code] ??= code === "en-IN" ? ENGLISH : await Promise.all(ENGLISH.map((line) => translate(line, "en-IN", code, { mode: "modern-colloquial", speaker_gender: MEN.includes(code) ? "Male" : "Female" })));
    if (process.argv[2] === "say") {
      mkdirSync(ROOT, { recursive: true });
      await Promise.all(lines[code]!.map(async (line, i) => writeFileSync(`${ROOT}/${code}-${i}.mp3`, Buffer.from(await sarvam.speak(line, code), "base64"))));
    } else if (code !== "en-IN") {
      const back = await Promise.all(lines[code]!.map((line) => translate(line, code, "en-IN", {})));
      console.log(code, lines[code]!.map((line, i) => `\n   ${line}  =  ${back[i]}`).join(""));
    }
  }),
);
writeFileSync(LINES, `${JSON.stringify(Object.fromEntries(LANGUAGES.map((l) => [l.code, lines[l.code]])), null, 1)}\n`);
console.log("Speaking cost Rs", sarvam.rupees.toFixed(2));
