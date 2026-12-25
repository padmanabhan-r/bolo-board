import { expect, test } from "vitest";
import { LANGUAGES } from "../shared/languages";

test("offers English and ten Indian languages, each once", () => {
  expect(LANGUAGES).toHaveLength(11);
  expect(new Set(LANGUAGES.map((l) => l.code)).size).toBe(11);
  expect(LANGUAGES[0].name).toBe("English");
});
