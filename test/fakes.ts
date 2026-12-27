// Stand-ins for Cloudflare's database and for Sarvam, so the tests need no key, no network and no money.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import questions from "../data/questions.json";
import { unpack } from "../worker/vectors";

export function database(): D1Database {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("migrations/0001_start.sql", "utf8"));
  db.exec(readFileSync("migrations/0002_trials.sql", "utf8"));
  db.exec(readFileSync("migrations/0003_meaning.sql", "utf8"));
  db.exec(readFileSync("migrations/0004_live.sql", "utf8"));
  db.exec(readFileSync("migrations/0005_clips_and_plans.sql", "utf8"));
  db.exec(readFileSync("migrations/0006_missed.sql", "utf8"));
  const prepare = (sql: string) => {
    const statement = (values: any[]) => ({
      bind: (...next: any[]) => statement(next),
      first: async () => (db.prepare(sql).get(...values) as object) ?? null,
      run: async () => ({ results: [], meta: db.prepare(sql).run(...values) }),
      all: async () => ({ results: db.prepare(sql).all(...values) }),
    });
    return statement([]);
  };
  return { prepare, batch: async (all: { all(): Promise<unknown> }[]) => Promise.all(all.map((s) => s.all())) } as unknown as D1Database;
}

export function bucket() {
  const kept = new Map<string, unknown>();
  return {
    kept,
    put: async (key: string, value: unknown) => void kept.set(key, value instanceof ReadableStream ? new Uint8Array(await new Response(value).arrayBuffer()) : value),
    get: async (key: string, options?: { range: Headers }) => {
      const all = kept.get(key) as Uint8Array<ArrayBuffer> | undefined;
      if (!all) return null;
      const [, from, to] = options?.range.get("range")?.match(/bytes=(\d+)-(\d*)/) ?? [];
      if (from === undefined) return { body: all, size: all.length };
      const [offset, end] = [Number(from), to ? Number(to) + 1 : all.length];
      return { body: all.slice(offset, end), size: all.length, range: { offset, length: end - offset } };
    },
    delete: async (keys: string | string[]) => [keys].flat().forEach((k) => kept.delete(k)),
    list: async ({ prefix }: { prefix: string }) => ({ objects: [...kept.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }),
  };
}

export const SKETCH = `title RAG: answer from your own data
caption Follow the question from left to right.
pill question 40 200 140 50 human | Question
cylinder search 300 190 140 80 data | Search | nearest chunks
box answer 560 200 140 60 model | Answer
arrow question -> search
arrow search -> answer | chunks`;

export interface Script {
  transcript?: string;
  /** What Dictate writes down. */
  note?: string;
  kind?: string;
  picture?: string;
  /** Whether the question is about what the board shows: on_it or off_it. */
  place?: string;
  subject?: string;
  answer?: string;
  /** What the fact writer says, or null when it fails. */
  facts?: string | null;
  /** The question an examiner asks. */
  exam?: string;
  /** What Wikipedia finds. */
  wiki?: { title: string; extract: string }[];
  /** Replies of the drawing model, in turn. The last one repeats. */
  drawings?: string[];
  embedding?: number[];
  scores?: { correct: number; complete: number; clear: number };
  /** Which yes or no questions get a yes. */
  yes?: (instructions: string) => boolean;
  /** The time of each word, for answers that ask for it. */
  words?: { text: string; start: number; end: number }[];
  /** Pages of a document, or null while it is being read. */
  pages?: string[] | null;
  fail?: Record<string, number>;
  /** How a dub is going, and the study agent's answer. Null while they work. */
  dub?: "completed" | "failed" | null;
  week?: object | null;
}

/** Answers like Sarvam would, following a script, and keeps what it was sent. */
export function sarvam(script: Script = {}) {
  const calls: { path: string; body: any }[] = [];
  let drawn = 0;
  const fake = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const body = init?.body instanceof Uint8Array ? init.body : init?.body instanceof FormData ? Object.fromEntries(init.body) : init?.body ? JSON.parse(init.body as string) : null;
    calls.push({ path, body });
    const status = script.fail?.[path === "/v2/chat/completions" && !body.stream ? "draw" : path];
    if (status) return new Response("no", { status });
    if (path === "/dubbing/jobs") return Response.json({ data: { job_id: "dub-1", upload_url: "https://store.test/upload" } });
    if (path === "/upload") return new Response("");
    if (path.endsWith("/live-status")) return Response.json({ data: { status: script.dub === null ? "in_progress" : (script.dub ?? "completed") } });
    if (path.endsWith("/export-status")) return Response.json({ data: { exports: ["audio", "srt"].map((t) => ({ export_type: t, status: "completed", download_url: `https://store.test/made.${t}` })) } });
    if (path.endsWith("/start")) return Response.json({ data: {} });
    if (path === "/made.audio") return new Response("RIFFsound");
    if (path === "/made.srt") return new Response("1\n00:00:00,027 --> 00:00:02,501\nஒரு குறியீடு\n\n2\n00:00:02,747 --> 00:00:04,000\nபக்கத்தைக்\nகாட்டும்.\n");
    if (path === "/v1/conversations") return Response.json({ id: "talk-1" });
    if (path === "/v1/responses") return Response.json({ responseId: "turn-1" });
    if (path === "/v1/conversations/talk-1") return new Response(null, { status: 204 });
    if (path === "/v1/conversations/talk-1/responses/turn-1/status") return Response.json({ status: script.week === null ? "in_progress" : "completed" });
    if (path === "/v1/conversations/talk-1/responses/turn-1")
      return Response.json({
        status: "completed",
        usage: { inputTokens: 80_000, cachedInputTokens: 40_000, outputTokens: 4000 },
        structuredOutput: script.week,
        output: [{ parts: [{ type: "dynamic-tool", toolName: "web_search", output: { results: [{ url: "https://real.test/index" }] } }] }],
      });
    if (path.endsWith("/status")) return Response.json({ status: script.pages === null ? "running" : "completed" });
    if (path.endsWith("/results"))
      return Response.json({ documents: [{ pages: (script.pages ?? ["Notes on retrieval."]).map((text) => ({ blocks: [{ text, reading_order: 1 }] })) }] });
    if (path === "/w/api.php") return Response.json({ query: { pages: (script.wiki ?? []).map((p, i) => ({ ...p, index: i + 1 })) } });
    if (path.startsWith("/api/app-runtime/")) return Response.json({ url: "wss://call.test/once", reference_id: "ref-1" });
    switch (path) {
      case "/speech-to-text":
        return Response.json({ transcript: script.transcript ?? "What is RAG?", ...(body.timestamp_granularity && script.words && { words: script.words }) });
      case "/v2/dictate":
        return Response.json({ text: script.note ?? "Chunking means cutting a document into pieces." });
      case "/translate":
        return Response.json({ translated_text: `${body.target_language_code}: ${body.input}` });
      case "/text-to-speech":
        return Response.json({ audios: [Buffer.from(`mp3:${body.text}`).toString("base64")] });
      case "/v2/embeddings": {
        const embedding = script.embedding ?? Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));
        return Response.json({ data: body.input.map((_: string, index: number) => ({ index, embedding })) });
      }
      case "/doc-ai/v1/job/parse":
        return Response.json({ job_id: "job-1" });
      case "/v2/systemone": {
        const answers = Object.entries<any>(body.questions).map(([id, q]) => {
          if (q.type === "choice") return [id, { choice: id === "place" ? script.place : id === "picture" ? (script.picture ?? "system") : id === "subject" ? (script.subject ?? "AI and machine learning") : (script.kind ?? "new_question") }];
          if (q.type === "score") return [id, { score: script.scores?.[id as "clear"] ?? 2 }];
          return [id, { noul: script.yes?.(q.instructions) ? 0.9 : 0.1 }];
        });
        return Response.json({ answers: Object.fromEntries(answers), usage: { input_tokens: 100 } });
      }
      case "/v2/chat/completions": {
        const usage = { prompt_tokens: 100, completion_tokens: 50 };
        if (!body.stream) {
          const role = body.messages[0].content as string;
          const written = role.includes("notes a teacher speaks from") ? (script.facts === undefined ? "Facts first." : script.facts) : role.includes("must not take anything untrue") ? (script.exam ?? "Why?") : undefined;
          if (written === null) return new Response("no", { status: 400 });
          if (written !== undefined) return Response.json({ choices: [{ message: { content: written } }], usage });
          const replies = script.drawings ?? [SKETCH];
          return Response.json({ choices: [{ message: { content: replies[Math.min(drawn++, replies.length - 1)] } }], usage });
        }
        const pieces = (script.answer ?? "RAG looks facts up before it answers, so replies stay current. It fails when the search is poor.").match(/.{1,7}/gs)!;
        const lines = [...pieces.map((content) => ({ choices: [{ delta: { content } }] })), { choices: [], usage }].map((part) => `data: ${JSON.stringify(part)}\n\n`);
        return new Response([...lines, "data: [DONE]\n\n"].join(""));
      }
    }
    throw new Error(`Unexpected call to ${path}`);
  }) as unknown as typeof fetch;
  return { fake, calls, to: (path: string) => calls.filter((c) => c.path === path) };
}

/** What the embedding model would say for one of our own questions. */
export function embeddingOf(id: string): number[] {
  const { vector } = (questions as { id: string; vector: string }[]).find((q) => q.id === id)!;
  return [...unpack(vector), ...Array<number>(512).fill(0)];
}

/** A silent WAV of this length, in the format the page records. */
export function wav(seconds: number, rate = 16_000): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(44 + Math.round(seconds * rate) * 2);
  const view = new DataView(bytes.buffer);
  const word = (at: number, text: string) => bytes.set(new TextEncoder().encode(text), at);
  word(0, "RIFF");
  word(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  return bytes;
}
