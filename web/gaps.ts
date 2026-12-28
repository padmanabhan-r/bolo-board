// The moment the front page opens on: the sample lesson's answer, and what it left out. A test keeps it true to the lesson.
import type { Arrow, Drawing, Point, Role, Shape } from "../shared/drawing";

/** The learner's words, each group after a wait in milliseconds. A part of the drawing lights up when the words about it are said. */
export const SAID: { words: string; wait: number; part?: string }[] = [
  { words: "The vaccine shows your immune system ", wait: 900 },
  { words: "a harmless piece of the virus.", wait: 1500, part: "antigen" },
  { words: " Your body learns to recognize it and ", wait: 1200 },
  { words: "makes antibodies,", wait: 1500, part: "antibodies" },
  { words: " so ", wait: 900 },
  { words: "when the real virus comes,", wait: 300, part: "virus" },
  { words: " you can fight it off quickly.", wait: 1300 },
];
export const COVERED = SAID.flatMap((s) => s.part ?? []);

const box = (id: string, x: number, y: number, w: number, role: Role, label: string, h = 92, size = 23): Shape => ({ kind: "box", id, x, y, w, h, role, label, lines: [], size });
const go = (...points: Point[]): Arrow => ({ kind: "arrow", points, role: "data", head: true, width: 3 });
/** The seven parts of the sample lesson's drawing, set larger and without the small print. */
export const WIDE: Drawing = {
  title: "How a vaccine works", caption: "", width: 960, height: 470, full: true,
  items: [
    { kind: "region", x: 8, y: 52, w: 944, h: 176, role: "data", label: "FIRST MEETING: the vaccine", dashed: true, scale: 1.45 },
    { kind: "region", x: 8, y: 284, w: 944, h: 176, role: "compute", label: "SECOND MEETING: the real virus", dashed: true, scale: 1.45 },
    box("antigen", 28, 110, 170, "data", "Antigen"),
    box("apc", 246, 110, 240, "model", "Antigen-presenting cell"),
    box("tcell", 534, 110, 176, "model", "T and B cells"),
    box("memory", 758, 110, 176, "model", "Memory cells"),
    box("virus", 158, 342, 176, "fail", "Live virus"),
    box("recall", 392, 342, 196, "model", "Memory cells"),
    box("antibodies", 646, 342, 196, "output", "Antibodies"),
    go([198, 156], [244, 156]),
    go([486, 156], [532, 156]),
    go([710, 156], [756, 156]),
    go([334, 388], [390, 388]),
    go([588, 388], [644, 388]),
  ],
};
/** The same parts for a phone. */
export const TALL: Drawing = {
  title: "How a vaccine works", caption: "", width: 440, height: 408, full: true,
  items: [
    box("antigen", 12, 80, 176, "data", "Antigen", 62, 20),
    box("apc", 230, 80, 198, "model", "Antigen-presenting cell", 62, 20),
    box("memory", 12, 164, 176, "model", "Memory cells", 62, 20),
    box("tcell", 230, 164, 198, "model", "T and B cells", 62, 20),
    box("virus", 12, 256, 176, "fail", "Live virus", 62, 20),
    box("recall", 230, 256, 198, "model", "Memory cells", 62, 20),
    box("antibodies", 230, 340, 198, "output", "Antibodies", 62, 20),
    go([188, 111], [228, 111]),
    go([329, 142], [329, 162]),
    go([230, 195], [190, 195]),
    go([188, 287], [228, 287]),
    go([329, 318], [329, 338]),
  ],
};
