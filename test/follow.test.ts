import { expect, test } from "vitest";
import type { Drawing, Shape } from "../shared/drawing";
import { cuesFor, pointAt, targetsOf } from "../shared/follow";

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

const at = (x: number, y: number) => ({ x, y, w: 100, h: 50, role: "data" as const });
const mcp: Drawing = {
  title: "MCP",
  caption: "",
  width: 900,
  height: 500,
  items: [
    { kind: "region", ...at(0, 0), w: 400, h: 300, label: "Host app" },
    { kind: "box", id: "one", ...at(20, 40), label: "MCP client 1" },
    { kind: "box", id: "two", ...at(20, 140), label: "MCP client 2" },
    { kind: "box", id: "local", ...at(600, 40), label: "Local server", lines: ["files, git"] },
    { kind: "box", id: "remote", ...at(600, 140), label: "Remote server" },
    { kind: "text", x: 500, y: 100, text: "stdio", size: 12 },
    { kind: "text", x: 500, y: 130, text: "2.0", size: 12 },
    { kind: "text", x: 640, y: 60, text: "a detail", size: 12, with: "local" },
    { kind: "pill", id: "a1", ...at(600, 300), label: "App" },
    { kind: "pill", id: "a2", ...at(600, 400), label: "App" },
  ],
};
const targets = targetsOf(mcp);
const point = (sentence: string, likely: Record<string, number>) => pointAt(sentence, targets, targets.map((t) => likely[t.label] ?? 0));

test("the tutor can point at parts, areas and loose words, and repeated parts count once", () => {
  expect(targets.map((t) => t.label)).toEqual(["Host app", "MCP client 1", "MCP client 2", "Local server", "Remote server", "stdio", "App"]);
  expect(targets.find((t) => t.label === "App")!.ids).toEqual(["a1", "a2"]);
  expect(targets[1]!.about).toBe('MCP client 1 (inside "Host app")');
  expect(targets.find((t) => t.label === "stdio")!.ids).toEqual(["#5"]);
});
test("two parts a sentence is equally about are pointed at together, from its first word", () => {
  expect(point("The host runs one MCP client for each server.", { "MCP client 1": 0.97, "MCP client 2": 0.96, "Host app": 0.44 })).toEqual([{ id: "one", at: 0 }, { id: "two", at: 0 }]);
});
test("parts named one after another are pointed at in turn", () => {
  const cues = point("It speaks over stdio when the program is local, and over the network for a remote one.", { stdio: 0.86, "Local server": 0.8, "Remote server": 0.9 });
  expect(cues.map((c) => c.id)).toEqual(["#5", "local", "remote"]);
  expect(cues[0]!.at).toBe(0);
  expect(cues[2]!.at).toBeGreaterThan(cues[1]!.at);
});
test("an area is pointed at by itself, and gives way to a part inside it", () => {
  expect(point("All this lives in the host.", { "Host app": 0.9, "MCP client 1": 0.85 }).map((c) => c.id)).toEqual(["#0"]);
  expect(point("The client lives in the host.", { "Host app": 0.85, "MCP client 1": 0.9 }).map((c) => c.id)).toEqual(["one"]);
});
test("a sentence about nothing on the drawing points at nothing", () => {
  expect(point("First they agree on a version.", { "Host app": 0.5 })).toEqual([]);
});
test("when a sentence is about no part, the one that plays the biggest role in it is pointed at", () => {
  const involved = targets.map((t) => ({ "Host app": 0.88, "Local server": 0.75 })[t.label] ?? 0);
  expect(pointAt("First it sends a greeting to agree on a version.", targets, [], involved)).toEqual([{ id: "#0", at: 0 }]);
  expect(pointAt("Review them like any other code.", targets, [], involved.map((n) => n / 2))).toEqual([]);
});
test("a part the sentence names wins over one that is only close to its subject", () => {
  expect(point("You left out the remote server.", { "Remote server": 0.93, stdio: 0.9 }).map((c) => c.id)).toEqual(["remote"]);
});
