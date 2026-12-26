// What an answer left out, and when to ask about it again: a day later, then three days, then a week.
import { shapesOf } from "../shared/drawing";
import type { Board, Topic } from "../shared/lesson";

export interface Part {
  id: string;
  label: string;
}
export interface Missed {
  id: string;
  topic: Topic;
  board: Board;
  /** What the tutor said about it, to mark the next answer against. */
  explanation: string;
  parts: Part[];
  /** How many times it has come back and still been left out. */
  tries: number;
  dueAt: number;
}

const HOUR = 60 * 60_000;
const DAYS = [1, 3, 7];
/** Someone who practises at nine in the evening should find it waiting the next afternoon. */
const EARLY = 8 * HOUR;

/** What is still missing after an answer, or null when nothing is. */
export function stillMissed(earlier: Missed | null, board: Extract<Board, { kind: "sketch" }>, covered: string[], now: number): Pick<Missed, "parts" | "tries" | "dueAt"> | null {
  // On the same drawing, a part that was covered once stays covered. A new drawing has parts of its own.
  const same = earlier !== null && JSON.stringify(earlier.board) === JSON.stringify(board);
  const parts = shapesOf(board.drawing)
    .filter((s) => !covered.includes(s.id) && (!same || earlier.parts.some((p) => p.id === s.id)))
    .map(({ id, label }) => ({ id, label: label.replaceAll("\n", " ").replace(/\?$/, "") }));
  if (!parts.length) return null;
  // Trying again on the same day does not move the date.
  if (earlier && now < earlier.dueAt) return { parts, tries: earlier.tries, dueAt: earlier.dueAt };
  const tries = earlier ? earlier.tries + 1 : 0;
  return { parts, tries, dueAt: now + DAYS[Math.min(tries, DAYS.length - 1)]! * 24 * HOUR - EARLY };
}
