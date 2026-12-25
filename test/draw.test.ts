import { expect, test } from "vitest";
import { chart, mermaid, sketch } from "../worker/draw";
import { SKETCH, sarvam } from "./fakes";

const BROKEN = SKETCH.replace(/arrow \w+/g, "arrow writer");
const subject = { question: "What is RAG?", notes: "Search, then answer." };

test("two sketches are made and the one that can be drawn is kept", async () => {
  const { fake, calls } = sarvam({ drawings: [BROKEN, SKETCH] });
  const drawing = await sketch(subject, { key: "k", fetch: fake });
  expect(drawing?.title).toBe("RAG: answer from your own data");
  expect(calls).toHaveLength(2);
});

test("when neither can be drawn, the model is told what is wrong", async () => {
  const { fake, calls } = sarvam({ drawings: [BROKEN, BROKEN, SKETCH] });
  expect(await sketch(subject, { key: "k", fetch: fake })).not.toBeNull();
  expect(calls[2]!.body.messages.at(-1).content).toContain("writer");
});

test("a sketch that stays broken is not shown", async () => {
  const { fake } = sarvam({ drawings: [BROKEN] });
  expect(await sketch(subject, { key: "k", fetch: fake })).toBeNull();
});

test("one failed call does not lose the drawing", async () => {
  const { fake } = sarvam();
  let calls = 0;
  const flaky = (async (...args: Parameters<typeof fetch>) => (calls++ ? fake(...args) : new Response("no", { status: 500 }))) as typeof fetch;
  expect(await sketch(subject, { key: "k", fetch: flaky })).not.toBeNull();
});

test("a sequence diagram is split into title, caption and source", async () => {
  const { fake } = sarvam({ drawings: ["Title: Tool call\nFollow the messages down.\nsequenceDiagram\n  App->>LLM: question"] });
  expect(await mermaid("sequence", subject, { key: "k", fetch: fake })).toEqual({
    kind: "mermaid",
    title: "Tool call",
    caption: "Follow the messages down.",
    code: "sequenceDiagram\n  App->>LLM: question",
  });
});

test("a mistake in the source is sent back once, with what is wrong", async () => {
  const { fake, calls } = sarvam({ drawings: ["A\nB\nsequenceDiagram\n  App->>: question", "A\nB\nsequenceDiagram\n  App->>LLM: question"] });
  expect(await mermaid("sequence", subject, { key: "k", fetch: fake })).toMatchObject({ code: "sequenceDiagram\n  App->>LLM: question" });
  expect(calls[1]!.body.messages.at(-1).content).toContain("line 2");
});

test.each(["Sorry, no.", "A\nB\nflowchart LR\n  a-->b\n  click a \"https://evil.test\"", "A\nB\nsequenceDiagram\n  %%{init: {}}%%"])("Mermaid we would not run is dropped: %s", async (reply) => {
  const { fake } = sarvam({ drawings: [reply] });
  expect(await mermaid("sequence", subject, { key: "k", fetch: fake })).toBeNull();
});

test("a chart comes back ready to plot", async () => {
  const spec = { data: { values: [{ x: 1, y: 2 }] }, mark: "point", encoding: { x: { field: "x", type: "quantitative" }, y: { field: "y", type: "quantitative" } } };
  const { fake } = sarvam({ drawings: [`\`\`\`json\n${JSON.stringify({ title: "Loss", caption: "Illustrative numbers.", spec })}\n\`\`\``] });
  expect(await chart(subject, { key: "k", fetch: fake })).toEqual({ kind: "chart", title: "Loss", caption: "Illustrative numbers.", spec });
});

test("a chart may not load anything from elsewhere", async () => {
  const { fake } = sarvam({ drawings: [JSON.stringify({ title: "x", caption: "", spec: { data: { url: "https://evil.test/x.csv" }, mark: "bar" } })] });
  expect(await chart(subject, { key: "k", fetch: fake })).toBeNull();
});
