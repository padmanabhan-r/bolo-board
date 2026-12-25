import { expect, test } from "vitest";
import { takeSentences } from "../shared/sentences";

test("finished sentences come off the front", () => {
  expect(takeSentences("The retriever finds the closest chunks first. Then the model")).toEqual({
    ready: ["The retriever finds the closest chunks first."],
    rest: "Then the model",
  });
});

test("Hindi sentences end at the danda", () => {
  expect(takeSentences("Retriever सबसे करीबी chunks को index में ढूँढता है। फिर model").ready).toHaveLength(1);
});

test("short sentences are joined, so the voice does not sound choppy", () => {
  const { ready } = takeSentences("Good. It searches the vector index for close chunks. Next");
  expect(ready).toEqual(["Good. It searches the vector index for close chunks."]);
});

test("decimals and short forms do not end a sentence", () => {
  expect(takeSentences("A temperature of 0.7 makes the model choose more freely, e.g. in stories and").ready).toEqual([]);
});
