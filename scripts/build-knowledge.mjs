// Prepares the question set the tutor teaches from.
//   git clone https://github.com/padmanabhan-r/AI-Engineer-Interview-Questions
//   node scripts/build-knowledge.mjs <path to that clone>
// Writes data/questions.json: every question, its written answer as plain text, and a small search vector.
// Uses Sarvam's embeddinggemma-2 (Rs 2 per million tokens; the whole set costs well under Re 1).
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
if (!root || !existsSync(join(root, "topics"))) throw new Error("Give the path to a clone of AI-Engineer-Interview-Questions.");
const key = process.env.SARVAM_API_KEY || readFileSync(".dev.vars", "utf8").match(/^SARVAM_API_KEY=(.+)$/m)?.[1]?.trim();

const plain = (markdown) =>
  markdown
    .replace(/<p align[\s\S]*?<\/p>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|`/g, "")
    .replace(/^#+ /gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const questions = [];
for (const file of readdirSync(join(root, "topics")).filter((f) => f.endsWith(".md")).sort()) {
  const text = readFileSync(join(root, "topics", file), "utf8");
  const area = text.match(/^# (.+)$/m)[1].trim();
  const parts = text.split(/^## (\d+)\. (.+)$/m);
  for (let i = 1; i < parts.length; i += 3)
    questions.push({ id: `${file.slice(0, 2)}-q${parts[i].padStart(2, "0")}`, area, question: parts[i + 1].trim(), answer: plain(parts[i + 2]), formulas: [...parts[i + 2].matchAll(/^ *```math\n([\s\S]*?)\n *```/gm)].slice(0, 2).map((m) => m[1].trim()) });
}

// 256 of the model's 768 numbers are enough to tell these questions apart, stored as one byte each.
const DIMS = 256;
function pack(vector) {
  const v = vector.slice(0, DIMS);
  const size = Math.hypot(...v);
  return Buffer.from(Int8Array.from(v, (x) => Math.round((x / size) * 127)).buffer).toString("base64");
}

for (let i = 0; i < questions.length; i += 32) {
  const batch = questions.slice(i, i + 32);
  const res = await fetch("https://api.sarvam.ai/v2/embeddings", {
    method: "POST",
    headers: { "api-subscription-key": key, "content-type": "application/json" },
    body: JSON.stringify({ model: "embeddinggemma-2", input: batch.map((q) => q.question) }),
  });
  if (!res.ok) throw new Error(`Sarvam answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  for (const { index, embedding } of (await res.json()).data) batch[index].vector = pack(embedding);
}
if (questions.some((q) => !q.vector || !q.answer)) throw new Error("A question is missing its answer or its vector.");
writeFileSync("data/questions.json", JSON.stringify(questions));
console.log(`${questions.length} questions written to data/questions.json`);
