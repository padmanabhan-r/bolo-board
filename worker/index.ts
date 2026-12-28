// The server half of Bolo Board. It holds the Sarvam key, keeps everyone's sessions and files, counts their minutes, and
// runs the lessons.
import { isPage } from "../shared/places";
import { languageFor } from "../shared/languages";
import { MAX_CALL_SECONDS, MAX_CLIP_SECONDS, MAX_DUB_SECONDS, MAX_FILE_BYTES, MAX_PRACTICE_SECONDS, SAMPLE_RATE, TRY, type ErrorCode, type Exchange, type LessonEvent, type Me, type Mode, type ProgressReport, type Scene, type WeekState } from "../shared/lesson";
import { sentencesOf } from "../shared/sentences";
import { finishGoogle, noSession, sameSecret, sessionCookie, startGoogle, subjectFor, whoIs, type Google } from "./auth";
import sample from "../public/samples/real/en-IN/lesson.json";
import { Clips } from "./clips";
import { askAgain, askNext, type Source } from "./coach";
import { Files } from "./files";
import { byId, examplesFor, isAI } from "./knowledge";
import { Speech, drawPicture, teach, type Before, type Clip, type Learner, type Send } from "./lesson";
import { CALLS_AT_ONCE, CALLS_A_DAY, CALL_HOLD, agentFrom, callAddress, callRupees, linesFrom, review } from "./live";
import { Planner, WEEK_HOLD } from "./planner";
import { stillMissed } from "./missed";
import { mark } from "./practice";
import { Sarvam, SarvamError, type Message } from "./sarvam";
import { FREE, Store, type Free, type Person, type PlanRow } from "./store";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  FILES: R2Bucket;
  SARVAM_API_KEY: string;
  /** Signs the sign-in cookie. Any long random text. */
  SESSION_SECRET: string;
  /** Lessons stop for everyone once they have cost this much, in rupees. */
  BUDGET_RUPEES: string;
  /** Switches on Google sign-in when both are set. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** The way in on a copy without Google sign-in. With it, the code does nothing. */
  INVITE_CODE?: string;
  /** Switch on live interviews when both are set. The agent is written org/workspace/app. */
  SARVAM_VOICE_AGENTS_API_KEY?: string;
  VOICE_AGENT?: string;
  /** Switches on the study planner. The id that scripts/make-planner.mjs prints. */
  PLANNER_AGENT?: string;
  /** The address people type, when it differs from the server's own (local development). */
  SITE_ORIGIN?: string;
}

const NO_STORE = { "cache-control": "no-store" };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
const STATUS: Record<ErrorCode, number> = {
  not_signed_in: 401,
  wrong_code: 403,
  no_trials: 429,
  minutes_used_up: 402,
  busy: 503,
  no_speech: 422,
  too_long: 413,
  bad_request: 400,
  files_today: 429,
  too_many_files: 409,
  unreadable: 415,
  not_found: 404,
  clip_limit: 409,
  calls_used_up: 429,
  failed: 500,
};
const refuse = (code: ErrorCode) => json({ error: code }, STATUS[code]);

/** Thrown to answer a request with one of the codes above. */
class Refusal extends Error {
  constructor(readonly code: ErrorCode = "bad_request") {
    super(code);
  }
}

/** Set aside before each turn. More than a turn has ever cost. */
const HOLD = { turn: { seconds: 120, rupees: 4 }, practice: { seconds: 150, rupees: 4 }, question: { seconds: 30, rupees: 1 } };
/** The same for reading a stronger answer aloud. It is about 90 words. */
const READING = { seconds: 60, rupees: 3 };
type LessonKind = keyof typeof HOLD;
const LESSONS: Record<string, LessonKind> = { "POST /api/turn": "turn", "POST /api/practice": "practice", "POST /api/question": "question" };
const MAX_BODY = 4_000_000;

interface Call {
  request: Request;
  env: Env;
  ctx: ExecutionContext;
  store: Store;
  origin: string;
}

const googleFrom = ({ env, origin }: Call): Google | null =>
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, origin, secret: env.SESSION_SECRET } : null;

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname, origin: own } = new URL(request.url);
    if (pathname === "/api/health") return json({ ok: true });
    if (!pathname.startsWith("/api/")) return page(request, env, pathname);
    const origin = env.SITE_ORIGIN || own;
    // Only our own page may change anything.
    if (request.method !== "GET" && request.headers.get("origin") !== origin) return refuse("bad_request");
    const call: Call = { request, env, ctx, origin, store: new Store(env.DB, Number(env.BUDGET_RUPEES) || 0) };
    try {
      return await answer(call, pathname);
    } catch (error) {
      if (error instanceof Refusal) return refuse(error.code);
      console.error(request.method, pathname, error instanceof Error ? error.message : error);
      return refuse(error instanceof SarvamError && isFull(error) ? "busy" : "failed");
    }
  },
} satisfies ExportedHandler<Env>;

/** Files are served before this runs, so what is left is a page of the app or an address that leads nowhere. */
async function page(request: Request, env: Env, pathname: string): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
  const home = new URL("/", request.url);
  if (isPage(pathname)) return env.ASSETS.fetch(new Request(home, request));
  const { body, headers } = await env.ASSETS.fetch(new Request(home, { method: request.method }));
  return new Response(body, { status: 404, headers });
}

/** Out of credit, or too many people at once. */
const isFull = (error: SarvamError) => [402, 403, 429].includes(error.status);

async function answer(call: Call, pathname: string): Promise<Response> {
  const { request, env, store, origin } = call;
  const route = `${request.method} ${pathname}`;
  switch (route) {
    case "GET /api/me":
      return json(await me(call));
    case "GET /api/auth/google": {
      const google = googleFrom(call);
      if (!google) throw new Refusal();
      return startGoogle(google);
    }
    case "GET /api/auth/callback": {
      const google = googleFrom(call);
      const found = google && (await finishGoogle(request, google));
      if (!found) return Response.redirect(`${origin}/?signin=failed`, 302);
      const id = await store.signIn(await subjectFor(env.SESSION_SECRET, `email:${found.email}`), found);
      return new Response(null, { status: 302, headers: { location: `${origin}/`, "set-cookie": await sessionCookie(env.SESSION_SECRET, id, origin) } });
    }
    case "POST /api/invite":
      return invite(call);
    case "POST /api/trial":
      return trial(call);
    case "POST /api/try":
      return free(call, "answer");
    case "POST /api/ask":
      return free(call, "question");
    case "POST /api/sign-out":
      return json({ ok: true }, 200, { "set-cookie": noSession(origin) });
  }

  // Everything below belongs to one person.
  const id = await whoIs(request, env.SESSION_SECRET);
  if (!id) throw new Refusal("not_signed_in");
  if (route in LESSONS) return lesson(call, id, LESSONS[route]!);
  const person = await store.person(id);
  if (!person) throw new Refusal("not_signed_in");
  const files = () => new Files(store, env.FILES, new Sarvam(env.SARVAM_API_KEY));
  const clips = () => new Clips(store, env.FILES, new Sarvam(env.SARVAM_API_KEY), files());
  const [, resource, key] = pathname.match(/^\/api\/(sessions|files|clips)\/([\w-]{36})$/) ?? [];

  switch (route) {
    case "PUT /api/me": {
      const { language, goal, agreed } = (await body(request)) as { language?: unknown; goal?: unknown; agreed?: unknown };
      if (!languageFor(language)) throw new Refusal();
      await store.setUp(person.id, language as string, typeof goal === "string" ? goal.trim() : "", agreed === true);
      return json(await me(call));
    }
    case "DELETE /api/me":
      await files().removeAll(person.id);
      await store.forget(person.id);
      return json({ ok: true }, 200, { "set-cookie": noSession(origin) });
    case "GET /api/sessions":
      return json(await store.sessions(person.id));
    case "GET /api/progress":
      return json({ ...(await store.progress(person.id)), comebacks: await store.comebacks(person.id) } satisfies ProgressReport);
    case "GET /api/files":
      return json(await files().list(person.id));
    case "POST /api/files":
      return upload(call, person, files());
    case "POST /api/notes":
      return spokenNote(call, person, files);
    case "GET /api/clips":
      return json(await clips().list(person.id));
    case "POST /api/clips":
      return addClip(call, person, clips());
    case "GET /api/week":
      return json(await week(call, person));
    case "POST /api/week":
      return planWeek(call, person);
    case "POST /api/meaning":
      return meaning(call, person);
    case "POST /api/read":
      return readAloud(call, person);
    case "POST /api/live":
      return startCall(call, person);
    case "POST /api/redraw":
      return redraw(call, person);
  }
  const [, callId, step] = pathname.match(/^\/api\/live\/([\w-]{36})\/(end$|orgs\/)/) ?? [];
  if (callId && step === "end" && request.method === "POST") return endCall(call, person, callId);
  if (callId && step === "orgs/" && request.method === "GET") return connectCall(call, person, callId);
  if (key && resource === "sessions") {
    const session = await store.session(person.id, key);
    if (!session) throw new Refusal("not_found");
    if (request.method === "GET") return json({ session, exchanges: await store.exchanges(session.id) });
    if (request.method === "DELETE") return store.deleteSession(person.id, session.id).then(() => json({ ok: true }));
  }
  if (key && resource === "clips") {
    if (request.method === "GET") {
      const sound = await clips().play(person.id, key, request.headers);
      if (sound) return sound;
    }
    if (request.method === "DELETE") return clips().remove(person.id, key).then(() => json({ ok: true }));
  }
  if (key && resource === "files" && request.method === "DELETE") return files().remove(person.id, key).then(() => json({ ok: true }));
  throw new Refusal("not_found");
}

const body = async (request: Request): Promise<Record<string, unknown>> => {
  const value: unknown = await request.json().catch(() => null);
  if (typeof value !== "object" || value === null) throw new Refusal();
  return value as Record<string, unknown>;
};

async function me(call: Call): Promise<Me> {
  const { request, env, store } = call;
  const id = await whoIs(request, env.SESSION_SECRET);
  const [person, open] = await Promise.all([id ? store.person(id) : null, store.open()]);
  const visitor = person ? "" : await visitorOf(call);
  const [tryOpen, askOpen] = await Promise.all((["answer", "question"] as const).map(async (kind) => !person && (await store.canFree(kind, visitor)))) as [boolean, boolean];
  const [canCall, dubLeft] = person
    ? await Promise.all([store.canCall(person.id, Date.now(), CALL_HOLD.rupees, CALLS_A_DAY), new Clips(store, env.FILES, new Sarvam(env.SARVAM_API_KEY), new Files(store, env.FILES, new Sarvam(env.SARVAM_API_KEY))).left(person.id)])
    : [false, 0];
  const { name = "", email = "", picture = "", language = "", goal = "", agreed = false, secondsLeft = 0 } = person ?? {};
  return { signedIn: Boolean(person), name, email, picture, language, goal, agreed, secondsLeft, google: googleFrom(call) !== null, invite: Boolean(env.INVITE_CODE) && !googleFrom(call), planner: Boolean(env.PLANNER_AGENT), live: !agentFrom(env) ? null : canCall ? "ready" : "full", dubLeft, open, tryOpen, askOpen };
}

async function invite(call: Call): Promise<Response> {
  const { request, env, store, origin } = call;
  if (!env.INVITE_CODE || googleFrom(call)) throw new Refusal();
  const { code } = await body(request);
  const minute = Math.floor(Date.now() / 60_000);
  if (await store.tooManyWrongCodes(minute)) throw new Refusal("busy");
  if (typeof code !== "string" || !(await sameSecret(env.SESSION_SECRET, code.trim().toLowerCase(), env.INVITE_CODE.toLowerCase()))) {
    await store.wrongCode(minute);
    throw new Refusal("wrong_code");
  }
  const id = await store.signIn(await subjectFor(env.SESSION_SECRET, `invite:${crypto.randomUUID()}`));
  return json({ ok: true }, 200, { "set-cookie": await sessionCookie(env.SESSION_SECRET, id, origin) });
}

/** A one-way code for today's network address. It cannot be turned back into the address, or matched with another day. */
const visitorOf = ({ request, env }: Call) => subjectFor(env.SESSION_SECRET, `visitor:${new Date().toISOString().slice(0, 10)}:${request.headers.get("cf-connecting-ip") ?? "local"}`);

const saved = sample as unknown as Scene[];
/** The sample lesson's drawing and words, which answers on the front page are marked against. */
const SAMPLE = {
  board: saved[0]!.events.flatMap((e) => (e.type === "board" && e.board ? [e.board] : [])).at(-1)!,
  explanation: saved[0]!.events.flatMap((e) => (e.type === "say" ? [e.text] : [])).join(" "),
};

/** The voice stops here in a free lesson, and the rest arrives as text. */
const FREE_VOICE_SECONDS = 90;

/** For anyone, without an account: marks one spoken answer to the front page's question, or teaches one question of their own. Nothing that was said is kept. */
async function free(call: Call, kind: Free): Promise<Response> {
  const { request, env, ctx, store } = call;
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) throw new Refusal("too_long");
  const form = await request.formData().catch(() => null);
  const language = languageFor(form?.get("language"));
  const audio = form?.getAll("audio") ?? [];
  const typed = form?.get("text");
  const text = kind === "question" && typeof typed === "string" ? typed.trim().slice(0, 400) : "";
  if (!language || audio.length > 1 || (!audio.length && !text)) throw new Refusal();
  const clip = audio.length ? await readClip(audio[0]!) : undefined;
  if (!(await store.takeFree(kind, await visitorOf(call)))) throw new Refusal("no_trials");
  const stopped = new AbortController();
  const sarvam = new Sarvam(env.SARVAM_API_KEY, undefined, stopped.signal);
  sarvam.voiceLeft = FREE_VOICE_SECONDS;
  const learner: Learner = { language, goal: "", background: "", search: async () => [] };
  return streamed(ctx, stopped, async (send) => {
    try {
      if (kind === "question") await teach({ ...before([]), learner, clip, text }, sarvam, send);
      else await mark({ topic: TRY, board: null, earlier: SAMPLE.board, explanation: SAMPLE.explanation, history: [], learner, clips: [clip!] }, sarvam, send);
    } catch (error) {
      failed(error, stopped.signal, send);
    } finally {
      await store.refund(FREE[kind].rupees - sarvam.rupees);
    }
    send({ type: "done" });
  });
}

/** Sends a lesson to the page as it happens, one event on each line. */
function streamed(ctx: ExecutionContext, stopped: AbortController, run: (send: Send) => Promise<void>): Response {
  const encoder = new TextEncoder();
  let page: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start: (controller) => void (page = controller),
    // The learner interrupted or closed the page. Stop paying for an answer nobody hears.
    cancel: () => stopped.abort(),
  });
  const send: Send = (event) => {
    if (!stopped.signal.aborted) page.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
  };
  ctx.waitUntil(
    run(send)
      .catch((error) => console.error("Saving a lesson failed:", error instanceof Error ? error.message : error))
      .finally(() => void (stopped.signal.aborted || page.close())),
  );
  return new Response(stream, { headers: { ...NO_STORE, "content-type": "application/x-ndjson; charset=utf-8", "x-content-type-options": "nosniff" } });
}
function failed(error: unknown, stopped: AbortSignal, send: Send) {
  if (stopped.aborted) return;
  console.error("Lesson failed:", error instanceof Error ? error.message : error);
  send({ type: "error", code: error instanceof SarvamError && isFull(error) ? "busy" : "failed" });
}

/** A few minutes for anyone, on a copy of the app that has no sign-in. */
async function trial(call: Call): Promise<Response> {
  const { env, store, origin } = call;
  if (googleFrom(call)) throw new Refusal("not_signed_in");
  const id = await store.startTrial(await visitorOf(call), await subjectFor(env.SESSION_SECRET, `trial:${crypto.randomUUID()}`));
  if (!id) throw new Refusal("no_trials");
  return json({ ok: true }, 200, { "set-cookie": await sessionCookie(env.SESSION_SECRET, id, origin) });
}

async function upload({ request, ctx }: Call, person: Person, files: Files): Promise<Response> {
  if (!person.agreed) throw new Refusal();
  if (Number(request.headers.get("content-length") ?? 0) > MAX_FILE_BYTES + 10_000) throw new Refusal("too_long");
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") throw new Refusal();
  const added = await files.add(person.id, file, form!.get("kind") === "resume" ? "resume" : "notes");
  if ("error" in added) throw new Refusal(added.error);
  // Most files are read within seconds. If the page is closed first, the next visit picks the file up.
  ctx.waitUntil(
    (async () => {
      for (let i = 0; i < 8; i++) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        const row = (await files.store.files(person.id)).find((f) => f.id === added.id);
        if (!row || row.status !== "reading" || (await files.advance(person.id, row))) return;
      }
    })().catch((error) => console.error("Reading a file failed:", error instanceof Error ? error.message : error)),
  );
  return json(await files.list(person.id));
}

/** Where a session stands, from what was said in it. */
export function before(exchanges: Exchange[]): Before {
  const from = exchanges.findLastIndex((e) => e.topic && e.kind !== "practice");
  const current = from < 0 ? [] : exchanges.slice(from);
  const history = exchanges
    .filter((e) => e.kind === "ask")
    .slice(-3)
    .flatMap((e): Message[] => [
      { role: "user", content: e.heard.slice(0, 1500) },
      { role: "assistant", content: e.said.slice(0, 1500) },
    ])
    .filter((m) => m.content);
  return {
    topic: current[0]?.topic ?? null,
    board: current.findLast((e) => e.board)?.board ?? null,
    explanation: current.filter((e) => e.kind === "ask").map((e) => e.said).join("\n").slice(0, 2600),
    history,
  };
}

/** Draws the current topic again as a plain sketch, for when the page could not show a picture. */
async function redraw({ request, env, store }: Call, person: Person): Promise<Response> {
  const { session: id } = await body(request);
  const session = typeof id === "string" ? await store.session(person.id, id) : null;
  if (!session) throw new Refusal("not_found");
  const { topic, explanation } = before(await store.exchanges(session.id));
  if (!topic) throw new Refusal();
  if (!(await store.takeDaily("redraw", person.id))) throw new Refusal("busy");
  const HOLD_RUPEES = 1;
  if (!(await store.spend(HOLD_RUPEES))) throw new Refusal("busy");
  const sarvam = new Sarvam(env.SARVAM_API_KEY);
  try {
    const examples = isAI(topic.area) ? examplesFor(await sarvam.embed(topic.question)) : [];
    const board = await drawPicture("system", { question: topic.question, notes: byId(topic.id)?.answer.slice(0, 2400) || explanation, examples }, sarvam);
    if (board) await store.replaceBoard(session.id, board);
    return json({ board });
  } finally {
    await store.refund(HOLD_RUPEES - sarvam.rupees);
  }
}

/** A note said out loud: Dictate tidies it, then the tutor can search it like any other file. */
async function spokenNote({ request, env, store }: Call, person: Person, files: () => Files): Promise<Response> {
  if (!person.agreed) throw new Refusal();
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) throw new Refusal("too_long");
  const form = await request.formData().catch(() => null);
  const language = languageFor(form?.get("language"));
  const audio = form?.get("audio");
  if (!language || !audio) throw new Refusal();
  const clip = await readClip(audio);
  const shelf = files();
  if (!(await shelf.hasRoom(person.id))) throw new Refusal("too_many_files");
  const hold = await store.hold(person.id, MAX_CLIP_SECONDS, 1);
  if (typeof hold === "string") throw new Refusal(hold);
  const sarvam = new Sarvam(env.SARVAM_API_KEY);
  let text = "";
  let secondsLeft = person.secondsLeft;
  try {
    text = await sarvam.dictate(clip.wav, clip.seconds, language.code);
  } finally {
    secondsLeft = await store.settle(hold, sarvam.rupees > 0 ? clip.seconds : 0, sarvam.rupees);
  }
  if (text.split(/\s+/).filter(Boolean).length < 2) throw new Refusal("no_speech");
  const added = await shelf.addSpoken(person.id, text);
  if ("error" in added) throw new Refusal(added.error);
  return json({ text, secondsLeft, files: await shelf.list(person.id) });
}

/** Dubs a clip. The page cuts the sound out of the file first, so its length can be measured here. */
async function addClip({ request }: Call, person: Person, clips: Clips): Promise<Response> {
  if (!person.agreed) throw new Refusal();
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) throw new Refusal("too_long");
  const form = await request.formData().catch(() => null);
  const language = languageFor(form?.get("language"));
  const [audio, name] = [form?.get("audio"), form?.get("name")];
  if (!language || !audio || typeof name !== "string") throw new Refusal();
  const { wav, seconds } = await readClip(audio, MAX_DUB_SECONDS);
  if (seconds < 1) throw new Refusal("no_speech");
  const problem = await clips.add(person.id, name.trim().slice(0, 80) || "Clip", wav, seconds, language.code);
  if (problem) throw new Refusal(problem);
  return json(await clips.list(person.id));
}

const DAY = 24 * 60 * 60_000;
/** The agent takes about 20 seconds. After this long it is not coming. */
const WEEK_GIVE_UP = 4 * 60_000;

/** The learner's planned week. Looks in on the agent when one is being made. */
async function week({ env, store }: Call, person: Person): Promise<WeekState> {
  const now = Date.now();
  const row = await store.plan(person.id);
  if (row?.status === "planning") {
    const turn = row.conversation && row.turn ? { conversation: row.conversation, turn: row.turn } : null;
    const planner = env.PLANNER_AGENT ? new Planner(env.SARVAM_API_KEY, env.PLANNER_AGENT) : null;
    const late = now - row.madeAt > WEEK_GIVE_UP;
    const made = turn && planner ? await planner.read(turn).catch((error) => (late ? null : Promise.reject(error))) : null;
    if (made || late) {
      if (await store.finishPlan(person.id, row.madeAt, made?.week ?? null)) {
        await store.refund(made ? WEEK_HOLD - made.rupees : 0);
        if (turn && planner) await planner.forget(turn).catch((error) => console.error("Could not delete a planning session:", error instanceof Error ? error.message : error));
      }
      return weekState(await store.plan(person.id), now);
    }
  }
  return weekState(row, now);
}
const weekState = (row: PlanRow | null, now: number): WeekState => ({ status: row?.status ?? "none", week: row?.week ?? null, again: !row || row.status === "failed" || (row.status === "ready" && now - row.madeAt >= DAY), since: row?.status === "ready" ? row.madeAt : null });

async function planWeek(call: Call, person: Person): Promise<Response> {
  const { env, store } = call;
  if (!env.PLANNER_AGENT || !person.agreed) throw new Refusal();
  const { areas } = await store.progress(person.id);
  if (!person.goal && !areas.length) throw new Refusal();
  const madeAt = Date.now();
  if (!(await store.bookPlan(person.id, madeAt, DAY))) throw new Refusal("busy");
  let held = false;
  try {
    held = await store.spend(WEEK_HOLD);
    if (!held) throw new Refusal("busy");
    const { conversation, turn } = await new Planner(env.SARVAM_API_KEY, env.PLANNER_AGENT).start(person.goal, areas);
    await store.startPlan(person.id, conversation, turn);
  } catch (error) {
    await store.finishPlan(person.id, madeAt, null);
    if (held) await store.refund(WEEK_HOLD);
    throw error;
  }
  return json(weekState(await store.plan(person.id), madeAt));
}

/** The stronger answer in the learner's own language, so they know what they are about to practise. */
async function meaning({ request, env, store }: Call, person: Person): Promise<Response> {
  const { session, answer, language: code } = await body(request);
  const language = languageFor(code);
  if (typeof session !== "string" || typeof answer !== "string" || !answer || !language || language.code === "en-IN") throw new Refusal();
  const found = await store.answer(person.id, session, answer, language.code);
  if (!found) throw new Refusal("not_found");
  if (found.meaning) return json({ text: found.meaning });
  if (!(await store.claimMeaning(found.id, language.code))) throw new Refusal("busy");
  const HOLD_RUPEES = 2;
  let text: string | null = null;
  try {
    if (!(await store.spend(HOLD_RUPEES))) throw new Refusal("busy");
    const sarvam = new Sarvam(env.SARVAM_API_KEY);
    try {
      // Mayura takes 1,000 characters. A stronger answer is about 600.
      text = await sarvam.translate(answer.slice(0, 1000), language.code);
    } finally {
      await store.refund(HOLD_RUPEES - sarvam.rupees);
    }
  } finally {
    await store.saveMeaning(found.id, language.code, text);
  }
  return json({ text });
}

/** Reads one of their own stronger answers aloud in English, so they can say it along. It uses their minutes, like any voice. */
async function readAloud({ request, env, ctx, store }: Call, person: Person): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const [session, answer] = [form?.get("session"), form?.get("answer")];
  if (typeof session !== "string" || typeof answer !== "string" || !answer) throw new Refusal();
  if (!(await store.answer(person.id, session, answer, "en-IN"))) throw new Refusal("not_found");
  const hold = await store.hold(person.id, READING.seconds, READING.rupees);
  if (typeof hold === "string") throw new Refusal(hold);
  const stopped = new AbortController();
  const sarvam = new Sarvam(env.SARVAM_API_KEY, undefined, stopped.signal);
  sarvam.voiceLeft = person.secondsLeft;
  return streamed(ctx, stopped, async (send) => {
    const speech = new Speech(sarvam, languageFor("en-IN")!, send);
    for (const sentence of sentencesOf(answer)) speech.say(sentence);
    await speech.finished();
    if (!sarvam.spoken) send({ type: "error", code: "failed" });
    send({ type: "minutes", secondsLeft: await store.settle(hold, sarvam.spoken, sarvam.rupees) });
    send({ type: "done" });
  });
}

/** Books a live interview. They agree to Sarvam's recording each time, because it cannot be switched off. */
async function startCall({ request, env, store }: Call, person: Person): Promise<Response> {
  const { recorded } = await body(request);
  if (!agentFrom(env) || !person.agreed || recorded !== true) throw new Refusal();
  if (!(await store.canCall(person.id, Date.now(), CALL_HOLD.rupees, CALLS_A_DAY))) throw new Refusal("calls_used_up");
  const [files, progress] = await Promise.all([store.files(person.id), store.progress(person.id)]);
  const id = crypto.randomUUID();
  const hold = await store.hold(person.id, CALL_HOLD.seconds, CALL_HOLD.rupees, { id, mode: "interview", language: person.language || "en-IN" }, store.shared);
  if (typeof hold === "string") throw new Refusal(hold);
  if (!(await store.makeCall(id, person.id, Date.now(), (MAX_CALL_SECONDS + 60) * 1000, CALLS_AT_ONCE))) {
    await store.settle(hold, 0, 0);
    throw new Refusal("busy");
  }
  const variables = {
    goal: person.goal || "a job they have not named. Ask what it is first",
    background: files.find((f) => f.kind === "resume" && f.status === "ready")?.summary || "Not given. Ask about their work.",
    weak_subject: progress.areas[0]?.area ?? "None known yet",
  };
  return json({ id, seconds: Math.min(MAX_CALL_SECONDS, Math.floor(person.secondsLeft)), variables });
}

/** Swaps a booking for Sarvam's address, once. */
async function connectCall({ env, store }: Call, person: Person, id: string): Promise<Response> {
  const agent = agentFrom(env);
  if (!agent || !(await store.connectCall(id, person.id, Date.now(), 60_000))) throw new Refusal("not_found");
  try {
    return json(await callAddress(agent));
  } catch (error) {
    await store.dropConnection(id);
    throw error;
  }
}

/** Settles the call by our own clock, then looks back at what was said. */
async function endCall({ request, env, store }: Call, person: Person, id: string): Promise<Response> {
  if (Number(request.headers.get("content-length") ?? 0) > 200_000) throw new Refusal("too_long");
  const { lines } = await body(request);
  const lasted = await store.endCall(id, person.id, Date.now());
  if (lasted === null) throw new Refusal("not_found");
  const seconds = Math.min(lasted, MAX_CALL_SECONDS);
  const sarvam = new Sarvam(env.SARVAM_API_KEY);
  let saved = false;
  try {
    const found = seconds > 0 ? await review(linesFrom(lines), person.goal, sarvam) : null;
    if (found) await store.addExchange(id, found, `Live interview${person.goal ? `: ${person.goal}` : ""}`);
    saved = found !== null;
  } finally {
    await store.settle({ personId: person.id, ...CALL_HOLD }, seconds, callRupees(seconds) + sarvam.rupees);
  }
  return json({ saved, secondsLeft: (await store.person(person.id))?.secondsLeft ?? 0 });
}

/** Runs one part of a lesson, streams it to the page as it happens, and saves what was said. */
async function lesson({ request, env, ctx, store }: Call, personId: string, kind: LessonKind): Promise<Response> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) throw new Refusal("too_long");
  const form = await request.formData().catch(() => {
    throw new Refusal();
  });
  const field = (name: string, limit: number) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim().slice(0, limit) : "";
  };
  const language = languageFor(field("language", 10));
  if (!language) throw new Refusal();
  const clips = await Promise.all(form.getAll("audio").map((clip) => readClip(clip)));
  const heardSeconds = clips.reduce((sum, c) => sum + c.seconds, 0);
  const text = field("text", 400);
  if (kind === "turn" && (clips.length > 1 || (!clips.length && !text))) throw new Refusal();
  if (kind === "practice" && (heardSeconds > MAX_PRACTICE_SECONDS + 2 || clips.length > 6)) throw new Refusal("too_long");
  if (kind === "practice" && !clips.length) throw new Refusal();

  const wanted = field("session", 40);
  const { person, files, session, exchanges } = await store.forLesson(personId, wanted);
  if (!person) throw new Refusal("not_signed_in");
  if (!person.agreed) throw new Refusal();
  if (wanted && !session) throw new Refusal("not_found");
  const now = before(exchanges);
  if (kind === "practice" && !now.topic) throw new Refusal();
  const again = kind === "question" ? field("again", 40) : "";
  const earlier = again ? await store.missed(person.id, again) : kind === "practice" ? await store.missedOn(person.id, now.topic!.question) : null;
  if (again && !earlier) throw new Refusal("not_found");

  const opening = session ? undefined : { id: crypto.randomUUID(), mode: (kind === "turn" ? "study" : "interview") as Mode, language: language.code };
  const sessionId = (session ?? opening)!.id;
  const hold = await store.hold(person.id, HOLD[kind].seconds, HOLD[kind].rupees, opening);
  if (typeof hold === "string") throw new Refusal(hold);

  const stopped = new AbortController();
  const sarvam = new Sarvam(env.SARVAM_API_KEY, undefined, stopped.signal);
  sarvam.voiceLeft = person.secondsLeft - heardSeconds;
  const learner: Learner = {
    language,
    goal: person.goal,
    background: files.find((f) => f.kind === "resume" && f.status === "ready")?.summary ?? "",
    search: (embedding, most) => (files.some((f) => f.status === "ready") ? store.search(person.id, embedding, most) : Promise.resolve([])),
  };

  const record: Exchange = { kind: kind === "turn" ? "ask" : kind, heard: "", said: "", stronger: "", topic: null, board: null, marks: null, sources: [] };
  return streamed(ctx, stopped, async (show) => {
    const send: Send = (event) => {
      note(record, event);
      show(event);
    };
    send({ type: "session", id: sessionId });
    try {
      if (kind === "turn") await teach({ ...now, learner, clip: clips[0], text }, sarvam, send);
      else if (kind === "practice") await mark({ ...now, topic: now.topic!, explanation: now.explanation || (earlier?.explanation ?? ""), learner, clips, earlier: earlier?.board }, sarvam, send);
      else if (earlier) await askAgain(earlier.topic, learner, sarvam, send);
      else {
        const source = field("source", 10) as Source;
        const [asked, progress] = await Promise.all([store.asked(person.id), store.progress(person.id)]);
        await askNext({ learner, source: ["resume", "goal", "weak"].includes(source) ? source : "any", asked, progress }, sarvam, send);
      }
    } catch (error) {
      failed(error, stopped.signal, send);
    }
    // Practice is filed under the topic it was about, so progress can be shown by subject.
    if (record.marks) record.topic = now.topic;
    // An answer said out loud is kept even when marking it failed.
    // So is a question that was stopped before the tutor spoke, because the next answer may be about it.
    if (record.said || record.marks || record.board || record.topic || (kind === "practice" && record.heard)) await store.addExchange(sessionId, record);
    const board = record.board ?? now.board;
    if (record.marks?.covered && board?.kind === "sketch") {
      const left = stillMissed(earlier, board, record.marks.covered, Date.now());
      await (left ? store.keepMissed(person.id, sessionId, { ...left, topic: now.topic!, board, explanation: now.explanation || (earlier?.explanation ?? "") }) : store.dropMissed(person.id, now.topic!.question)).catch((error) =>
        console.error("Could not keep what was missed:", error instanceof Error ? error.message : error),
      );
    }
    // Nothing was heard if nothing was spent, so a failed start costs the learner no time.
    const heard = sarvam.rupees > 0 ? heardSeconds : 0;
    const secondsLeft = await store.settle(hold, heard + sarvam.spoken, sarvam.rupees);
    send({ type: "minutes", secondsLeft });
    send({ type: "done" });
  });
}

function note(record: Exchange, event: LessonEvent) {
  if (event.type === "heard") record.heard = event.text;
  else if (event.type === "say") record.said += `${record.said ? " " : ""}${event.text}`;
  else if (event.type === "topic") record.topic = event.topic;
  else if (event.type === "board") record.board = event.board;
  else if (event.type === "marks") record.marks = event.marks;
  else if (event.type === "stronger") record.stronger = event.text;
  else if (event.type === "sources") record.sources = event.names;
}

/** The page always sends 16 kHz, 16-bit mono WAV, so anything else is refused before it costs money. */
async function readClip(entry: File | string, longest = MAX_CLIP_SECONDS): Promise<Clip> {
  if (typeof entry === "string") throw new Refusal();
  const wav = new Uint8Array(await entry.arrayBuffer());
  const view = new DataView(wav.buffer);
  const word = (at: number) => String.fromCharCode(...wav.subarray(at, at + 4));
  const isWav =
    wav.length > 44 && word(0) === "RIFF" && word(8) === "WAVE" && word(36) === "data" && view.getUint16(22, true) === 1 && view.getUint32(24, true) === SAMPLE_RATE && view.getUint16(34, true) === 16;
  if (!isWav) throw new Refusal();
  const seconds = (wav.length - 44) / (SAMPLE_RATE * 2);
  if (seconds > longest + 1) throw new Refusal("too_long");
  return { wav, seconds };
}
