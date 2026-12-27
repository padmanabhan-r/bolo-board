import { describe, expect, it } from "vitest";
import type { Drawing } from "../shared/drawing";
import type { Board, Exchange, Marks } from "../shared/lesson";
import { sinceFirst } from "../shared/tries";
import { Lesson } from "../web/room";

const part = (id: string, x: number) => ({ kind: "box", id, x, y: 40, w: 120, h: 60, role: "data", label: id }) as const;
const board: Board = { kind: "sketch", drawing: { title: "Vaccines", caption: "", width: 800, height: 200, items: [part("vaccine", 0), part("cells", 160), part("memory", 320), part("virus", 480)] } as unknown as Drawing };
const marks = (total: number, covered: string[] | null): Marks => ({ total, correct: total, complete: total, clear: total, covered });

describe("a later answer beside the first", () => {
  it("counts the parts of both and names the new ones in the drawing's order", () => {
    expect(sinceFirst(marks(4, ["vaccine"]), marks(7, ["memory", "vaccine", "cells"]), board)).toEqual({ first: marks(4, ["vaccine"]), parts: { before: 1, now: 3, all: 4 }, added: ["cells", "memory"] });
  });
  it("says so when the later answer covered fewer", () => {
    expect(sinceFirst(marks(7, ["vaccine", "cells"]), marks(5, ["cells"]), board)).toMatchObject({ parts: { before: 2, now: 1 }, added: [] });
  });
  it("compares only the marks when parts were not checked, or belong to another drawing", () => {
    for (const first of [marks(4, null), marks(4, ["engine"])]) expect(sinceFirst(first, marks(7, ["cells"]), board)).toEqual({ first, parts: null, added: [] });
    expect(sinceFirst(marks(4, []), marks(7, []), null).parts).toBeNull();
  });
});

describe("a session opened again", () => {
  const said = (kind: Exchange["kind"], change: Partial<Exchange>): Exchange => ({ kind, heard: "", said: "", stronger: "", topic: null, board: null, marks: null, sources: [], ...change });
  const topic = { id: "", question: "How do vaccines work?", area: "Biology" };
  const open = (...tries: (Marks | null)[]) => {
    const lesson = new Lesson();
    lesson.open("s", "study", [said("ask", { topic, board }), ...tries.map((m) => said("practice", { heard: "An answer", topic, marks: m }))]);
    return lesson.room;
  };
  it("compares every later answer with the first one", () => {
    const room = open(marks(4, ["vaccine"]), marks(6, ["vaccine", "cells"]), marks(8, ["vaccine", "cells", "memory"]));
    expect(room.steps.map((s) => s.since?.parts ?? null)).toEqual([null, null, { before: 1, now: 2, all: 4 }, { before: 1, now: 3, all: 4 }]);
    expect(room.pages[0]).toMatchObject({ since: { added: ["cells", "memory"] }, fresh: ["memory"] });
  });
  it("has nothing to compare after one answer, and skips one that was never marked", () => {
    expect(open(marks(4, [])).pages[0]!.since).toBeNull();
    expect(open(marks(4, []), null, marks(6, ["cells"])).pages[0]!.since?.parts).toEqual({ before: 0, now: 1, all: 4 });
  });
});
