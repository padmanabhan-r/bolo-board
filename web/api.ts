// Talking to our own server.
import type { Board, CallLine, CallTicket, DubbedClip, ErrorCode, Exchange, LessonEvent, Me, Mode, ProgressReport, SessionSummary, StoredFile, WeekState } from "../shared/lesson";

export class ApiError extends Error {
  constructor(readonly code: ErrorCode | "offline") {
    super(code);
  }
}

async function call(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(path, init).catch((error: unknown) => {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("offline");
  });
  if (res.ok) return res;
  const body = (await res.json().catch(() => null)) as { error?: ErrorCode } | null;
  throw new ApiError(body?.error ?? "failed");
}
const get = async <T>(path: string) => (await (await call(path)).json()) as T;
const send = async <T>(method: string, path: string, body?: unknown) => (await (await call(path, { method, ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}) })).json()) as T;

export const api = {
  me: () => get<Me>("/api/me"),
  /** Opens the connection while the learner is still talking, so their words travel at once. */
  wake: () => void fetch("/api/health").catch(() => {}),
  /** One of the lines the tutor says while a drawing is being made. */
  opener: async (language: string, line: number): Promise<ArrayBuffer | null> => {
    const res = await fetch(`/openers/${language}-${line}.mp3`);
    return res.ok ? res.arrayBuffer() : null;
  },
  setUp: (details: { language: string; goal: string; agreed: boolean }) => send<Me>("PUT", "/api/me", details),
  trial: () => send("POST", "/api/trial"),
  invite: (code: string) => send("POST", "/api/invite", { code }),
  signOut: () => send("POST", "/api/sign-out"),
  deleteAccount: () => send("DELETE", "/api/me"),
  sessions: () => get<SessionSummary[]>("/api/sessions"),
  session: (id: string) => get<{ session: { id: string; mode: Mode; language: string; title: string }; exchanges: Exchange[] }>(`/api/sessions/${id}`),
  deleteSession: (id: string) => send("DELETE", `/api/sessions/${id}`),
  progress: () => get<ProgressReport>("/api/progress"),
  files: () => get<StoredFile[]>("/api/files"),
  deleteFile: (id: string) => send("DELETE", `/api/files/${id}`),
  speakNote: (audio: Blob, language: string) => {
    const form = new FormData();
    form.append("language", language);
    form.append("audio", audio);
    return send<{ text: string; secondsLeft: number; files: StoredFile[] }>("POST", "/api/notes", form);
  },
  clips: () => get<DubbedClip[]>("/api/clips"),
  addClip: (audio: Blob, name: string, language: string) => {
    const form = new FormData();
    form.append("name", name);
    form.append("language", language);
    form.append("audio", audio);
    return send<DubbedClip[]>("POST", "/api/clips", form);
  },
  deleteClip: (id: string) => send("DELETE", `/api/clips/${id}`),
  week: () => get<WeekState>("/api/week"),
  planWeek: () => send<WeekState>("POST", "/api/week"),
  meaning: (session: string, answer: string, language: string) => send<{ text: string }>("POST", "/api/meaning", { session, answer, language }),
  startCall: () => send<CallTicket>("POST", "/api/live", { recorded: true }),
  /** Still arrives when the page is being closed. */
  endCall: async (id: string, lines: CallLine[]) =>
    (await (await call(`/api/live/${id}/end`, { method: "POST", body: JSON.stringify({ lines: lines.slice(-120) }), keepalive: true })).json()) as { saved: boolean; secondsLeft: number },
  redraw: (session: string) => send<{ board: Board | null }>("POST", "/api/redraw", { session }),
  upload: (file: File, kind: StoredFile["kind"]) => {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file);
    return send<StoredFile[]>("POST", "/api/files", form);
  },
};

/** Sends one part of a lesson and hands over each event as it arrives. */
export async function streamLesson(path: "/api/turn" | "/api/practice" | "/api/question" | "/api/try" | "/api/ask" | "/api/read", form: FormData, signal: AbortSignal, onEvent: (event: LessonEvent) => void): Promise<void> {
  const res = await call(path, { method: "POST", body: form, signal });
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let waiting = "";
  for (;;) {
    const { done, value } = await reader.read().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new ApiError("offline");
    });
    if (done) return;
    const lines = (waiting + value).split("\n");
    waiting = lines.pop()!;
    for (const line of lines) if (line) onEvent(JSON.parse(line) as LessonEvent);
  }
}
