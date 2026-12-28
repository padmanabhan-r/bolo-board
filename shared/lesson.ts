// What the page and the server say to each other. During a lesson the server answers with one JSON object per line.
import type { Drawing } from "./drawing";
import type { Cue } from "./follow";
import type { Voice } from "./voice";

export type Mode = "study" | "interview";

/** What is on the board. `mermaid` and `chart` hold source that the page turns into a picture. */
export type Board =
  | { kind: "sketch"; drawing: Drawing }
  | { kind: "mermaid"; title: string; caption: string; code: string }
  | { kind: "chart"; title: string; caption: string; spec: Record<string, unknown> };
export const titleOf = (board: Board) => (board.kind === "sketch" ? board.drawing.title : board.title);

export interface Topic {
  /** The matching question in our set, or "" when the learner asked something else. */
  id: string;
  question: string;
  area: string;
  /** LaTeX, for topics that turn on a formula. */
  formulas?: string[];
}

/** Marks out of 10, and which parts of the drawing the learner's answer covered. */
export interface Marks {
  total: number;
  correct: number;
  complete: number;
  clear: number;
  /** Null when the parts could not be checked, so that none is shown as left out. */
  covered: string[] | null;
  /** How it sounded. Left out when the words came without their times, and in answers saved before 27 December 2026. */
  voice?: Voice;
}

export type LessonEvent =
  | { type: "session"; id: string }
  | { type: "heard"; text: string }
  /** `drawing` says a new picture is on its way. */
  | { type: "topic"; topic: Topic; drawing: boolean }
  /** The learner's own files that this answer draws on. */
  | { type: "sources"; names: string[] }
  /** A recorded lesson says itself which parts each sentence is about. */
  | { type: "say"; index: number; text: string; cues?: Cue[] }
  | { type: "audio"; index: number; mp3: string | null }
  /** Which parts of the drawing to point at while this sentence is said. Without it, the page goes by the words. */
  | { type: "cues"; index: number; cues: Cue[] }
  | { type: "board"; board: Board | null }
  | { type: "practice" }
  | { type: "marks"; marks: Marks }
  | { type: "stronger"; text: string }
  | { type: "minutes"; secondsLeft: number }
  | { type: "done" }
  | { type: "error"; code: ErrorCode };

/** One turn of a recorded lesson: the learner's voice, then what the tutor did. */
export interface Scene {
  kind: "ask" | "practice";
  heard: string;
  voice: string;
  /** The recording of each sentence the tutor says. */
  clips: string[];
  events: LessonEvent[];
}

export type ErrorCode =
  | "not_signed_in"
  | "minutes_used_up"
  | "busy"
  | "no_speech"
  | "too_long"
  | "bad_request"
  | "wrong_code"
  | "no_trials"
  | "too_many_files"
  | "files_today"
  | "unreadable"
  | "not_found"
  | "clip_limit"
  | "calls_used_up"
  | "failed";

export interface Me {
  signedIn: boolean;
  name: string;
  email: string;
  picture: string;
  language: string;
  goal: string;
  agreed: boolean;
  secondsLeft: number;
  /** Which ways in are switched on. */
  google: boolean;
  invite: boolean;
  /** Live interviews: ready, none left for today, or switched off. */
  live: "ready" | "full" | null;
  /** Seconds of a recording this person can still have dubbed today. */
  dubLeft: number;
  /** Whether the study planner is switched on. */
  planner: boolean;
  /** False when the lesson credits have run out for everyone. */
  open: boolean;
  /** Whether someone who is signed out can still answer the front page's question today. */
  tryOpen: boolean;
  /** Whether they can still ask one question of their own today. */
  askOpen: boolean;
}

export interface SessionSummary {
  id: string;
  title: string;
  mode: Mode;
  language: string;
  updatedAt: string;
  score: number | null;
}
export interface Exchange {
  /** In a live interview, `heard` holds every CallLine as JSON and `said` is the feedback. */
  kind: "ask" | "question" | "practice" | "call";
  heard: string;
  said: string;
  stronger: string;
  topic: Topic | null;
  board: Board | null;
  marks: Marks | null;
  sources: string[];
}
/** One turn of a live interview. */
export interface CallLine {
  who: "you" | "interviewer";
  text: string;
}
/** What the page needs to open a live interview. */
export interface CallTicket {
  id: string;
  seconds: number;
  variables: Record<string, string>;
}
export interface StoredFile {
  id: string;
  name: string;
  kind: "resume" | "notes";
  status: "reading" | "ready" | "failed";
  pages: number;
}
/** A minute of someone teaching, in the learner's language. */
export interface DubbedClip {
  id: string;
  name: string;
  language: string;
  seconds: number;
  status: "dubbing" | "ready" | "failed";
  words: string;
}
export interface WeekDay {
  focus: string;
  why: string;
  ask: string[];
  read: { title: string; url: string } | null;
}
export interface Week {
  summary: string;
  days: WeekDay[];
}
export interface WeekState {
  status: "none" | "planning" | "ready" | "failed";
  week: Week | null;
  /** False until a day has passed since the last one. */
  again: boolean;
  /** When this week was planned, in milliseconds. Null when that is not known. */
  since: number | null;
}
export interface Progress {
  answers: number;
  average: number | null;
  areas: { area: string; answers: number; average: number }[];
  recent: { question: string; score: number; at: string }[];
}
/** A question whose answer left parts of the drawing out. It goes away once a later answer covers them. */
export interface Comeback {
  id: string;
  question: string;
  parts: string[];
  dueAt: number;
}
export interface ProgressReport extends Progress {
  comebacks: Comeback[];
}

export const FREE_SECONDS = 15 * 60;
/** What anyone can try without signing in. */
export const TRIAL_SECONDS = 5 * 60;
/** Sarvam transcribes at most 30 seconds at a time, so longer answers are sent in pieces. */
export const MAX_CLIP_SECONDS = 28;
/** Dubbing for each person, in all. */
export const MAX_DUB_SECONDS = 20;
export const MAX_PRACTICE_SECONDS = 90;
/** What anyone can answer on the front page. It is the question of the sample lesson, whose drawing is ready. */
export const TRY: Topic = { id: "", question: "How does a vaccine protect you from a virus you have never met?", area: "Health and medicine" };
/** The longest live interview. The agent hangs up at the same moment. */
export const MAX_CALL_SECONDS = 5 * 60;
/** The interviewer's opening words. The agent speaks them but never sends them as text, so this must match its greeting in the console. */
export const CALL_GREETING =
  "Hello. I'm your practice interviewer, and this call is recorded by Sarvam. We have about five minutes. To start, tell me about something you've worked on that you're proud of.";
export const SAMPLE_RATE = 16_000;
export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 8_000_000;
export const FILE_TYPES = [".pdf", ".docx", ".png", ".jpg", ".jpeg", ".txt", ".md"];

/** Whether a job or exam is about AI. Those are asked from the written question set. */
export const isAboutAI = (goal: string) => /\b(ai|ml|llms?|gen ?ai|nlp|rag|mlops|machine learning|deep learning|data scien\w*)\b/i.test(goal);

/** Starts the name of a source that is a Wikipedia page. */
export const WIKIPEDIA = "Wikipedia: ";

/** Adds what was just heard. A longer version of the last line takes its place. */
export function withLine(lines: CallLine[], who: CallLine["who"], text: string): CallLine[] {
  const words = text.trim();
  const last = lines.at(-1);
  if (!words) return lines;
  if (last?.who !== who) return [...lines, { who, text: words }];
  return [...lines.slice(0, -1), { who, text: words.startsWith(last.text) ? words : `${last.text} ${words}` }];
}
