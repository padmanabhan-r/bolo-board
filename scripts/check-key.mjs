// Checks that your Sarvam key works, with one small language-detection call.
import { existsSync, readFileSync } from "node:fs";

const fromFile = existsSync(".dev.vars") ? readFileSync(".dev.vars", "utf8").match(/^SARVAM_API_KEY=(.+)$/m)?.[1]?.trim() : undefined;
const key = process.env.SARVAM_API_KEY || fromFile;
if (!key) {
  console.error("No key found. Copy .dev.vars.example to .dev.vars and add SARVAM_API_KEY.");
  process.exit(1);
}

const res = await fetch("https://api.sarvam.ai/text-lid", {
  method: "POST",
  headers: { "api-subscription-key": key, "content-type": "application/json" },
  body: JSON.stringify({ input: "नमस्ते, आज क्या सीखें?" }),
});
if (!res.ok) {
  console.error(`Sarvam answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  process.exit(1);
}
const { language_code } = await res.json();
console.log(`Your Sarvam key works. Detected language: ${language_code}`);
