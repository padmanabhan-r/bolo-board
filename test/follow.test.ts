import { expect, test } from "vitest";
import type { Shape } from "../shared/drawing";
import { cuesFor } from "../shared/follow";

const shape = (id: string, label: string) => ({ id, label, kind: "box", x: 0, y: 0, w: 100, h: 50, role: "blue" }) as unknown as Shape;
const board = [shape("index", "Vector index"), shape("chunk", "Chunk"), shape("embed", "Embed question"), shape("rerank", "Rerank")];

test("the part named in a Tamil sentence is found", () => {
  const cues = cuesFor("அப்புறம் vector index-ல இந்த vector-அ போட்டு search பண்ணுவாங்க.", board);
  expect(cues.map((c) => c.id)).toEqual(["index"]);
});
test("parts light up in the order they are said", () => {
  const cues = cuesFor("पहले chunks बनते हैं, फिर rerank होता है।", board);
  expect(cues.map((c) => c.id)).toEqual(["chunk", "rerank"]);
  expect(cues[0]!.at).toBeLessThan(cues[1]!.at);
});
test("when two labels share a word, the one named in full wins", () => {
  const cues = cuesFor("The vector index answers.", [shape("a", "Vector store"), shape("b", "Vector index")]);
  expect(cues.map((c) => c.id)).toEqual(["b"]);
});
test("a sentence that names nothing on the board lights nothing", () => {
  expect(cuesFor("இது ரொம்ப simple.", board)).toEqual([]);
  expect(cuesFor("Anything at all", [shape("n", "छोटा")])).toEqual([]);
});
test("a word that many parts share lights nothing", () => {
  const chunks = [shape("a", "Good chunk"), shape("b", "Bad chunk"), shape("c", "Lost chunk")];
  expect(cuesFor("Look at the chunk.", chunks)).toEqual([]);
  expect(cuesFor("Here is the lost chunk.", chunks).map((c) => c.id)).toEqual(["c"]);
});
