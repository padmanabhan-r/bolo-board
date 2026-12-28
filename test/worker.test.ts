import { afterEach, expect, test, vi } from "vitest";
import { FREE_SECONDS, TRIAL_SECONDS, type LessonEvent } from "../shared/lesson";
import worker, { type Env } from "../worker/index";
import { bucket, database, sarvam, wav, type Script } from "./fakes";

const ORIGIN = "https://bolo.test";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function app(settings: Partial<Env> = {}) {
  const files = bucket();
  const ASSETS = { fetch: async (request: Request) => new Response(new URL(request.url).pathname === "/" ? "the app" : "a file", { headers: { "content-type": "text/html" } }) } as unknown as Fetcher;
  const env: Env = { ASSETS, DB: database(), FILES: files as unknown as R2Bucket, SARVAM_API_KEY: "sarvam-key", SESSION_SECRET: "secret", BUDGET_RUPEES: "100", INVITE_CODE: "neem-kite-1234", ...settings };
  const waiting: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
  const call = (path: string, init: RequestInit = {}) =>
    worker.fetch(new Request(ORIGIN + path, { ...init, headers: { ...(init.method && init.method !== "GET" ? { origin: ORIGIN } : {}), ...init.headers } }) as never, env, ctx);
  const enter = async (code = "neem-kite-1234") => {
    const res = await call("/api/invite", { method: "POST", body: JSON.stringify({ code }) });
    return { res, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
  };
  /** Signs in and agrees to the privacy note. */
  const join = async () => {
    const { cookie } = await enter();
    await call("/api/me", { method: "PUT", headers: { cookie }, body: JSON.stringify({ language: "ta-IN", goal: "AI engineer", agreed: true }) });
    return cookie;
  };
  const get = async (cookie: string, path: string) => (await call(path, { headers: { cookie } })).json() as Promise<any>;
  const turn = (cookie: string, fields: Record<string, string | Blob> = {}, path = "/api/turn") => {
    const body = new FormData();
    for (const [k, v] of Object.entries({ language: "ta-IN", ...fields })) body.append(k, v);
    return call(path, { method: "POST", body, headers: { cookie } });
  };
  return { env, files, call, enter, join, get, turn, settled: () => Promise.all(waiting) };
}
const clip = (seconds: number, rate?: number) => new Blob([wav(seconds, rate)], { type: "audio/wav" });
const events = async (res: Response) => (await res.text()).trim().split("\n").map((line) => JSON.parse(line) as LessonEvent);
const useSarvam = (script?: Script) => {
  const service = sarvam(script);
  vi.stubGlobal("fetch", service.fake);
  return service;
};

test("the health check answers", async () => {
  expect(await (await app().call("/api/health")).json()).toEqual({ ok: true });
});

test("an unknown address is a 404, not a page", async () => {
  const { join, call } = app();
  expect((await call("/api/nothing", { headers: { cookie: await join() } })).status).toBe(404);
});

test("a signed-out visitor cannot start a lesson, and nothing is spent", async () => {
  const service = useSarvam();
  expect((await app().turn("", { audio: clip(1) })).status).toBe(401);
  expect(service.calls).toHaveLength(0);
});

test("another site cannot use someone's session", async () => {
  const { call, enter } = app();
  const { cookie } = await enter();
  expect((await call("/api/me", { method: "DELETE", headers: { cookie, origin: "https://evil.test" } })).status).toBe(400);
});

test("the invite code lets someone in with 15 minutes", async () => {
  const { call, enter } = app();
  expect((await enter("wrong")).res.status).toBe(403);
  const { cookie } = await enter(" NEEM-kite-1234 ");
  expect(await (await call("/api/me", { headers: { cookie } })).json()).toMatchObject({ signedIn: true, secondsLeft: FREE_SECONDS, open: true });
});

const tryIt = (call: ReturnType<typeof app>["call"], ip: string) => call("/api/trial", { method: "POST", headers: { "cf-connecting-ip": ip } });

test("anyone can try it for five minutes, a few times a day", async () => {
  const { call } = app();
  const first = await tryIt(call, "1.1.1.1");
  const cookie = first.headers.get("set-cookie")!.split(";")[0]!;
  expect(await (await call("/api/me", { headers: { cookie } })).json()).toMatchObject({ signedIn: true, agreed: false, secondsLeft: TRIAL_SECONDS });
  await tryIt(call, "1.1.1.1");
  const third = await tryIt(call, "1.1.1.1");
  expect(third.status).toBe(200);
  // Two people on one network never share an account.
  expect(third.headers.get("set-cookie")).not.toBe(first.headers.get("set-cookie"));
  expect((await tryIt(call, "1.1.1.1")).status).toBe(429);
  expect((await tryIt(call, "2.2.2.2")).status).toBe(200);
});

test("free tries stop for the day, and before the budget is gone", async () => {
  const { call } = app();
  for (let i = 0; i < 20; i++) expect((await tryIt(call, `10.0.0.${i}`)).status).toBe(200);
  expect((await tryIt(call, "10.0.1.1")).status).toBe(429);
  expect((await tryIt(app({ BUDGET_RUPEES: "0" }).call, "1.1.1.1")).status).toBe(429);
});

test("guessing the invite code is stopped", async () => {
  const { enter } = app();
  for (let i = 0; i < 20; i++) await enter(`guess-${i}`);
  expect((await enter()).res.status).toBe(503);
});

test("a changed cookie is refused", async () => {
  const { call, enter } = app();
  const { cookie } = await enter();
  const forged = cookie.replace(/=.{4}/, "=0000");
  expect(await (await call("/api/me", { headers: { cookie: forged } })).json()).toMatchObject({ signedIn: false });
});

test("a turn streams the lesson and takes only the time used", async () => {
  useSarvam();
  const { join, turn, call } = app();
  const cookie = await join();
  const all = await events(await turn(cookie, { audio: clip(4) }));
  expect(all.at(-1)).toEqual({ type: "done" });
  const left = (all.find((e) => e.type === "minutes") as { secondsLeft: number }).secondsLeft;
  expect(left).toBeLessThan(FREE_SECONDS - 3.9);
  expect(left).toBeGreaterThan(FREE_SECONDS - 6);
  expect(await (await call("/api/me", { headers: { cookie } })).json()).toMatchObject({ secondsLeft: left });
});

test("the Sarvam key never reaches the page", async () => {
  useSarvam({ fail: { "/v2/systemone": 500 } });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { join, turn } = app();
  const text = await (await turn(await join(), { audio: clip(1) })).text();
  expect(text).toContain('"failed"');
  expect(text).not.toContain("sarvam-key");
});

test("lessons stop when the minutes are used up", async () => {
  useSarvam();
  const { env, join, turn } = app();
  const cookie = await join();
  await env.DB.prepare("UPDATE people SET seconds_used = ?").bind(FREE_SECONDS - 5).run();
  expect((await turn(cookie, { audio: clip(1) })).status).toBe(402);
});

const GOOGLE = { GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "hidden" };
/** Goes to Google and back, as this email address. */
async function throughGoogle({ call }: ReturnType<typeof app>, email: string) {
  const out = await call("/api/auth/google");
  const state = new URL(out.headers.get("location")!).searchParams.get("state");
  const claims = { iss: "https://accounts.google.com", aud: "client", sub: crypto.randomUUID(), exp: Date.now() / 1000 + 60, email, email_verified: true };
  vi.stubGlobal("fetch", async () => Response.json({ id_token: `x.${btoa(JSON.stringify(claims))}.y` }));
  const back = await call(`/api/auth/callback?code=abc&state=${state}`, { headers: { cookie: out.headers.get("set-cookie")!.split(";")[0]! } });
  return back.headers.get("set-cookie")!.split(";")[0]!;
}

test("an email address has 15 minutes in all, even after its account is deleted", async () => {
  const site = app(GOOGLE);
  const cookie = await throughGoogle(site, "asha@example.com");
  expect(await site.get(cookie, "/api/me")).toMatchObject({ signedIn: true, secondsLeft: 900 });
  await site.env.DB.prepare("UPDATE people SET seconds_used = 890").run();
  await site.call("/api/me", { method: "DELETE", headers: { cookie } });
  expect(await site.get(await throughGoogle(site, "Asha@Example.com"), "/api/me")).toMatchObject({ signedIn: true, secondsLeft: 10 });
  expect(await site.get(await throughGoogle(site, "ravi@example.com"), "/api/me")).toMatchObject({ secondsLeft: 900 });
});

test("with sign-in on, a code is not asked for and does nothing", async () => {
  const site = app(GOOGLE);
  expect((await site.enter()).res.status).toBe(400);
  expect((await tryIt(site.call, "1.1.1.1")).status).toBe(401);
  expect(await site.get(await throughGoogle(site, "asha@example.com"), "/api/me")).toMatchObject({ invite: false, dubLeft: 20 });
});

test("the voice stops when the minutes do, and the words still arrive", async () => {
  const service = useSarvam();
  const { env, join, turn } = app();
  const cookie = await join();
  await env.DB.prepare("UPDATE people SET seconds_used = ?").bind(FREE_SECONDS - 16).run();
  const all = await events(await turn(cookie, { audio: clip(16) }));
  expect(all.filter((e) => e.type === "say").length).toBeGreaterThan(1);
  expect(service.to("/text-to-speech")).toHaveLength(0);
  expect(all).toContainEqual({ type: "minutes", secondsLeft: 0 });
});

test("two tabs cannot spend the same last minutes", async () => {
  const { fake } = sarvam();
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => released.then(() => fake(...args)));
  const { env, join, turn } = app();
  const cookie = await join();
  await env.DB.prepare("UPDATE people SET seconds_used = ?").bind(FREE_SECONDS - 60).run();
  // The first lesson is still running when the second tab asks.
  const first = await turn(cookie, { audio: clip(1) });
  expect([first.status, (await turn(cookie, { audio: clip(1) })).status]).toEqual([200, 402]);
  release();
  expect((await events(first)).at(-1)).toEqual({ type: "done" });
});

test("lessons stop for everyone when the budget is spent", async () => {
  useSarvam();
  const { env, join, turn, call } = app({ BUDGET_RUPEES: "3" });
  const cookie = await join();
  expect((await turn(cookie, { audio: clip(1) })).status).toBe(503);
  await env.DB.prepare("UPDATE spending SET rupees = 3").run();
  expect(await (await call("/api/me")).json()).toMatchObject({ open: false });
});

test("when Sarvam is out of credit the page is told it is busy", async () => {
  useSarvam({ fail: { "/speech-to-text": 402 } });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { join, turn } = app();
  const all = await events(await turn(await join(), { audio: clip(1) }));
  expect(all).toContainEqual({ type: "error", code: "busy" });
  expect(all).toContainEqual({ type: "minutes", secondsLeft: FREE_SECONDS });
});

test.each([
  ["a language we do not teach in", { language: "fr-FR", text: "hi" }, 400],
  ["nothing said", {}, 400],
  ["a recording that is too long", { audio: clip(31) }, 413],
  ["a recording in another format", { audio: clip(1, 44_100) }, 400],
  ["a file that is not a recording", { audio: new Blob(["hello"]) }, 400],
  ["someone else's session", { text: "hi", session: "3f0c8a52-0000-4000-8000-000000000000" }, 404],
])("%s is refused before it costs anything", async (_name, fields, status) => {
  const service = useSarvam();
  const { join, turn } = app();
  expect((await turn(await join(), fields as Record<string, string>)).status).toBe(status);
  expect(service.calls).toHaveLength(0);
});

test("nothing is recorded before the learner agrees", async () => {
  const service = useSarvam();
  const { enter, turn } = app();
  expect((await turn((await enter()).cookie, { audio: clip(1) })).status).toBe(400);
  expect(service.calls).toHaveLength(0);
});

test("a session is saved and can be opened again", async () => {
  useSarvam();
  const { join, turn, get, call, settled } = app();
  const cookie = await join();
  const first = await events(await turn(cookie, { audio: clip(2) }));
  const { id } = first[0] as { id: string };
  await events(await turn(cookie, { text: "Why?", session: id }));
  await settled();
  expect(await get(cookie, "/api/sessions")).toMatchObject([{ id, title: "What is RAG?", mode: "study", language: "ta-IN" }]);
  const saved = await get(cookie, `/api/sessions/${id}`);
  expect(saved.exchanges).toHaveLength(2);
  expect(saved.exchanges[0]).toMatchObject({ heard: "What is RAG?", board: { kind: "sketch" }, topic: { question: "What is RAG?" } });
  expect((await call(`/api/sessions/${id}`, { method: "DELETE", headers: { cookie } })).status).toBe(200);
  expect(await get(cookie, "/api/sessions")).toEqual([]);
});

test("nobody can open or delete someone else's session", async () => {
  useSarvam();
  const { join, turn, call, get } = app();
  const mine = await join();
  const theirs = await join();
  const { id } = (await events(await turn(mine, { audio: clip(2) })))[0] as { id: string };
  expect((await call(`/api/sessions/${id}`, { headers: { cookie: theirs } })).status).toBe(404);
  expect((await call(`/api/sessions/${id}`, { method: "DELETE", headers: { cookie: theirs } })).status).toBe(404);
  expect(await get(mine, "/api/sessions")).toHaveLength(1);
});

test("the tutor remembers what was said earlier in the session", async () => {
  const service = useSarvam();
  const { join, turn, settled } = app();
  const cookie = await join();
  const { id } = (await events(await turn(cookie, { audio: clip(2) })))[0] as { id: string };
  await settled();
  await events(await turn(cookie, { text: "Why is that slow?", session: id }));
  const messages = service.to("/v2/chat/completions").findLast((c) => c.body.stream)!.body.messages;
  expect(messages.map((m: { role: string }) => m.role)).toEqual(["system", "user", "assistant", "user"]);
});

test("after a follow-up that moved on, practice is marked against the new question and its drawing", async () => {
  const script: Script = {};
  const service = useSarvam(script);
  const { join, turn, get, settled } = app();
  const cookie = await join();
  const { id } = (await events(await turn(cookie, { text: "How does photosynthesis work?" })))[0] as { id: string };
  await settled();
  Object.assign(script, { kind: "follow_up", place: "off_it", answer: "Water climbs through the xylem. Leaves pull it up.", drawings: ["title Water in a tree\nbox xylem 40 200 140 60 data | Xylem\nbox leaf 300 200 140 60 data | Leaf\nbox root 560 200 140 60 data | Root\narrow xylem -> leaf"] });
  await events(await turn(cookie, { text: "How does water reach the leaves?", session: id }));
  await settled();
  Object.assign(script, { transcript: "Water climbs up through the xylem to the leaf.", yes: (q: string) => q.includes("Xylem") });
  const marked = await events(await turn(cookie, { audio: clip(3), session: id }, "/api/practice"));
  await settled();
  expect(marked.find((e) => e.type === "marks")).toMatchObject({ marks: { covered: ["xylem"] } });
  const asked = service.to("/v2/systemone").find((c) => c.body.state.interview_question)!.body.state;
  expect(asked).toMatchObject({ interview_question: "How does water reach the leaves?", reference: "Water climbs through the xylem. Leaves pull it up." });
  const { exchanges } = await get(cookie, `/api/sessions/${id}`);
  expect(exchanges.map((e: any) => e.topic?.question)).toEqual(["How does photosynthesis work?", "How does water reach the leaves?", "How does water reach the leaves?"]);
});

test("an interview question, the answer in two pieces, and the marks", async () => {
  const service = useSarvam({ transcript: "It searches the index and then writes the answer.", scores: { correct: 3, complete: 3, clear: 3 } });
  const { join, call, turn, get, settled } = app();
  const cookie = await join();
  const asked = await events(await turn(cookie, { language: "hi-IN" }, "/api/question"));
  const { id } = asked[0] as { id: string };
  expect(asked.find((e) => e.type === "topic")).toMatchObject({ drawing: false });
  await settled();
  const body = new FormData();
  body.append("language", "hi-IN");
  body.append("session", id);
  body.append("audio", clip(20));
  body.append("audio", clip(12));
  const all = await events(await call("/api/practice", { method: "POST", body, headers: { cookie } }));
  expect(all.find((e) => e.type === "marks")).toMatchObject({ marks: { total: 7.5 } });
  expect(service.to("/speech-to-text")).toHaveLength(2);
  await settled();
  expect(await get(cookie, "/api/progress")).toMatchObject({ answers: 1, average: 7.5, areas: [{ area: "Must Know" }] });
  expect(await get(cookie, "/api/sessions")).toMatchObject([{ mode: "interview", score: 7.5 }]);
});

test("there is nothing to practise before a question", async () => {
  const { join, turn } = app();
  expect((await turn(await join(), { audio: clip(2) }, "/api/practice")).status).toBe(400);
});

const LATER = 24 * 60 * 60_000;
/** Asks a question and leaves two of its three parts out. */
async function leftOut({ turn, settled }: ReturnType<typeof app>, cookie: string) {
  const { id } = (await events(await turn(cookie, { text: "What is RAG?" })))[0] as { id: string };
  await settled();
  await events(await turn(cookie, { audio: clip(3), session: id }, "/api/practice"));
  await settled();
  return id;
}

test("parts an answer left out come back the next day, and go once a later answer covers them", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const script: Script = { transcript: "You ask it something and it finds the right pieces.", yes: (q) => q.includes('"Question"') };
  useSarvam(script);
  const site = app();
  const cookie = await site.join();
  await leftOut(site, cookie);
  const [first] = (await site.get(cookie, "/api/progress")).comebacks;
  expect(first).toMatchObject({ question: "What is RAG?", parts: ["Search", "Answer"] });
  expect(first.dueAt).toBeGreaterThan(Date.now() + LATER / 2);
  expect(first.dueAt).toBeLessThanOrEqual(Date.now() + LATER);

  const comeBack = async () => {
    vi.setSystemTime(Date.now() + 8 * LATER);
    const asked = await events(await site.turn(cookie, { again: first.id }, "/api/question"));
    await site.settled();
    expect(asked.find((e) => e.type === "topic")).toMatchObject({ topic: { question: "What is RAG?" }, drawing: false });
    const marked = await events(await site.turn(cookie, { audio: clip(3), session: (asked[0] as { id: string }).id }, "/api/practice"));
    await site.settled();
    // The same drawing is checked again, so its parts keep their names.
    expect(marked.find((e) => e.type === "board")).toMatchObject({ board: { kind: "sketch", drawing: { title: "RAG: answer from your own data" } } });
    return (await site.get(cookie, "/api/progress")).comebacks;
  };
  script.yes = (q) => q.includes('"Search"');
  // One part covered. What was covered before is not asked for again, and the rest waits longer.
  const [second] = await comeBack();
  expect(second).toMatchObject({ id: first.id, parts: ["Answer"] });
  expect(second.dueAt).toBeGreaterThan(Date.now() + 2 * LATER);
  script.yes = (q) => q.includes('"Answer"');
  expect(await comeBack()).toEqual([]);
});

test("nobody can be asked someone else's missed parts, and deleting removes them", async () => {
  const service = useSarvam({ transcript: "You ask it something and it finds the right pieces." });
  const site = app();
  const [mine, theirs] = [await site.join(), await site.join()];
  const session = await leftOut(site, mine);
  const [{ id }] = (await site.get(mine, "/api/progress")).comebacks;
  const before = service.calls.length;
  expect((await site.turn(theirs, { again: id }, "/api/question")).status).toBe(404);
  expect(service.calls).toHaveLength(before);
  expect((await site.get(theirs, "/api/progress")).comebacks).toEqual([]);
  await site.call(`/api/sessions/${session}`, { method: "DELETE", headers: { cookie: mine } });
  expect((await site.get(mine, "/api/progress")).comebacks).toEqual([]);
});

const upload = (cookie: string, name: string, kind = "notes") => {
  const body = new FormData();
  body.append("kind", kind);
  body.append("file", new File(["Chunk by heading, then embed each chunk with its title."], name));
  return { method: "POST", body, headers: { cookie } };
};

test("a resume is read, summed up and searched, and a new one takes its place", async () => {
  vi.useFakeTimers();
  const service = useSarvam({ pages: ["Built a claims chatbot at an insurer.", "Led search for two years."], answer: "They built a claims chatbot.", yes: () => true });
  const { files, join, call, get, turn, settled } = app();
  const cookie = await join();
  expect((await call("/api/files", upload(cookie, "resume.pdf", "resume"))).status).toBe(200);
  await vi.runAllTimersAsync();
  await settled();
  vi.useRealTimers();
  expect(await get(cookie, "/api/files")).toMatchObject([{ name: "resume.pdf", kind: "resume", status: "ready", pages: 2 }]);
  expect(await events(await turn(cookie, { text: "Tell me about RAG" }))).toContainEqual({ type: "sources", names: ["resume.pdf"] });
  expect(service.to("/v2/chat/completions").findLast((c) => c.body.stream)!.body.messages[0].content).toContain("They built a claims chatbot.");
  await call("/api/files", upload(cookie, "resume-2.txt", "resume"));
  expect((await get(cookie, "/api/files")).map((f: { name: string }) => f.name)).toEqual(["resume-2.txt"]);
  expect(files.kept.size).toBe(1);
});

test("text files are ready at once, other kinds are refused, and five is the most", async () => {
  useSarvam();
  const { join, call } = app();
  const cookie = await join();
  expect(await (await call("/api/files", upload(cookie, "notes.md"))).json()).toMatchObject([{ status: "ready" }]);
  expect((await call("/api/files", upload(cookie, "virus.exe"))).status).toBe(415);
  for (let i = 0; i < 4; i++) await call("/api/files", upload(cookie, `more-${i}.txt`));
  expect((await call("/api/files", upload(cookie, "sixth.txt"))).status).toBe(409);
});

test("deleting an account removes the words, the files and the name, but not the minutes used", async () => {
  useSarvam({ transcript: "You ask it something and it finds the right pieces." });
  const site = app();
  const { env, files, join, call, turn } = site;
  const cookie = await join();
  await events(await turn(cookie, { audio: clip(2) }));
  await call("/api/files", upload(cookie, "notes.md"));
  await leftOut(site, cookie);
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM missed").first()).toEqual({ n: 1 });
  await env.DB.prepare("UPDATE people SET name = 'Asha', email = 'asha@example.com'").run();
  const res = await call("/api/me", { method: "DELETE", headers: { cookie } });
  expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  for (const table of ["sessions", "exchanges", "files", "passages", "missed"]) expect(await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first()).toEqual({ n: 0 });
  expect(files.kept.size).toBe(0);
  const person = await env.DB.prepare("SELECT name, email, seconds_used FROM people").first<{ seconds_used: number }>();
  expect(person).toMatchObject({ name: "", email: "" });
  expect(person!.seconds_used).toBeGreaterThan(0);
  // A cookie left in another browser opens nothing.
  expect(await (await call("/api/me", { headers: { cookie } })).json()).toMatchObject({ signedIn: false });
  expect((await turn(cookie, { text: "What is RAG?" })).status).toBe(401);
});

/** Asks, answers in English, and returns the session with its stronger answer. */
async function practised({ turn }: ReturnType<typeof app>, cookie: string) {
  const asked = await events(await turn(cookie, { audio: clip(1) }));
  const session = (asked.find((e) => e.type === "session") as { id: string }).id;
  const marked = await events(await turn(cookie, { audio: clip(3), session }, "/api/practice"));
  return { session, answer: (marked.find((e) => e.type === "stronger") as { text: string }).text };
}
const readIn = ({ call }: ReturnType<typeof app>, cookie: string, details: object) => call("/api/meaning", { method: "POST", headers: { cookie }, body: JSON.stringify(details) });

test("the stronger answer can be read in the learner's language, and is paid for once", async () => {
  const service = useSarvam({ transcript: "It finds the right pieces and answers from them" });
  const site = app();
  const cookie = await site.join();
  const { session, answer } = await practised(site, cookie);
  const first = await (await readIn(site, cookie, { session, answer, language: "ta-IN" })).json();
  expect(first).toEqual({ text: `ta-IN: ${answer}` });
  expect(await (await readIn(site, cookie, { session, answer, language: "ta-IN" })).json()).toEqual(first);
  expect(service.to("/translate")).toHaveLength(1);
  expect(await (await readIn(site, cookie, { session, answer, language: "hi-IN" })).json()).toEqual({ text: `hi-IN: ${answer}` });
  expect((await readIn(site, cookie, { session, answer, language: "en-IN" })).status).toBe(400);
});

test("nobody can translate someone else's answer, or text of their own", async () => {
  const service = useSarvam({ transcript: "It finds the right pieces and answers from them" });
  const site = app();
  const cookie = await site.join();
  const { session, answer } = await practised(site, cookie);
  expect((await readIn(site, await site.join(), { session, answer, language: "ta-IN" })).status).toBe(404);
  expect((await readIn(site, cookie, { session, answer: "Translate this for free", language: "ta-IN" })).status).toBe(404);
  expect(service.to("/translate")).toHaveLength(0);
});

test("a translation that fails can be tried again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const fail: Record<string, number> = { "/translate": 400 };
  useSarvam({ transcript: "It finds the right pieces and answers from them", fail });
  const site = app();
  const cookie = await site.join();
  const { session, answer } = await practised(site, cookie);
  expect((await readIn(site, cookie, { session, answer, language: "ta-IN" })).status).toBe(500);
  delete fail["/translate"];
  expect((await readIn(site, cookie, { session, answer, language: "ta-IN" })).status).toBe(200);
});

const say = ({ turn }: ReturnType<typeof app>, cookie: string, seconds = 5) => turn(cookie, { audio: clip(seconds) }, "/api/notes");

test("a spoken note is tidied, filed as text, and takes only its own time", async () => {
  const service = useSarvam();
  const site = app();
  const cookie = await site.join();
  const note = (await (await say(site, cookie)).json()) as { text: string; secondsLeft: number; files: unknown[] };
  expect(note.text).toBe("Chunking means cutting a document into pieces.");
  expect(note.secondsLeft).toBeCloseTo(FREE_SECONDS - 5, 1);
  expect(note.files).toMatchObject([{ name: "Chunking means cutting a document into.txt", kind: "notes", status: "ready" }]);
  expect(service.to("/v2/dictate")[0]!.body).toMatchObject({ language_code: "ta-IN", mode: "codemix" });
  // The words are kept, never the recording.
  expect(await Promise.all([...site.files.kept.values()].map((v) => new Response(v as ReadableStream).text()))).toEqual([note.text]);
});

test("a silent note saves nothing, and a full shelf costs nothing", async () => {
  const silent = useSarvam({ note: "" });
  const site = app();
  const cookie = await site.join();
  expect((await say(site, cookie)).status).toBe(422);
  expect(await site.get(cookie, "/api/files")).toEqual([]);
  expect(silent.to("/v2/dictate")).toHaveLength(1);
  const service = useSarvam();
  for (let i = 0; i < 5; i++) expect((await say(site, cookie, 1)).status).toBe(200);
  expect((await say(site, cookie, 1)).status).toBe(409);
  expect(service.to("/v2/dictate")).toHaveLength(5);
});

test("a note needs the privacy note agreed to first", async () => {
  const service = useSarvam();
  const site = app();
  const { cookie } = await site.enter();
  expect((await say(site, cookie)).status).toBe(400);
  expect(service.calls).toHaveLength(0);
});

const withAgent = (settings: Partial<Env> = {}) => app({ SARVAM_VOICE_AGENTS_API_KEY: "voice-key", VOICE_AGENT: "org/space/agent", ...settings });
const TALK = [
  { who: "interviewer", text: "Tell me about a system you built." },
  { who: "you", text: "I built a search tool for support tickets, and it cut the time to find an answer by half." },
];
function calls(site: ReturnType<typeof app>, cookie: string) {
  const post = (path: string, body: object) => site.call(path, { method: "POST", headers: { cookie }, body: JSON.stringify(body) });
  return {
    book: (recorded: unknown = true) => post("/api/live", { recorded }),
    connect: (id: string) => site.call(`/api/live/${id}/orgs/ours/workspaces/ours/apps/interviewer/url?interaction_type=call`, { headers: { cookie } }),
    end: (id: string, lines: unknown = TALK) => post(`/api/live/${id}/end`, { lines }),
  };
}
const idOf = async (res: Response) => ((await res.json()) as { id: string }).id;

test("a live interview is settled by the server's clock and saved with its feedback", async () => {
  const service = useSarvam({ answer: "You gave a clear result. Say how you measured it." });
  const site = withAgent();
  const cookie = await site.join();
  const { book, connect, end } = calls(site, cookie);
  const id = await idOf(await book());
  const now = vi.spyOn(Date, "now");
  const from = 1_800_000_000_000;
  now.mockReturnValue(from);
  site.env.DB.prepare("UPDATE calls SET made_at = ?").bind(from).run();
  const address = await connect(id);
  expect(await address.clone().json()).toEqual({ url: "wss://call.test/once", reference_id: "ref-1" });
  expect(await address.text()).not.toContain("voice-key");
  // The address works once.
  expect((await connect(id)).status).toBe(404);
  now.mockReturnValue(from + 90_000);
  const ended = (await (await end(id)).json()) as { saved: boolean; secondsLeft: number };
  now.mockRestore();
  expect(ended).toEqual({ saved: true, secondsLeft: FREE_SECONDS - 90 });
  expect((await end(id)).status).toBe(404);
  const { exchanges } = (await site.get(cookie, `/api/sessions/${id}`)) as { exchanges: { kind: string; heard: string; said: string }[] };
  expect(exchanges).toMatchObject([{ kind: "call", said: "You gave a clear result. Say how you measured it." }]);
  expect(JSON.parse(exchanges[0]!.heard)).toEqual(TALK);
  expect(service.to("/v2/chat/completions")).toHaveLength(2);
  const spent = await site.env.DB.prepare("SELECT rupees FROM spending").first<{ rupees: number }>();
  // Two started minutes at Rs 3.50, and a little for the feedback.
  expect(spent!.rupees).toBeGreaterThan(7);
  expect(spent!.rupees).toBeLessThan(7.1);
});

test("a live interview is kept even when its feedback cannot be written", async () => {
  useSarvam({ fail: { "/v2/chat/completions": 400 } });
  const site = withAgent();
  const cookie = await site.join();
  const { book, connect, end } = calls(site, cookie);
  const id = await idOf(await book());
  await connect(id);
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(await (await end(id)).json()).toMatchObject({ saved: true });
  const { exchanges } = (await site.get(cookie, `/api/sessions/${id}`)) as { exchanges: { heard: string; said: string }[] };
  expect(exchanges).toMatchObject([{ said: "" }]);
  expect(JSON.parse(exchanges[0]!.heard)).toEqual(TALK);
});

const agree = async (site: ReturnType<typeof app>, cookie: string) => {
  await site.call("/api/me", { method: "PUT", headers: { cookie }, body: JSON.stringify({ language: "ta-IN", goal: "", agreed: true }) });
  return cookie;
};

test("anyone signed in can have a live interview, once they agree to the recording and it is switched on", async () => {
  const site = withAgent(GOOGLE);
  const cookie = await agree(site, await throughGoogle(site, "asha@example.com"));
  expect(await site.get(cookie, "/api/me")).toMatchObject({ live: "ready" });
  expect((await calls(site, cookie).book(false)).status).toBe(400);
  expect((await calls(site, cookie).book()).status).toBe(200);
  const off = app();
  const other = await off.join();
  expect(await off.get(other, "/api/me")).toMatchObject({ live: null });
  expect((await calls(off, other).book()).status).toBe(400);
});

test("two live interviews a day each and eight for everyone, even when accounts are deleted", async () => {
  useSarvam();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.UTC(2026, 11, 27, 9));
  const site = withAgent({ BUDGET_RUPEES: "1000" });
  const call = async (cookie: string) => {
    const { book, connect, end } = calls(site, cookie);
    const res = await book();
    if (res.status !== 200) return res.status;
    const id = await idOf(res);
    await connect(id);
    await end(id);
    return 200;
  };
  const cookie = await site.join();
  expect([await call(cookie), await call(cookie), await call(cookie)]).toEqual([200, 200, 429]);
  expect(await site.get(cookie, "/api/me")).toMatchObject({ live: "full" });
  await site.call("/api/me", { method: "DELETE", headers: { cookie } });
  for (let i = 0; i < 6; i++) expect(await call(await site.join())).toBe(200);
  const late = await site.join();
  expect(await call(late)).toBe(429);
  vi.setSystemTime(Date.UTC(2026, 11, 28, 0, 1));
  expect(await site.get(late, "/api/me")).toMatchObject({ live: "ready" });
  expect(await call(late)).toBe(200);
});

test("live interviews and dubbing stop at three quarters of the budget, so lessons keep going", async () => {
  useSarvam();
  const site = withAgent();
  const cookie = await site.join();
  await site.env.DB.prepare("UPDATE spending SET rupees = 74").run();
  expect(await site.get(cookie, "/api/me")).toMatchObject({ live: "full", dubLeft: 1, open: true });
  expect((await calls(site, cookie).book()).status).toBe(429);
  expect((await addClip(site, cookie)).status).toBe(503);
  expect((await site.turn(cookie, { audio: clip(1) })).status).toBe(200);
});

test("a call that never opened costs nothing, and someone else cannot use or end it", async () => {
  useSarvam();
  const site = withAgent();
  const cookie = await site.join();
  const id = await idOf(await calls(site, cookie).book());
  const stranger = calls(site, await site.join());
  expect((await stranger.connect(id)).status).toBe(404);
  expect((await stranger.end(id)).status).toBe(404);
  expect(await (await calls(site, cookie).end(id)).json()).toEqual({ saved: false, secondsLeft: FREE_SECONDS });
  expect(await site.env.DB.prepare("SELECT rupees FROM spending").first()).toEqual({ rupees: 0 });
});

test("the fifth caller at once waits, and pays nothing", async () => {
  const site = withAgent({ BUDGET_RUPEES: "400" });
  for (let i = 0; i < 4; i++) expect((await calls(site, await site.join()).book()).status).toBe(200);
  const fifth = await site.join();
  expect((await calls(site, fifth).book()).status).toBe(503);
  expect(await site.get(fifth, "/api/me")).toMatchObject({ secondsLeft: FREE_SECONDS });
});

const addClip = (site: ReturnType<typeof app>, cookie: string, seconds = 20) => site.turn(cookie, { audio: clip(seconds), name: "Lecture 4" }, "/api/clips");
const spentBy = async (site: ReturnType<typeof app>) => (await site.env.DB.prepare("SELECT rupees FROM spending").first<{ rupees: number }>())!.rupees;

test("a lecture clip comes back in the learner's language, plays in parts, and joins their notes", async () => {
  const service = useSarvam();
  const site = app();
  const cookie = await site.join();
  const [made] = (await (await addClip(site, cookie)).json()) as any[];
  expect(made).toMatchObject({ name: "Lecture 4", language: "ta-IN", seconds: 20, status: "ready", words: "ஒரு குறியீடு பக்கத்தைக் காட்டும்." });
  const job = service.calls.find((c) => c.path === "/dubbing/jobs")!.body;
  expect(job).toMatchObject({ target_langs: ["ta-IN"], voice_cloning: false });
  expect(await spentBy(site)).toBeCloseTo((20 * 40) / 60, 1);
  expect(await site.get(cookie, "/api/files")).toMatchObject([{ name: "Lecture 4 (Tamil).txt", kind: "notes", status: "ready" }]);
  const part = await site.call(`/api/clips/${made.id}`, { headers: { cookie, range: "bytes=4-8" } });
  expect([part.status, part.headers.get("content-range"), await part.text()]).toEqual([206, "bytes 4-8/9", "sound"]);
  const stranger = await site.join();
  expect((await site.call(`/api/clips/${made.id}`, { headers: { cookie: stranger } })).status).toBe(404);
});

test("twenty seconds of dubbing each and eighty a day for everyone, and deleting gives none back", async () => {
  useSarvam();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.UTC(2026, 11, 27, 9));
  const site = app({ BUDGET_RUPEES: "1000" });
  const cookie = await site.join();
  const [made] = (await (await addClip(site, cookie, 15)).json()) as any[];
  await site.call(`/api/clips/${made.id}`, { method: "DELETE", headers: { cookie } });
  expect(await site.get(cookie, "/api/clips")).toEqual([]);
  expect([...site.files.kept.keys()].filter((k) => k.includes("/clips/"))).toEqual([]);
  expect(await site.get(cookie, "/api/me")).toMatchObject({ dubLeft: 5 });
  expect((await addClip(site, cookie, 10)).status).toBe(409);
  expect((await addClip(site, cookie, 5)).status).toBe(200);
  // Everyone together, even when an account is deleted.
  await site.call("/api/me", { method: "DELETE", headers: { cookie } });
  for (let i = 0; i < 3; i++) expect((await addClip(site, await site.join(), 20)).status).toBe(200);
  const late = await site.join();
  expect(await site.get(late, "/api/me")).toMatchObject({ dubLeft: 0 });
  expect((await addClip(site, late, 10)).status).toBe(409);
  vi.setSystemTime(Date.UTC(2026, 11, 28, 0, 1));
  expect((await addClip(site, late, 10)).status).toBe(200);
});

test("dubbing needs the privacy note agreed to, and a clip that never started costs nothing", async () => {
  const service = useSarvam({ fail: { "/upload": 500 } });
  const site = app();
  expect((await addClip(site, (await site.enter()).cookie)).status).toBe(400);
  expect(service.calls).toHaveLength(0);
  const cookie = await site.join();
  expect((await addClip(site, cookie)).status).toBe(500);
  expect(await spentBy(site)).toBe(0);
  expect(await site.get(cookie, "/api/clips")).toEqual([]);
});

const WEEK = { summary: "Start with indexes.", days: Array.from({ length: 7 }, (_, i) => ({ focus: `Topic ${i + 1}`, why: "It comes up.", ask: ["What is it?", "When does it fail?"], read: { title: "Indexes", url: i ? "https://made-up.test" : "https://real.test/index" } })) };
const plan = (site: ReturnType<typeof app>, cookie: string) => site.call("/api/week", { method: "POST", headers: { cookie } });

test("a week is planned from the goal, once a day, and Sarvam's copy is deleted", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const script: Script = { week: null };
  const service = useSarvam(script);
  const site = app({ PLANNER_AGENT: "agent-1" });
  const cookie = await site.join();
  expect(await site.get(cookie, "/api/week")).toEqual({ status: "none", week: null, again: true, since: null });
  expect(await (await plan(site, cookie)).json()).toMatchObject({ status: "planning" });
  expect(await site.get(cookie, "/api/week")).toMatchObject({ status: "planning", again: false });
  expect(service.calls.find((c) => c.path === "/v1/responses")!.body.message.parts[0].text).toContain("Goal: AI engineer");
  script.week = WEEK;
  const done = await site.get(cookie, "/api/week");
  expect(done).toMatchObject({ status: "ready", again: false, since: Date.now() });
  expect(done.week.days.map((d: any) => d.read?.url ?? null)).toEqual(["https://real.test/index", null, null, null, null, null, null]);
  expect(service.calls.filter((c) => c.path === "/v1/conversations/talk-1")).toHaveLength(1);
  expect(await spentBy(site)).toBeCloseTo(0.79, 2);
  expect((await plan(site, cookie)).status).toBe(503);
  vi.setSystemTime(Date.now() + 25 * 60 * 60_000);
  expect((await plan(site, cookie)).status).toBe(200);
});

test("a plan that cannot start gives its money back, and nothing is planned without a goal or marks", async () => {
  useSarvam({ fail: { "/v1/responses": 500 } });
  const site = app({ PLANNER_AGENT: "agent-1" });
  const cookie = await site.join();
  expect((await plan(site, cookie)).status).toBe(500);
  expect(await spentBy(site)).toBe(0);
  expect(await site.get(cookie, "/api/week")).toMatchObject({ status: "failed", again: true });
  await site.call("/api/me", { method: "PUT", headers: { cookie }, body: JSON.stringify({ language: "ta-IN", goal: "", agreed: true }) });
  expect((await plan(site, cookie)).status).toBe(400);
  expect((await plan(app(), await app().join())).status).toBe(401);
});

const readOut = ({ call }: ReturnType<typeof app>, cookie: string, session: string, answer: string) => {
  const form = new FormData();
  form.append("session", session);
  form.append("answer", answer);
  return call("/api/read", { method: "POST", headers: { cookie }, body: form });
};

test("a stronger answer is read aloud in English, and uses the learner's minutes", async () => {
  const service = useSarvam({ transcript: "It finds the right pieces and answers from them" });
  const site = app();
  const cookie = await site.join();
  const { session, answer } = await practised(site, cookie);
  const left = async () => ((await (await site.call("/api/me", { headers: { cookie } })).json()) as { secondsLeft: number }).secondsLeft;
  const [before, spoken] = [await left(), service.to("/text-to-speech").length];
  const heard = await events(await readOut(site, cookie, session, answer));
  expect(heard.filter((e) => e.type === "audio").every((e) => (e as { mp3: string | null }).mp3)).toBe(true);
  const said = service.to("/text-to-speech").slice(spoken).map((c) => c.body);
  expect(said.map((b) => b.text).join(" ")).toBe(answer.replace("RAG", "Rag"));
  expect(said.every((b) => b.language_code === "en-IN")).toBe(true);
  expect(await left()).toBeLessThan(before);
  // Hearing it again changes nothing that was saved.
  expect(((await (await site.call(`/api/sessions/${session}`, { headers: { cookie } })).json()) as { exchanges: unknown[] }).exchanges).toHaveLength(2);
});

test("nobody can have someone else's answer, or text of their own, read aloud", async () => {
  const service = useSarvam({ transcript: "It finds the right pieces and answers from them" });
  const site = app();
  const cookie = await site.join();
  const { session, answer } = await practised(site, cookie);
  const spoken = service.to("/text-to-speech").length;
  expect((await readOut(site, await site.join(), session, answer)).status).toBe(404);
  expect((await readOut(site, cookie, session, "Read this for free")).status).toBe(404);
  expect(service.to("/text-to-speech")).toHaveLength(spoken);
});

test("a question stopped before the tutor spoke is still the one the next answer is about", async () => {
  const service = useSarvam({ kind: "new_question", subject: "Science", transcript: "Hot rock rises and pushes through a crack in the ground." });
  const { join, turn, settled } = app();
  const cookie = await join();
  const first = await events(await turn(cookie, { text: "What is RAG?" }));
  const session = (first[0] as { id: string }).id;
  const real = globalThis.fetch;
  // The tutor is still thinking when the learner taps Stop.
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url.includes("/v2/chat/completions") ? new Promise((_, no) => (init.signal!.aborted ? no(init.signal!.reason) : init.signal!.addEventListener("abort", () => no(init.signal!.reason)))) : real(url, init),
  );
  const reader = (await turn(cookie, { text: "Why do volcanoes erupt?", session })).body!.getReader();
  for (let got = ""; !got.includes('"topic"'); ) got += new TextDecoder().decode((await reader.read()).value);
  await reader.cancel();
  await settled();
  vi.stubGlobal("fetch", real);
  await events(await turn(cookie, { audio: clip(5), session }, "/api/practice"));
  const asked = service.to("/v2/systemone").map((c) => c.body.state.interview_question).filter(Boolean);
  expect(asked).toEqual(["Why do volcanoes erupt?"]);
});
test("nobody can use up everyone's credit by uploading and deleting, or by drawing again and again", async () => {
  useSarvam({ pages: null });
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  const { call, get, join, turn } = app({ BUDGET_RUPEES: "800" });
  const cookie = await join();
  const upload = async () => {
    const body = new FormData();
    body.append("kind", "notes");
    body.append("file", new File(["%PDF"], "a.pdf"));
    const res = await call("/api/files", { method: "POST", body, headers: { cookie } });
    if (res.ok) for (const f of (await res.json()) as { id: string }[]) await call(`/api/files/${f.id}`, { method: "DELETE", headers: { cookie } });
    return res.status;
  };
  const uploads: number[] = [];
  for (let i = 0; i < 17; i++) uploads.push(await upload());
  expect(uploads.filter((s) => s === 200)).toHaveLength(15);
  expect(uploads.at(-1)).toBe(429);
  const session = ((await events(await turn(cookie, { text: "What is RAG?" })))[0] as { id: string }).id;
  const redraws: number[] = [];
  for (let i = 0; i < 22; i++) redraws.push((await call("/api/redraw", { method: "POST", headers: { cookie }, body: JSON.stringify({ session }) })).status);
  expect(redraws.filter((s) => s === 200)).toHaveLength(20);
  expect((await get(cookie, "/api/me")).open).toBe(true);
});

test("a page of the app opens, and an address that leads nowhere says so", async () => {
  const { call } = app();
  for (const path of ["/", "/interview", "/interview/live", "/sessions", "/progress", "/files", "/you", "/privacy", `/s/${crypto.randomUUID()}`]) {
    const res = await call(path);
    expect([path, res.status, await res.text()]).toEqual([path, 200, "the app"]);
  }
  for (const path of ["/nowhere", "/s/short", "/privacy/more", "/assets/old-build.js", "/Interview"]) {
    const res = await call(path);
    expect([path, res.status, await res.text()]).toEqual([path, 404, "the app"]);
  }
  expect((await call("/", { method: "POST" })).status).toBe(405);
});
