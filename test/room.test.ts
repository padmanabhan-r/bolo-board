import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { shapesOf } from "../shared/drawing";
import type { Board, LessonEvent, Scene } from "../shared/lesson";
import { readSketch } from "../shared/sketch";
import { Lesson, fromMemory } from "../web/room";
import { SKETCH } from "./fakes";

const board: Board = { kind: "sketch", drawing: readSketch(SKETCH).drawing! };
const parts = shapesOf(board.drawing).map((s) => s.id);
const said = ["This sentence names nothing.", "Nor does this one."];

/** A speaker that plays each sentence for four seconds, on the test's own clock. */
class Speaker {
  state = "running";
  destination = {};
  get currentTime() {
    return Date.now() / 1000;
  }
  decodeAudioData = async () => ({ duration: 4 });
  createBufferSource = () => ({ connect() {}, start: (at: number) => void starts.push(at - born), stop: () => void (silenced += 1), onended: null, buffer: null });
}
let silenced = 0;
/** When each sound began, in seconds from the start of the test. */
let starts: number[] = [];
let born = 0;

beforeEach(() => {
  silenced = 0;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"] });
  starts = [];
  born = Date.now() / 1000;
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("AudioContext", Speaker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Asks one question. The server's answers are handed over by the test, when it wants them to arrive. */
function ask() {
  let give!: (line: string) => void;
  const body = new ReadableStream({ start: (c) => void (give = (line) => c.enqueue(new TextEncoder().encode(`${line}\n`))) });
  const openers: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => (url.startsWith("/openers/") ? (openers.push(url), new Response("mp3")) : new Response(body, { headers: { "content-type": "application/x-ndjson" } })));
  const lesson = new Lesson();
  void lesson.ask("How does RAG work?");
  const send = async (...events: LessonEvent[]) => {
    for (const event of events) give(JSON.stringify(event));
    await vi.advanceTimersByTimeAsync(1);
  };
  return { lesson, send, openers };
}
const topic: LessonEvent = { type: "topic", topic: { id: "", question: "How does RAG work?", area: "" }, drawing: true };
const speech = said.flatMap((text, index): LessonEvent[] => [{ type: "say", index, text }, { type: "audio", index, mp3: "AAAA" }]);

test("the voice waits until the whole drawing is on the board", async () => {
  const { lesson, send } = ask();
  await send(topic, ...speech);
  await vi.advanceTimersByTimeAsync(3000);
  // The words are there to read, and the voice holds back.
  expect(lesson.room.steps[0]!.said).toEqual(said);
  expect(lesson.room.phase).toBe("thinking");
  await send({ type: "board", board });
  await vi.advanceTimersByTimeAsync(2000);
  expect(lesson.room).toMatchObject({ phase: "speaking", sentence: 0 });
});
test("a drawing that is very late does not keep the voice waiting for ever", async () => {
  const { lesson, send } = ask();
  await send(topic, ...speech);
  await vi.advanceTimersByTimeAsync(6100);
  expect(lesson.room.phase).toBe("speaking");
});
test("the voice does not wait for a drawing that could not be made", async () => {
  const { lesson, send } = ask();
  await send(topic, ...speech, { type: "board", board: null });
  await vi.advanceTimersByTimeAsync(100);
  expect(lesson.room.phase).toBe("speaking");
});
test("a diagram that draws itself lets the voice start when it is done", async () => {
  const { lesson, send } = ask();
  await send(topic, ...speech, { type: "board", board: { kind: "mermaid", title: "T", caption: "", code: "mindmap" } });
  await vi.advanceTimersByTimeAsync(2000);
  expect(lesson.room.phase).toBe("thinking");
  lesson.drawn(lesson.room.pages[0]!.key);
  await vi.advanceTimersByTimeAsync(100);
  expect(lesson.room.phase).toBe("speaking");
});
test("the parts a sentence is about light up while it is said, one group after another", async () => {
  const { lesson, send } = ask();
  await send(topic, { type: "board", board }, ...speech, { type: "cues", index: 0, cues: [{ id: parts[0]!, at: 0 }, { id: parts[1]!, at: 0 }, { id: parts[2]!, at: 0.5 }] });
  await vi.advanceTimersByTimeAsync(1100);
  expect(lesson.room.live).toEqual([parts[0], parts[1]]);
  await vi.advanceTimersByTimeAsync(2000);
  expect(lesson.room.live).toEqual([parts[2]]);
  // The next sentence is under way before its answer arrives.
  await vi.advanceTimersByTimeAsync(2200);
  expect(lesson.room).toMatchObject({ sentence: 1, live: [] });
  await send({ type: "cues", index: 1, cues: [{ id: parts[1]!, at: 0 }] });
  await vi.advanceTimersByTimeAsync(5);
  expect(lesson.room.live).toEqual([parts[1]]);
});
test("the board goes straight from one part to the next, without a moment of nothing in between", async () => {
  const { lesson, send } = ask();
  const shown: string[] = [];
  // What the page draws is what is there once a step is over.
  lesson.subscribe(() => queueMicrotask(() => shown.push(`${lesson.room.sentence}: ${lesson.room.live.join()}`)));
  await send(topic, { type: "board", board }, ...speech, { type: "cues", index: 0, cues: [{ id: parts[0]!, at: 0 }] }, { type: "cues", index: 1, cues: [{ id: parts[1]!, at: 0 }] });
  await vi.advanceTimersByTimeAsync(6000);
  expect(shown).toContain(`1: ${parts[1]}`);
  expect(shown).not.toContain("0: ");
  expect(shown).not.toContain("1: ");
});
test("stopping silences the voice at once, and keeps the drawing and the words", async () => {
  const { lesson, send } = ask();
  await send(topic, { type: "board", board }, ...speech);
  await vi.advanceTimersByTimeAsync(1500);
  expect(lesson.room.phase).toBe("speaking");
  lesson.stop();
  expect(silenced).toBeGreaterThan(0);
  expect(lesson.room).toMatchObject({ phase: "idle", sentence: null, live: [] });
  expect(lesson.room.pages[0]).toMatchObject({ state: "ready", board });
  await vi.advanceTimersByTimeAsync(20_000);
  expect(lesson.room).toMatchObject({ phase: "idle", sentence: null });
});
test("stopping while the voice waits for the drawing keeps it quiet", async () => {
  const { lesson, send } = ask();
  await send(topic, ...speech);
  lesson.stop();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(lesson.room.phase).toBe("idle");
});

test("a stronger answer is read aloud in place, and Stop silences it", async () => {
  let give!: (event: LessonEvent) => void;
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return new Response(new ReadableStream({ start: (c) => void (give = (event) => c.enqueue(new TextEncoder().encode(`${JSON.stringify(event)}\n`))) }));
  });
  const lesson = new Lesson();
  const exchange = { heard: "It looks things up.", said: "You left out the index.", stronger: "It searches an index first.", topic: null, marks: null, sources: [] };
  lesson.open("s1", "study", [{ ...exchange, kind: "ask", heard: "How does RAG work?", stronger: "", topic: { id: "", question: "How does RAG work?", area: "" }, board }, { ...exchange, kind: "practice", board: null }]);
  const step = lesson.room.steps[1]!;
  void lesson.readAloud(step);
  await vi.advanceTimersByTimeAsync(1);
  expect(asked.at(-1)).toContain("/api/read");
  expect(lesson.room).toMatchObject({ phase: "thinking", reading: step.key });
  give({ type: "say", index: 0, text: step.stronger });
  give({ type: "audio", index: 0, mp3: "AAAA" });
  await vi.advanceTimersByTimeAsync(1000);
  expect(lesson.room).toMatchObject({ phase: "speaking", reading: step.key, sentence: 0, live: [] });
  // The advice they were given is still what they were given.
  expect(lesson.room.steps[1]!.said).toEqual([exchange.said]);
  lesson.stop();
  expect(silenced).toBe(1);
  expect(lesson.room).toMatchObject({ phase: "idle", reading: null, sentence: null });
});

test("while a drawing is made the tutor says so, and explains only after that", async () => {
  const { lesson, send, openers } = ask();
  await send(topic);
  await vi.advanceTimersByTimeAsync(700);
  expect(openers).toHaveLength(1);
  expect(openers[0]).toMatch(/^\/openers\/en-IN-[012]\.mp3$/);
  expect(starts).toHaveLength(1);
  // The line lasts four seconds. The drawing comes in the middle of it.
  await send(...speech, { type: "board", board });
  await vi.advanceTimersByTimeAsync(2500);
  expect(lesson.room.phase).toBe("thinking");
  await vi.advanceTimersByTimeAsync(2500);
  expect(lesson.room).toMatchObject({ phase: "speaking", sentence: 0 });
  expect(starts[1]! - starts[0]!).toBeCloseTo(4.25, 1);
});
test("a drawing that comes at once needs no words to wait by", async () => {
  const { send, openers } = ask();
  await send(topic, { type: "board", board }, ...speech);
  await vi.advanceTimersByTimeAsync(2000);
  expect(openers).toEqual([]);
});
test("Stop also ends the line said while drawing, or keeps it from starting", async () => {
  const first = ask();
  await first.send(topic);
  await vi.advanceTimersByTimeAsync(700);
  first.lesson.stop();
  expect(silenced).toBe(1);
  const second = ask();
  await second.send(topic);
  second.lesson.stop();
  await vi.advanceTimersByTimeAsync(2000);
  expect(second.openers).toEqual([]);
});
test("an answer is said from memory: the words are covered until its marks, or until the learner asks for them", async () => {
  const marks = { correct: 5, complete: 5, clear: 5, covered: [parts[0]!], total: 5 };
  const answer = (heard: string): Scene => ({ kind: "practice", heard, voice: heard, clips: [], events: [{ type: "marks", marks }] });
  const lesson = new Lesson();
  /** The answer being given, and whether the words are covered, whenever either changes. */
  const seen: string[] = [];
  lesson.subscribe(() => {
    const { steps, phase } = lesson.room;
    const now = `${steps.length} ${fromMemory(lesson.room) ? "covered" : "shown"}`;
    if (now !== seen.at(-1)) seen.push(now);
    // Asks for the words in the middle of the second answer only.
    if (steps.length === 3 && phase === "listening" && steps[2]!.heard && !lesson.room.peeking) lesson.peek();
  });
  void lesson.play([{ kind: "ask", heard: "Why?", voice: "q", clips: [], events: [topic, { type: "board", board }] }, answer("One."), answer("Two."), answer("Three.")], async () => new ArrayBuffer(1));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(seen.filter((s) => s !== "0 shown")).toEqual(["1 shown", "2 covered", "2 shown", "3 covered", "3 shown", "4 shown", "4 covered", "4 shown"]);
});
test("when the learner answers again in a sample, the last thing the tutor said is over", async () => {
  const marks = { correct: 5, complete: 5, clear: 5, covered: [parts[0]!], total: 5 };
  const advice = (marks: LessonEvent): LessonEvent[] => [marks, { type: "say", index: 0, text: said[0]!, cues: [{ id: parts[0]!, at: 0 }] }, { type: "audio", index: 0, mp3: null }];
  const scenes: Scene[] = [
    { kind: "ask", heard: "Why?", voice: "q", clips: ["a"], events: [topic, { type: "board", board }, { type: "say", index: 0, text: said[0]! }, { type: "audio", index: 0, mp3: null }] },
    { kind: "practice", heard: "One.", voice: "one", clips: ["b"], events: advice({ type: "marks", marks }) },
    { kind: "practice", heard: "Two.", voice: "two", clips: ["c"], events: advice({ type: "marks", marks }) },
  ];
  const lesson = new Lesson();
  /** The sentence and the pointing, each time a new answer appears. */
  const seen: unknown[] = [];
  let steps = 0;
  lesson.subscribe(() => {
    if (lesson.room.steps.length > steps) seen.push([(steps = lesson.room.steps.length), lesson.room.sentence, lesson.room.live]);
  });
  void lesson.play(scenes, async () => new ArrayBuffer(1));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(seen).toEqual([[1, null, []], [2, null, []], [3, null, []]]);
  expect(lesson.room.phase).toBe("idle");
});

/** A microphone whose permission is given when the test says so. */
function microphone() {
  let allow!: () => void;
  const stopped: string[] = [];
  const stream = { getTracks: () => [{ stop: () => stopped.push("track") }] };
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: () => new Promise((yes) => (allow = () => yes(stream))) } });
  return { allow: () => allow(), stopped };
}
test("a tap while the browser asks about the microphone takes the question back", async () => {
  microphone();
  const lesson = new Lesson();
  void lesson.talk("ask");
  expect(lesson.room.phase).toBe("listening");
  void lesson.talk("ask");
  expect(lesson.room.phase).toBe("idle");
});
test("an answer is said from the latest drawing, even when an earlier one was open", async () => {
  microphone();
  const lesson = new Lesson();
  const exchange = (question: string) => ({ kind: "ask" as const, heard: question, said: "", stronger: "", topic: { id: "", question, area: "" }, board, marks: null, sources: [] });
  lesson.open("s", "study", [exchange("What is RAG?"), exchange("Why do volcanoes erupt?")]);
  lesson.show(0);
  void lesson.talk("practice");
  expect(lesson.room.shown).toBe(1);
});
