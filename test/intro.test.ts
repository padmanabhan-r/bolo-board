// A search result, a shared link and a page without scripts all have to say what this is before anyone opens it.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const content = (name: string) => page.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1] ?? "";
const title = page.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
const plain = page.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1] ?? "";

test.each([
  ["the page title", title],
  ["the search description", content("description")],
  ["a shared link's title", content("og:title")],
  ["the page without scripts", plain],
])("%s names the live voice tutor and the interview coach", (_where, words) => {
  expect(words).toMatch(/live voice tutor and interview coach/);
  expect(words).toContain("Bolo Board");
});

test("the descriptions are short enough to be shown whole", () => {
  for (const name of ["description", "og:description"]) {
    expect(content(name).length).toBeGreaterThan(50);
    expect(content(name).length).toBeLessThanOrEqual(155);
  }
});
