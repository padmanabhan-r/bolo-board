import { afterEach, expect, test, vi } from "vitest";
import { TRY, type LessonEvent, type Scene } from "../shared/lesson";
import sample from "../public/samples/real/en-IN/lesson.json";
import worker, { type Env } from "../worker/index";
import { bucket, database, sarvam, wav, type Script } from "./fakes";

const ORIGIN = "https://bolo.test";
const SAID = "A vaccine shows your immune system a harmless piece of the virus, so it can make antibodies.";
afterEach(() => void vi.unstubAllGlobals());

function app(settings: Partial<Env> = {}, script: Script = {}) {
  const service = sarvam({ transcript: SAID, yes: (q) => q.includes("Antibodies"), ...script });
  vi.stubGlobal("fetch", service.fake);
  const env: Env = { DB: database(), FILES: bucket() as unknown as R2Bucket, SARVAM_API_KEY: "sarvam-key", SESSION_SECRET: "secret", BUDGET_RUPEES: "400", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "hush", ...settings };
  const waiting: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
  const call = (path: string, init: RequestInit = {}) => worker.fetch(new Request(ORIGIN + path, init) as never, env, ctx);
  const answer = (ip = "1.1.1.1", seconds = 5, origin = ORIGIN) => {
    const body = new FormData();
    body.append("language", "hi-IN");
    body.append("audio", new Blob([wav(seconds)], { type: "audio/wav" }));
    return call("/api/try", { method: "POST", body, headers: { origin, "cf-connecting-ip": ip } });
  };
  const ask = (what: { text?: string; seconds?: number }, ip = "1.1.1.1", origin = ORIGIN) => {
    const body = new FormData();
    body.append("language", "hi-IN");
    if (what.text !== undefined) body.append("text", what.text);
    if (what.seconds) body.append("audio", new Blob([wav(what.seconds)], { type: "audio/wav" }));
    return call("/api/ask", { method: "POST", body, headers: { origin, "cf-connecting-ip": ip } });
  };
  const count = async (sql: string) => ((await env.DB.prepare(sql).first()) as { n: number }).n;
  const me = async (ip = "1.1.1.1") => (await (await call("/api/me", { headers: { "cf-connecting-ip": ip } })).json()) as { tryOpen: boolean; askOpen: boolean };
  return { service, answer, ask, count, me, settled: () => Promise.all(waiting) };
}
const events = async (res: Response) => (await res.text()).trim().split("\n").map((line) => JSON.parse(line) as LessonEvent);

test("the question is the one in the sample lesson, whose drawing is ready", () => {
  const topic = (sample as unknown as Scene[])[0]!.events.find((e) => e.type === "topic");
  expect(topic).toMatchObject({ topic: TRY });
});

test("someone signed out gets marks, their gaps and a stronger answer, and nothing they said is kept", async () => {
  const site = app();
  const all = await events(await site.answer());
  expect(all[0]).toEqual({ type: "heard", text: SAID });
  expect(all.map((e) => e.type)).toEqual(expect.arrayContaining(["board", "marks", "stronger", "say", "audio"]));
  expect(all.at(-1)).toEqual({ type: "done" });
  expect(all.find((e) => e.type === "marks")).toMatchObject({ marks: { covered: ["antibodies"] } });
  await site.settled();
  for (const table of ["people", "sessions", "exchanges", "missed"]) expect(await site.count(`SELECT COUNT(*) AS n FROM ${table}`)).toBe(0);
  // Only what it really cost is left on the books.
  const spent = await site.count("SELECT rupees AS n FROM spending");
  expect(spent).toBeGreaterThan(0);
  expect(spent).toBeLessThan(1);
});

test("one network gets five answers a day, and the page knows before it asks", async () => {
  const site = app();
  for (let i = 0; i < 5; i++) {
    expect((await site.me()).tryOpen).toBe(true);
    await events(await site.answer());
  }
  const before = site.service.calls.length;
  expect((await site.me()).tryOpen).toBe(false);
  expect((await site.answer()).status).toBe(429);
  expect(site.service.calls).toHaveLength(before);
  expect((await site.me("2.2.2.2")).tryOpen).toBe(true);
});

test("everyone together gets thirty a day", async () => {
  const site = app();
  for (let i = 0; i < 30; i++) await events(await site.answer(`10.0.0.${i}`));
  expect((await site.answer("10.0.1.1")).status).toBe(429);
  expect((await site.me("10.0.1.1")).tryOpen).toBe(false);
});

test("answers stop before the money for signed-in learners is touched", async () => {
  const site = app({ BUDGET_RUPEES: "2" });
  expect((await site.me()).tryOpen).toBe(false);
  expect((await site.answer()).status).toBe(429);
  expect(site.service.calls).toHaveLength(0);
});

test("a long recording and another site's page are refused before anything is counted", async () => {
  const site = app();
  expect((await site.answer("1.1.1.1", 40)).status).toBe(413);
  expect((await site.answer("1.1.1.1", 5, "https://evil.test")).status).toBe(400);
  expect(await site.count("SELECT COUNT(*) AS n FROM trials")).toBe(0);
  expect(site.service.calls).toHaveLength(0);
});

test("when marking fails, the money set aside comes back", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const site = app({}, { fail: { "/speech-to-text": 500 } });
  expect((await events(await site.answer())).map((e) => e.type)).toEqual(["error", "done"]);
  await site.settled();
  expect(await site.count("SELECT rupees AS n FROM spending")).toBe(0);
});

test("someone signed out can ask one of their own, spoken or typed, and none of it is kept", async () => {
  const site = app({}, { transcript: "What is RAG?" });
  for (const what of [{ seconds: 4 }, { text: "What is RAG?" }]) {
    const all = await events(await site.ask(what));
    expect(all.find((e) => e.type === "heard")).toEqual({ type: "heard", text: "What is RAG?" });
    expect(all.map((e) => e.type)).toEqual(expect.arrayContaining(["topic", "board", "say", "audio"]));
    expect(all.at(-1)).toEqual({ type: "done" });
    expect(all.some((e) => e.type === "session" || e.type === "minutes")).toBe(false);
  }
  await site.settled();
  for (const table of ["people", "sessions", "exchanges", "missed"]) expect(await site.count(`SELECT COUNT(*) AS n FROM ${table}`)).toBe(0);
  const spent = await site.count("SELECT rupees AS n FROM spending");
  expect(spent).toBeGreaterThan(0);
  expect(spent).toBeLessThan(4);
});

test("free questions have their own limits, apart from free answers", async () => {
  const site = app();
  for (let i = 0; i < 3; i++) await events(await site.ask({ text: "What is RAG?" }));
  expect(await site.me()).toMatchObject({ askOpen: false, tryOpen: true });
  const before = site.service.calls.length;
  expect((await site.ask({ text: "What is RAG?" })).status).toBe(429);
  expect(site.service.calls).toHaveLength(before);
  for (let i = 0; i < 12; i++) await events(await site.ask({ text: "What is RAG?" }, `10.0.0.${i}`));
  expect((await site.ask({ text: "What is RAG?" }, "10.0.1.1")).status).toBe(429);
  expect(await site.me("10.0.1.1")).toMatchObject({ askOpen: false, tryOpen: true });
});

test("a free question that is empty, too long or from another site is refused before it is counted", async () => {
  const site = app();
  expect((await site.ask({ text: "  " })).status).toBe(400);
  expect((await site.ask({ seconds: 40 })).status).toBe(413);
  expect((await site.ask({ text: "What is RAG?" }, "1.1.1.1", "https://evil.test")).status).toBe(400);
  expect(await site.count("SELECT COUNT(*) AS n FROM trials")).toBe(0);
  expect(site.service.calls).toHaveLength(0);
});
