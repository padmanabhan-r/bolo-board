import { expect, test } from "vitest";
import { withLine } from "../shared/lesson";
import { linesFrom, review } from "../worker/live";
import { Sarvam } from "../worker/sarvam";
import { sarvam } from "./fakes";

test("pieces of one turn join up, and a longer version replaces a shorter one", () => {
  let lines = withLine([], "interviewer", "Tell me");
  lines = withLine(lines, "interviewer", "Tell me about yourself.");
  lines = withLine(lines, "you", "I build");
  lines = withLine(lines, "you", "search tools.");
  expect(withLine(lines, "you", "  ")).toEqual([
    { who: "interviewer", text: "Tell me about yourself." },
    { who: "you", text: "I build search tools." },
  ]);
});

test("only lines of talk are kept", () => {
  expect(linesFrom("no")).toEqual([]);
  expect(linesFrom([{ who: "you", text: " a\n b " }, { who: "admin", text: "x" }, null, { who: "you", text: 3 }])).toEqual([{ who: "you", text: "a b" }]);
});

test("a question left hanging is not shown to the coach, and too little talk gets no feedback", async () => {
  const service = sarvam();
  const lines = linesFrom([
    { who: "interviewer", text: "What did you build?" },
    { who: "you", text: "I built a search tool for support tickets that finds the right ones first." },
    { who: "interviewer", text: "How did you test it?" },
  ]);
  const found = await review(lines, "", new Sarvam("key", service.fake));
  for (const { body } of service.to("/v2/chat/completions")) expect(body.messages[1].content).not.toContain("How did you test it?");
  // The learner still sees the whole conversation.
  expect(JSON.parse(found!.heard)).toEqual(lines);
  expect(await review(linesFrom([{ who: "you", text: "Hello there." }]), "", new Sarvam("key", service.fake))).toBeNull();
});
