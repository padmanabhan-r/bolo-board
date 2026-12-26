import { expect, test } from "vitest";
import { added } from "../shared/added";

const SAID = "A vaccine shows your immune system a harmless piece of the virus. Your body learns to recognise it and makes antibodies.";

test("only the parts the learner did not say are marked as new", () => {
  const parts = added("A vaccine shows your immune system a harmless piece of the virus. Your body recognizes it and makes antibodies. Memory cells then stay for years.", SAID);
  expect(parts.map((p) => p.isNew)).toEqual([false, true]);
  expect(parts.map((p) => p.text).join("")).toBe("A vaccine shows your immune system a harmless piece of the virus. Your body recognizes it and makes antibodies. Memory cells then stay for years.");
});

test("an answer that is new from start to end is left unmarked", () => {
  expect(added("Plants turn sunlight into sugar. Leaves hold the chlorophyll.", SAID).some((p) => p.isNew)).toBe(false);
});

test("a new idea inside one of their own sentences is marked by itself", () => {
  const parts = added("A vaccine shows your immune system a harmless piece of the virus, and antigen-presenting cells carry it to lymphocytes. Your body learns to recognise it because memory stays behind.", SAID);
  expect(parts.filter((p) => p.isNew).map((p) => p.text.trim())).toEqual(["and antigen-presenting cells carry it to lymphocytes.", "because memory stays behind."]);
});
