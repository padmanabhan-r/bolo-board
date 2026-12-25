import { expect, test } from "vitest";
import type { Board } from "../shared/lesson";
import { readSketch } from "../shared/sketch";
import { termsFor } from "../worker/terms";
import { SKETCH } from "./fakes";

const board = (text: string): Board => ({ kind: "sketch", drawing: readSketch(text).drawing! });

test("speech recognition is told to expect the core terms and the parts on the board", () => {
  const terms = termsFor(board(SKETCH.replace("| Search", "| Hybrid search")));
  expect(terms).toEqual(expect.arrayContaining(["RAG", "KV cache", "Hybrid search"]));
});
test("the list stays within what Sarvam accepts, with nothing twice", () => {
  const many = ["title T", ...Array.from({ length: 16 }, (_, i) => `box b${i} ${20 + (i % 5) * 150} ${90 + Math.floor(i / 5) * 110} 120 60 data | Part number ${i}`), "box rag 20 560 120 60 data | rag"];
  const terms = termsFor(board(many.join("\n")));
  expect(terms).toHaveLength(50);
  expect(terms.every((t) => t.length <= 64)).toBe(true);
  expect(new Set(terms.map((t) => t.toLowerCase())).size).toBe(50);
});
