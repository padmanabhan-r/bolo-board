// What changed between the first answer to a question and a later one.
import { shapesOf } from "./drawing";
import type { Board, Marks } from "./lesson";

export interface Since {
  first: Marks;
  /** How many parts each answer covered. Null when either could not be checked against this drawing. */
  parts: { before: number; now: number; all: number } | null;
  /** The parts this answer covered and the first one did not. */
  added: string[];
}

export function sinceFirst(first: Marks, now: Marks, board: Board | null): Since {
  const ids = board?.kind === "sketch" ? shapesOf(board.drawing).map((s) => s.id) : [];
  const covers = (marks: Marks) => (marks.covered && ids.length && marks.covered.every((id) => ids.includes(id)) ? new Set(marks.covered) : null);
  const [before, after] = [covers(first), covers(now)];
  if (!before || !after) return { first, parts: null, added: [] };
  return { first, parts: { before: before.size, now: after.size, all: ids.length }, added: ids.filter((id) => after.has(id) && !before.has(id)) };
}
