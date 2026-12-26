import { expect, test } from "vitest";
import { wordsFrom } from "../worker/clips";
import { weekFrom } from "../worker/planner";

test("subtitles become plain words, and a line that is only a number survives", () => {
  expect(wordsFrom("1\r\n00:00:00,027 --> 00:00:02,501\r\nHow an index\r\nworks.\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\n42\r\n")).toBe("How an index works. 42");
  expect(wordsFrom("")).toBe("");
});

const day = (url: string) => ({ focus: "Indexes", why: "They come up first.", ask: ["What is a B tree?", "When is an index slower?"], read: { title: "Indexes", url } });
const searched = [{ parts: [{ type: "dynamic-tool", toolName: "web_search", output: [{ url: "https://real.test/index" }] }] }];
test("a link the agent never found is dropped", () => {
  const days = ["https://real.test/index", "https://made-up.test/", "", "javascript:alert(1)", "http://real.test/index", "", ""].map(day);
  expect(weekFrom({ structuredOutput: { summary: "A week.", days }, output: searched })!.days.map((d) => d.read?.url ?? null)).toEqual(["https://real.test/index", null, null, null, null, null, null]);
});

test("the page numbers the days, so the agent's own numbers go", () => {
  const days = Array.from({ length: 7 }, (_, i) => ({ ...day(""), focus: `Day ${i + 1} - Indexes` }));
  expect(weekFrom({ structuredOutput: { summary: "", days } })!.days[6]!.focus).toBe("Indexes");
});

test("a week that is short or has no questions is refused", () => {
  expect(weekFrom({ structuredOutput: { summary: "", days: [day("")] } })).toBeNull();
  expect(weekFrom({ structuredOutput: { summary: "", days: Array.from({ length: 7 }, () => ({ ...day(""), ask: [] })) } })).toBeNull();
  expect(weekFrom({})).toBeNull();
});
