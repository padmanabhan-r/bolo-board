import { expect, test } from "vitest";
import { shapesOf } from "../shared/drawing";
import { languageFor } from "../shared/languages";
import type { Board, LessonEvent } from "../shared/lesson";
import { readSketch } from "../shared/sketch";
import { askNext, pickQuestion } from "../worker/coach";
import { teach, type Learner, type Turn } from "../worker/lesson";
import { mark, marksFrom } from "../worker/practice";
import { Sarvam } from "../worker/sarvam";
import { SKETCH, embeddingOf, sarvam, wav, type Script } from "./fakes";

const learner: Learner = { language: languageFor("ta-IN")!, goal: "", background: "", search: async () => [] };
const topic = { id: "", question: "What is RAG?", area: "" };
const board: Board = { kind: "sketch", drawing: readSketch(SKETCH).drawing! };
const start = { topic: null, board: null, explanation: "", history: [] };
const later = { topic, board, explanation: "Search, then answer.", history: [] };
type Of<T extends LessonEvent["type"]> = Extract<LessonEvent, { type: T }>;

function listen(script: Script) {
  const service = sarvam(script);
  const events: LessonEvent[] = [];
  return {
    ...service,
    events,
    client: new Sarvam("k", service.fake),
    send: (e: LessonEvent) => void events.push(e),
    of: <T extends LessonEvent["type"]>(type: T) => events.filter((e) => e.type === type) as Of<T>[],
    types: () => events.map((e) => e.type),
  };
}
async function lesson(turn: Partial<Turn> = {}, script: Script = {}) {
  const run = listen(script);
  await teach({ ...start, learner, clip: { wav: wav(2), seconds: 2 }, ...turn }, run.client, run.send);
  return run;
}

test("a new question is heard, answered aloud and drawn", async () => {
  const run = await lesson();
  expect(run.types()[0]).toBe("heard");
  expect(run.of("topic")[0]).toMatchObject({ drawing: true, topic: { question: "What is RAG?" } });
  expect(run.of("say").map((s) => s.index)).toEqual([0, 1]);
  expect(run.of("audio").map((a) => a.index)).toEqual([0, 1]);
  expect(run.of("board")[0]!.board).toMatchObject({ kind: "sketch", drawing: { title: "RAG: answer from your own data" } });
});

test("each sentence says which parts of the drawing to point at", async () => {
  const run = await lesson({}, { yes: (q) => q.includes("part of the drawing") && q.includes("nearest chunks") });
  const [first] = run.of("cues");
  const { board: shown } = run.of("board")[0]!;
  const part = shapesOf((shown as Extract<Board, { kind: "sketch" }>).drawing).find((s) => s.label === "Search")!;
  expect(run.of("cues").map((c) => c.index).sort()).toEqual([0, 1]);
  expect(first!.cues).toEqual([{ id: part.id, at: 0 }]);
  // It can only point once there is something to point at.
  expect(run.types().indexOf("board")).toBeLessThan(run.types().indexOf("cues"));
});

test("a lesson carries on when nothing can be pointed at", async () => {
  const run = await lesson({}, { fail: { draw: 400 } });
  expect(run.of("cues")).toEqual([]);
  expect(run.of("audio")).toHaveLength(2);
});

test("a question we know shows its finished diagram before the tutor speaks", async () => {
  const run = await lesson({}, { embedding: embeddingOf("00-q02"), yes: (q) => q.includes("diagram called") });
  expect(run.of("topic")[0]!.topic.id).toBe("00-q02");
  expect(run.types().indexOf("board")).toBeLessThan(run.types().indexOf("say"));
  expect(run.to("/v2/chat/completions").every((c) => c.body.stream)).toBe(true);
  expect(run.to("/v2/chat/completions")[0]!.body.messages[0].content).toContain("On the board now:");
});

test("the diagram that fits best is shown, even when a closer question has none", async () => {
  const run = await lesson({}, { embedding: embeddingOf("08-q29"), yes: (q) => q.includes('drawn for the question "What is an LLM?"') });
  expect(run.of("topic")[0]!.topic.id).toBe("00-q01");
  expect(run.of("board")[0]!.board).toMatchObject({ drawing: { title: "An LLM predicts the next token, in a loop" } });
});

test("a finished diagram that does not fit the question is not shown", async () => {
  const run = await lesson({}, { embedding: embeddingOf("00-q02"), yes: () => false });
  expect(run.of("board")[0]!.board).toMatchObject({ drawing: { title: "RAG: answer from your own data" } });
});

test("a question on another subject is taught, and kept apart from the AI set", async () => {
  // "What is recursion?" sits close to an AI question, but not close enough to be the same one.
  const near = embeddingOf("00-q02").map((n, i) => n + (i % 2 ? 0.035 : -0.035));
  const run = await lesson({}, { transcript: "What is recursion?", subject: "Software and computing", embedding: near, yes: () => true });
  expect(run.of("topic")[0]!.topic).toEqual({ id: "", question: "What is recursion?", area: "Software and computing" });
  expect(run.of("say").length).toBeGreaterThan(0);
  expect(drawing(run)).not.toContain("Example 1, on a nearby subject");
});

test("RAG is said as a word, and written in capitals", async () => {
  const sent: string[] = [];
  const service = async (_url: unknown, init?: RequestInit) => {
    sent.push((JSON.parse(String(init?.body)) as { text: string }).text);
    return Response.json({ audios: ["AAAA"] });
  };
  await new Sarvam("k", service as typeof fetch).speak("RAG में LLM पहले देखता है। Storage isn't RAG.", "hi-IN");
  expect(sent).toEqual(["Rag में LLM पहले देखता है। Storage isn't Rag."]);
});
test("the tutor speaks the learner's language in its own voice", async () => {
  const run = await lesson();
  expect(run.to("/speech-to-text")[0]!.body).toMatchObject({ mode: "codemix", language_code: "ta-IN" });
  expect(run.to("/text-to-speech")[0]!.body).toMatchObject({ language_code: "ta-IN", speaker: "meenakshi_ta_narration" });
  expect(run.to("/v2/chat/completions").find((c) => c.body.stream && c.body.messages[0].content.includes("You are the tutor"))!.body.messages[0].content).toContain("Tamil script");
});

const drawing = (run: Awaited<ReturnType<typeof lesson>>) => JSON.stringify(run.to("/v2/chat/completions").find((c) => !c.body.stream && c.body.messages[0].content.includes("You draw the whiteboard"))!.body.messages);

test("without written notes, the voice and the drawing work from the same facts", async () => {
  const run = await lesson({}, { facts: "India beat the West Indies." });
  expect(run.to("/v2/chat/completions").find((c) => c.body.stream && c.body.messages[0].content.includes("You are the tutor"))!.body.messages[0].content).toContain("India beat the West Indies.");
  expect(drawing(run)).toContain("India beat the West Indies.");
});

test("facts rest on Wikipedia, and only the pages used are named", async () => {
  const wiki = [{ title: "1983 Cricket World Cup final", extract: "India beat the West Indies." }, { title: "Cricket bat", extract: "A bat." }];
  const run = await lesson({}, { wiki, facts: "USED 1\nIndia beat the West Indies." });
  expect(run.of("sources")).toEqual([{ type: "sources", names: ["Wikipedia: 1983 Cricket World Cup final"] }]);
  expect(run.to("/v2/chat/completions").at(-1)!.body.messages[0].content).not.toContain("USED");
});

test("AI words are not listened for when the learner studies something else", async () => {
  const run = await lesson({ learner: { ...learner, goal: "Class 12 science" } });
  expect(JSON.stringify(run.to("/speech-to-text")[0]!.body)).not.toContain("KV cache");
});

test("when the facts cannot be written, the drawing is made from what the tutor said", async () => {
  const run = await lesson({}, { facts: null, answer: "Search first, then write the answer from it." });
  expect(drawing(run)).toContain("Search first, then write the answer from it.");
});

test("the learner's own notes are used, and named", async () => {
  const mine: Learner = { ...learner, background: "Built a claims chatbot.", search: async () => [{ file: "rag-notes.pdf", text: "Chunk by heading.", score: 0.9 }, { file: "tax.pdf", text: "Form 16.", score: 0.4 }] };
  const run = await lesson({ learner: mine }, { yes: (q) => q.includes("Chunk by heading") });
  expect(run.of("sources")).toEqual([{ type: "sources", names: ["rag-notes.pdf"] }]);
  const prompt = run.to("/v2/chat/completions").find((c) => c.body.stream)!.body.messages[0].content;
  expect(prompt).toContain("Chunk by heading.");
  expect(prompt).toContain("Built a claims chatbot.");
  expect(prompt).not.toContain("Form 16");
});

test("a follow-up keeps the board as it is", async () => {
  const run = await lesson(later, { kind: "follow_up" });
  expect(run.types()).not.toContain("topic");
  expect(run.types()).not.toContain("board");
  expect(run.types()).toContain("audio");
});

const xylem = { transcript: "How does water get from the roots to the leaves?", kind: "follow_up", place: "off_it", subject: "Science", facts: "Water rises through the xylem." };

test("a follow-up that leaves the drawing behind gets a page of its own", async () => {
  const run = await lesson(later, xylem);
  expect(run.of("topic")).toEqual([{ type: "topic", topic: { id: "", question: xylem.transcript, area: "Science" }, drawing: true }]);
  expect(run.of("board")[0]!.board).toMatchObject({ kind: "sketch" });
  expect(drawing(run)).toContain("Water rises through the xylem.");
  expect(drawing(run)).toContain(`Question: ${xylem.transcript}`);
  // The old parts are no longer beside the tutor, so it does not lean on their names.
  expect(run.to("/v2/chat/completions").find((c) => c.body.stream && c.body.messages[0].content.includes("You are the tutor"))!.body.messages[0].content).not.toContain("On the board now");
  // Deciding this takes no trip of its own, so the voice starts as soon as before.
  expect(run.to("/v2/systemone")).toHaveLength((await lesson(later, { ...xylem, place: "on_it" })).to("/v2/systemone").length);
});

test("a follow-up that keeps its written notes is drawn from what the tutor says", async () => {
  const run = await lesson({ ...later, topic: { id: "00-q02", question: "What is RAG?", area: "Must Know" } }, { ...xylem, answer: "Training pulls matching pairs together." });
  expect(run.of("topic")[0]!.topic.area).toBe("Must Know");
  expect(drawing(run)).toContain("Training pulls matching pairs together.");
  expect(run.types().indexOf("say")).toBeLessThan(run.types().indexOf("board"));
});

test("a question about a part on the board keeps the drawing, however it is asked", async () => {
  const label = shapesOf((board as Extract<Board, { kind: "sketch" }>).drawing)[1]!.label;
  const tapped = await lesson({ ...later, clip: undefined, text: `Tell me more about "${label}" in this diagram.` }, { kind: "follow_up", place: "off_it" });
  const asked = await lesson(later, { kind: "new_question", place: "on_it" });
  for (const run of [tapped, asked]) {
    expect(run.types()).not.toContain("topic");
    expect(run.types()).not.toContain("board");
    expect(run.types()).toContain("audio");
  }
});

test("asking for another picture draws the same topic again", async () => {
  const run = await lesson(later, { kind: "redraw", picture: "sequence", drawings: ["RAG\nRead down.\nsequenceDiagram\n  App->>Index: search"] });
  expect(run.of("topic")[0]!.topic).toEqual(topic);
  expect(run.of("board")[0]!.board).toMatchObject({ kind: "mermaid" });
});

test("a picture that cannot be made becomes a sketch", async () => {
  const run = await lesson({}, { picture: "curve", drawings: ["not a chart", SKETCH] });
  expect(run.of("board")[0]!.board).toMatchObject({ kind: "sketch" });
});

test("asking to practise opens practice instead of answering", async () => {
  const run = await lesson(later, { kind: "practice" });
  expect(run.types()).toEqual(["heard", "practice"]);
  expect(run.to("/text-to-speech")).toHaveLength(0);
});

test("silence costs nothing beyond listening", async () => {
  const run = await lesson({}, { transcript: "  " });
  expect(run.events).toEqual([{ type: "error", code: "no_speech" }]);
  expect(run.calls).toHaveLength(1);
});

test("the voice carries on when the drawing fails", async () => {
  const run = await lesson({}, { fail: { draw: 500 } });
  expect(run.of("board")[0]!.board).toBeNull();
  expect(run.of("audio")).toHaveLength(2);
});

test("the words still show when one clip cannot be spoken", async () => {
  const run = await lesson({}, { fail: { "/text-to-speech": 400 } });
  expect(run.of("say")).toHaveLength(2);
  expect(run.of("audio").every((a) => a.mp3 === null)).toBe(true);
});

test("every call adds to the cost", async () => {
  const run = await lesson();
  const said = run.of("say").reduce((sum, s) => sum + s.text.length, 0);
  // Listening, speaking, one decision and one more for each sentence to point at, the tutor's words, the facts and two sketches.
  expect(run.client.rupees).toBeCloseTo((2 * 0.49) / 60 + (said * 2) / 1000 + (3 * 100 * 4 + 2 * (100 * 10 + 50 * 25) + 3 * (100 * 14 + 50 * 55)) / 1e6, 6);
});

const answered = { ...later, learner, clips: [{ wav: wav(3), seconds: 3 }] };

test("practice is marked, corrected and shown on the board", async () => {
  const run = listen({
    transcript: "RAG searches first and then the model writes the answer.",
    answer: "You left out the index. Say how the chunks are stored before the search begins.",
    scores: { correct: 4, complete: 2, clear: 3 },
    yes: (question) => question.includes("Search"),
  });
  await mark(answered, run.client, run.send);
  expect(run.of("marks")).toEqual([{ type: "marks", marks: { correct: 10, complete: 5, clear: 7.5, total: 7.6, covered: ["search"] } }]);
  expect(run.of("stronger")).toHaveLength(1);
  expect(run.to("/speech-to-text")[0]!.body).toMatchObject({ language_code: "en-IN", mode: "transcribe" });
  expect(run.to("/text-to-speech")[0]!.body.language_code).toBe("ta-IN");
});

test("how the answer sounded comes with the marks and never changes them", async () => {
  const words = "um, RAG searches first and then the model writes the answer.".split(" ").map((text, i) => ({ text, start: i * 0.5 + (i > 4 ? 4 : 0), end: i * 0.5 + 0.5 + (i > 4 ? 4 : 0) }));
  const run = listen({ transcript: "um, RAG searches first and then the model writes the answer.", scores: { correct: 4, complete: 2, clear: 3 }, yes: () => false, words });
  await mark(answered, run.client, run.send);
  expect(run.of("marks")).toMatchObject([{ marks: { total: 7.6, voice: { fillers: 1, pause: 4 } } }]);
});

const spoken = { transcript: "RAG searches first and then the model writes the answer.", yes: (question: string) => question.includes("Search") };

test("the advice is told what the board shows as missing", async () => {
  const run = listen(spoken);
  await mark(answered, run.client, run.send);
  const asked = run.to("/v2/chat/completions").map((c) => c.body.messages[1].content as string);
  const coach = asked.find((text) => text.includes("shown as missing"))!;
  expect(coach).toContain("shown with a tick: Search\n");
  expect(coach).toContain("shown as missing: Question; Answer\n");
  const stronger = asked.find((text) => text.startsWith("Question: "))!;
  expect(stronger.indexOf("The learner's answer")).toBeLessThan(stronger.indexOf("What they left out: Question; Answer\n"));
});

test("marks arrive even when the advice and the stronger answer fail", async () => {
  const run = listen({ ...spoken, fail: { "/v2/chat/completions": 400 } });
  await mark(answered, run.client, run.send);
  expect(run.types()).toEqual(["heard", "marks"]);
});

test("the advice still comes when marking fails, and the failure is reported", async () => {
  const run = listen(spoken);
  const fake = (async (url: string, init: RequestInit) => (String(init.body).includes("interview_question") ? new Response("no", { status: 400 }) : run.fake(url, init))) as typeof fetch;
  await expect(mark(answered, new Sarvam("k", fake), run.send)).rejects.toThrow("400");
  expect(run.of("marks")).toEqual([]);
  expect(run.of("say").length).toBeGreaterThan(0);
  expect(run.of("stronger")).toHaveLength(1);
});

test("when the parts cannot be checked, none is shown as left out", async () => {
  const run = listen(spoken);
  const fake = (async (url: string, init: RequestInit) => (String(init.body).includes("idea0") ? new Response("no", { status: 400 }) : run.fake(url, init))) as typeof fetch;
  await mark(answered, new Sarvam("k", fake), run.send);
  expect(run.of("marks")[0]!.marks.covered).toBeNull();
});

test("the tutor still teaches and draws when a question cannot be matched", async () => {
  const run = await lesson({}, { fail: { "/v2/embeddings": 400 } });
  expect(run.of("say").length).toBeGreaterThan(0);
  expect(run.of("board")).toHaveLength(1);
});

test("a voice call that hangs is let go and asked once more", async () => {
  const run = listen({});
  let tries = 0;
  const fake = (async (url: string, init: RequestInit) => {
    if (++tries > 1) return run.fake(url, init);
    throw new DOMException("too slow", "TimeoutError");
  }) as typeof fetch;
  expect(await new Sarvam("k", fake).speak("Hello.", "en-IN")).toBeTruthy();
  expect(tries).toBe(2);
});

test("in an interview the board appears only after the answer", async () => {
  const run = listen({ transcript: "It looks up the facts first and then answers." });
  await mark({ ...answered, topic: { id: "00-q02", question: "?", area: "" }, board: null }, run.client, run.send);
  expect(run.types().indexOf("board")).toBeGreaterThan(run.types().indexOf("heard"));
  expect(run.types().indexOf("board")).toBeLessThan(run.types().indexOf("marks"));
});

test("a few words are not an answer", async () => {
  const run = listen({ transcript: "um okay" });
  await mark(answered, run.client, run.send);
  expect(run.events).toEqual([{ type: "error", code: "no_speech" }]);
});

test("marks run from 0 to 10", () => {
  expect(marksFrom({ correct: 0, complete: 0, clear: 0 }, []).total).toBe(0);
  expect(marksFrom({ correct: 4, complete: 4, clear: 4 }, []).total).toBe(10);
  // A wrong answer stays low, however clearly it was said.
  expect(marksFrom({ correct: 0.6, complete: 3, clear: 4 }, []).total).toBe(2.5);
});

const none = { answers: 0, average: null, areas: [], recent: [] };

test("the interviewer asks about the resume, in English", async () => {
  const run = listen({ answer: "How did you keep the claims chatbot from making things up?" });
  await askNext({ learner: { ...learner, background: "Built a claims chatbot." }, source: "resume", asked: [], progress: none }, run.client, run.send);
  expect(run.of("topic")[0]).toMatchObject({ drawing: false, topic: { id: "", area: "Your experience" } });
  expect(run.to("/text-to-speech")[0]!.body.language_code).toBe("en-IN");
});

test("the interviewer asks about what the learner is preparing for", async () => {
  const run = listen({ exam: "Why does a heart attack cause pain in the arm?" });
  await askNext({ learner: { ...learner, goal: "Staff nurse exam" }, source: "goal", asked: [], progress: none }, run.client, run.send);
  expect(run.of("topic")[0]!.topic).toEqual({ id: "", question: "Why does a heart attack cause pain in the arm?", area: "Staff nurse exam" });
});

test("someone preparing for an AI job is asked from the written set", async () => {
  const run = listen({});
  await askNext({ learner: { ...learner, goal: "AI engineer" }, source: "goal", asked: [], progress: none }, run.client, run.send);
  expect(run.of("topic")[0]!.topic.id).toMatch(/^00-/);
});

test("the interviewer goes to the weakest subject and does not repeat itself", () => {
  const areas = [{ area: "Multimodal AI", answers: 2, average: 4 }, { area: "Must Know", answers: 2, average: 8 }];
  const first = pickQuestion({ source: "weak", asked: [], progress: { ...none, areas } }, () => 0);
  expect(first.area).toBe("Multimodal AI");
  const second = pickQuestion({ source: "weak", asked: [first], progress: { ...none, areas } }, () => 0);
  expect(second.id).not.toBe(first.id);
});

test("each part is checked with the whole drawing in view, and a full answer is told it is full", async () => {
  const run = listen({ ...spoken, yes: () => true });
  await mark(answered, new Sarvam("k", run.fake), run.send);
  const shapes = answered.board!.kind === "sketch" ? shapesOf(answered.board!.drawing) : [];
  expect(run.of("marks")[0]!.marks.covered).toEqual(shapes.map((s) => s.id));
  const check = run.calls.find((c) => c.body?.state?.all_parts_of_the_diagram)!.body;
  expect(check.state.all_parts_of_the_diagram).toEqual(shapes.map((s) => s.label.replaceAll("\n", " ")));
  expect(Object.keys(check.questions)).toHaveLength(shapes.length * 2);
  const coach = run.calls.map((c) => c.body?.messages?.[0]?.content ?? "").find((c) => c.startsWith("You coach"));
  expect(coach).toContain("They covered every part of the diagram.");
  expect(coach).not.toContain("the most important thing they left out");
});
