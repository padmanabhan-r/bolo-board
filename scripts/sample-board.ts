// The drawing of the sample lesson, made by hand: a page cut into chunks, the map where a question finds its nearest
// ones, what the LLM then reads, and what to check when the answer is wrong.
import type { Arrow, Drawing, Item, Words } from "../shared/drawing";

const INK = "#151A23";
const note = (x: number, y: number, text: string, belongs: string, more: Partial<Words> = {}): Item => ({ kind: "text", x, y, text, size: 15, weight: 600, fill: "#344054", with: belongs, ...more });
const arrow = (belongs: string, points: Arrow["points"], label?: string, labelAt?: Arrow["labelAt"]): Item => ({ kind: "arrow", points, role: "slate", with: belongs, scale: 1.3, ...(label ? { label, labelAt } : {}) });
const badge = (x: number, y: number, n: number, belongs: string): Item => ({
  kind: "raw",
  with: belongs,
  svg: `<circle cx="${x}" cy="${y}" r="14" fill="#D0443A" stroke="${INK}" stroke-width="2.2"/><text x="${x}" y="${y + 5.5}" text-anchor="middle" font-size="16" font-weight="700" fill="#FFFFFF">${n}</text>`,
});

const lines = (top: number, widths: number[]) => widths.map((w, i) => `<rect x="50" y="${top + i * 13}" width="${w}" height="6" rx="3" fill="#0E8C7E" fill-opacity="0.55"/>`).join("");
const page = [
  `<path class="frame" d="M34,113 L127,112 L151,136 L150,312 L35,313 Z" fill="#FFFFFF" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/><path d="M127,112 L128,136 L151,136" fill="#F2F4F7" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`,
  ...[
    { y: 145, w: [78, 84, 60] },
    { y: 201, w: [84, 70, 80] },
    { y: 257, w: [80, 84, 46] },
  ].map(({ y, w }) => `<rect x="43" y="${y}" width="99" height="46" rx="5" fill="#E3F6F2" stroke="#0E8C7E" stroke-width="1.4"/>${lines(y + 7, w)}`),
  `<path d="M22,196 H162 M22,252 H162" fill="none" stroke="${INK}" stroke-width="2" stroke-dasharray="7 5" stroke-linecap="round"/>`,
].join("");

const near = [[318, 176], [372, 186], [334, 238]];
const far = [[246, 138], [268, 168], [252, 206], [272, 236], [244, 268], [266, 294], [410, 132], [436, 158], [418, 226], [442, 250], [412, 278], [432, 294], [300, 130], [352, 130]];
const map = [
  `<rect class="frame" x="222" y="112" width="236" height="201" rx="9" fill="#FFFFFF" stroke="${INK}" stroke-width="2.4"/>`,
  `<circle cx="342" cy="206" r="53" fill="#FFF4D6" stroke="${INK}" stroke-width="2" stroke-dasharray="6 5"/>`,
  ...near.map(([x, y]) => `<line x1="342" y1="206" x2="${x}" y2="${y}" stroke="${INK}" stroke-width="1.8"/>`),
  ...far.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.5" fill="#E3F6F2" stroke="#0E8C7E" stroke-width="1.8"/>`),
  ...near.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7.5" fill="#0E8C7E" stroke="${INK}" stroke-width="2"/>`),
  `<circle cx="342" cy="206" r="10" fill="#FFC62E" stroke="${INK}" stroke-width="2.4"/>`,
].join("");

const strips = [
  { y: 124, fill: "#FFC62E", line: INK },
  { y: 171, fill: "#E3F6F2", line: "#0E8C7E" },
  { y: 217, fill: "#E3F6F2", line: "#0E8C7E" },
  { y: 263, fill: "#E3F6F2", line: "#0E8C7E" },
];
const sheet = [
  `<rect class="frame" x="530" y="112" width="128" height="201" rx="5" fill="#FFFFFF" stroke="${INK}" stroke-width="2.4"/>`,
  ...strips.map((s) => `<rect x="541" y="${s.y}" width="106" height="38" rx="5" fill="${s.fill}" stroke="${s.line}" stroke-width="1.8"/>`),
].join("");

export const sampleBoard: Drawing = {
  title: "RAG: how it answers, and why it fails",
  caption: "Wrong answer? Find out whether the right chunk was found before you touch the prompt.",
  width: 900,
  height: 662,
  full: true,
  items: [
    { kind: "raw", with: "chunks", svg: page },
    note(92, 96, "Your documents", "chunks"),
    { kind: "box", id: "chunks", x: 34, y: 328, w: 116, h: 48, role: "data", label: "Chunks", size: 18 },
    arrow("index", [[164, 224], [216, 224]], "embed", [188, 206]),
    { kind: "raw", with: "index", svg: map },
    note(340, 96, "Near means similar", "index"),
    note(342, 278, "Your question", "index", { size: 14.5, fill: "#7A5300" }),
    { kind: "cylinder", id: "index", x: 258, y: 324, w: 164, h: 56, role: "data", label: "Vector index", size: 18 },
    arrow("prompt", [[464, 212], [524, 212]], "top 3", [494, 194]),
    { kind: "raw", with: "prompt", svg: sheet },
    note(594, 96, "What the LLM reads", "prompt"),
    ...["Question", "Chunk", "Chunk", "Chunk"].map((t, i) => note(594, strips[i]!.y + 19, t, "prompt", { size: 15, fill: i ? "#0A5A51" : INK })),
    { kind: "box", id: "prompt", x: 530, y: 328, w: 128, h: 48, role: "compute", label: "Prompt", size: 18 },
    arrow("llm", [[664, 158], [726, 158]]),
    { kind: "box", id: "llm", x: 732, y: 112, w: 138, h: 92, role: "model", label: "LLM", lines: ["reads only this"], size: 22, detail: 15 },
    arrow("answer", [[801, 208], [801, 246]]),
    { kind: "box", id: "answer", x: 732, y: 252, w: 138, h: 124, role: "output", label: "Answer", lines: ["and the chunk", "it came from"], size: 20, detail: 15 },
    { kind: "region", x: 26, y: 404, w: 848, h: 248, role: "fail", label: "When the answer is wrong", scale: 1.32 },
    { kind: "diamond", id: "check", x: 58, y: 452, w: 286, h: 186, role: "amber", label: "Was the right chunk found?", size: 19 },
    arrow("fixsearch", [[348, 545], [404, 545], [404, 476], [462, 476]], "No", [434, 458]),
    { kind: "box", id: "fixsearch", x: 468, y: 422, w: 384, h: 106, role: "fail", label: "Fix the search", lines: ["1  cut in the wrong place", "2  not among the nearest three"], size: 19, detail: 16 },
    badge(162, 252, 1, "fixsearch"),
    badge(398, 176, 2, "fixsearch"),
    arrow("fixprompt", [[348, 545], [404, 545], [404, 592], [462, 592]], "Yes", [434, 612]),
    { kind: "box", id: "fixprompt", x: 468, y: 548, w: 384, h: 86, role: "compute", label: "Fix the prompt", lines: ["3  it was there, and the LLM ignored it"], size: 19, detail: 16 },
    badge(695, 134, 3, "fixprompt"),
  ],
};
