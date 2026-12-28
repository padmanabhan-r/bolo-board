// How often are the ticks on the drawing right? Every answer in test/marking/cases.json lists the parts it talks about, decided
// before it was ever checked. This asks Sarvam Prism the same way the app does and compares.
// Run it with: npx tsx --tsconfig worker/tsconfig.json scripts/check-marking.ts [set]
// Set 3 was written last and never used to choose the wording. All 63 answers cost about Rs 0.30 and take a minute.
import { readFileSync } from "node:fs";
import { shapesOf, type Drawing } from "../shared/drawing";
import { partsCovered } from "../worker/practice";
import { Sarvam } from "../worker/sarvam";

const key = readFileSync(".dev.vars", "utf8").match(/^SARVAM_API_KEY=(.+)$/m)?.[1]?.trim();
if (!key) throw new Error("Put SARVAM_API_KEY in .dev.vars first.");
interface Case {
  drawing: string;
  said: string;
  covers: string[];
  set: number;
}
const drawings = JSON.parse(readFileSync("data/drawings.json", "utf8")) as Record<string, Drawing>;
const only = Number(process.argv[2]);
const queue = (JSON.parse(readFileSync("test/marking/cases.json", "utf8")) as Case[]).filter((c) => !only || c.set === only);
const sarvam = new Sarvam(key);
const answers = queue.length;
const total = { found: 0, said: 0, wrong: 0, unsaid: 0 };

/** Three at a time, and no faster than Sarvam's limit of 120 a minute. */
async function work() {
  for (let next; (next = queue.shift()); ) {
    const began = Date.now();
    const { drawing: id, said, covers } = next;
    const drawing = drawings[id]!;
    const ticked = await partsCovered({ kind: "sketch", drawing }, said, sarvam);
    for (const part of shapesOf(drawing).filter((s) => s.label.trim())) {
      const talked = covers.includes(part.id);
      const tick = ticked.includes(part.id);
      total[talked ? "said" : "unsaid"]++;
      if (tick) total[talked ? "found" : "wrong"]++;
      if (tick !== talked) console.log(talked ? "MISSED" : "WRONG ", id, JSON.stringify(part.label), "|", said.slice(0, 70));
    }
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, 1700 - (Date.now() - began))));
  }
}
await Promise.all([work(), work(), work()]);
console.log(`${answers} answers. Parts talked about: ${total.found} of ${total.said} ticked. Parts left out: ${total.wrong} of ${total.unsaid} ticked by mistake. Rs ${sarvam.rupees.toFixed(2)}`);
