import { expect, test } from "vitest";
import { LANGUAGES, languageFor, writtenIn } from "../shared/languages";
import type { Board } from "../shared/lesson";
import { readSketch } from "../shared/sketch";
import { daysBetween } from "../web/words";
import { stillMissed, type Missed } from "../worker/missed";
import { SKETCH } from "./fakes";

type Sketched = Extract<Board, { kind: "sketch" }>;
const board: Sketched = { kind: "sketch", drawing: readSketch(SKETCH).drawing! };
const DAY = 24 * 60 * 60_000;
const kept = (m: Pick<Missed, "parts" | "tries" | "dueAt">, on: Board = board): Missed => ({ id: "m", topic: { id: "", question: "What is RAG?", area: "" }, board: on, explanation: "", ...m });
const days = (m: { dueAt: number } | null, from: number) => Math.ceil((m!.dueAt - from) / DAY);

test("what is left out waits one day, then three, then seven", () => {
  let now = 0;
  let last = stillMissed(null, board, ["question"], now)!;
  expect(last.parts).toEqual([{ id: "search", label: "Search" }, { id: "answer", label: "Answer" }]);
  const waits = [days(last, now)];
  for (let i = 0; i < 3; i++) {
    now = last.dueAt;
    last = stillMissed(kept(last), board, ["question"], now)!;
    waits.push(days(last, now));
  }
  expect(waits).toEqual([1, 3, 7, 7]);
});

test("trying again before it is due can clear parts but does not move the date", () => {
  const first = stillMissed(null, board, [], 0)!;
  expect(stillMissed(kept(first), board, ["question"], 1000)).toEqual({ ...first, parts: first.parts.slice(1) });
  expect(stillMissed(kept(first), board, ["question", "search", "answer"], 1000)).toBeNull();
});

test("a new drawing of the same question starts from its own parts", () => {
  const first = stillMissed(null, board, ["question", "search"], 0)!;
  const other: Sketched = { kind: "sketch", drawing: { ...board.drawing, title: "Another way to see it" } };
  expect(stillMissed(kept(first), other, ["answer"], 1000)!.parts.map((p) => p.id)).toEqual(["question", "search"]);
});

test("a question comes back in the voice of the language it was asked in", () => {
  const [english, hindi] = [LANGUAGES[0], languageFor("hi-IN")!];
  expect(writtenIn("How does a kettle work?", hindi).code).toBe("en-IN");
  expect(writtenIn("Kettle कैसे काम करती है?", english).code).toBe("hi-IN");
  expect(writtenIn("Kettle कशी काम करते?", languageFor("mr-IN")!).code).toBe("mr-IN");
  expect(writtenIn("କେଟଲି କିପରି କାମ କରେ?", english).code).toBe("od-IN");
});

test("days are counted by midnights, not by hours", () => {
  const evening = new Date(2027, 0, 1, 21).getTime();
  expect(daysBetween(evening, new Date(2027, 0, 2, 13).getTime())).toBe(1);
  expect(daysBetween(evening, evening + 60_000)).toBe(0);
});
