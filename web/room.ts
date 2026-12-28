// The lesson as the page sees it: what is on the board, what was said, and whose turn it is. Kept outside React so that
// sound, microphone and network can all move it along.
import { labelsOf } from "../shared/diagram";
import { cuesFor, type Cue } from "../shared/follow";
import { shapesOf } from "../shared/drawing";
import { MAX_CLIP_SECONDS, MAX_PRACTICE_SECONDS, TRY, type Board, type ErrorCode, type Exchange, type LessonEvent, type Marks, type Mode, type Scene, type Topic } from "../shared/lesson";
import { sinceFirst, type Since } from "../shared/tries";
import { ApiError, api, streamLesson } from "./api";
import { INKING } from "./motion";
import { Player, fromBase64 } from "./player";
import { MicError, listen, prepare, type Listening, type MicProblem } from "./recorder";

export type Problem = ErrorCode | MicProblem | "offline";
export interface Step {
  key: number;
  kind: Exchange["kind"];
  heard: string;
  said: string[];
  /** What to point at in each sentence, once that is known. */
  cues: (Cue[] | undefined)[];
  stronger: string;
  marks: Marks | null;
  /** How it compares with the first answer to the same question. */
  since: Since | null;
  sources: string[];
  problem: Problem | null;
}
export interface Page {
  key: number;
  topic: Topic;
  board: Board | null;
  /** waiting: a picture is on its way. none: nothing could be drawn. hidden: an interview question still to be answered. */
  state: "waiting" | "ready" | "none" | "hidden";
  marks: Marks | null;
  /** The first marks this question got, and what the latest answer changed. */
  first: Marks | null;
  since: Since | null;
  /** The parts the latest answer covered and the one before it did not. */
  fresh: string[];
  inking: boolean;
  /** Being explained. */
  following: boolean;
}
export interface Room {
  phase: "idle" | "listening" | "thinking" | "speaking";
  hearing: "ask" | "practice" | null;
  /** The microphone is on and sound is arriving. */
  ready: boolean;
  mode: Mode;
  sessionId: string | null;
  steps: Step[];
  pages: Page[];
  shown: number;
  /** The parts of the drawing being talked about, and the sentence being spoken. */
  live: string[];
  sentence: number | null;
  /** The step whose stronger answer is being read aloud. `sentence` is then a sentence of that. */
  reading: number | null;
  /** The learner asked to practise by voice. */
  invited: boolean;
  /** Someone signed out is answering the front page's question, or asking one of their own. */
  free: { kind: "answer" | "question"; language: string } | null;
  /** The learner asked for the words back during this answer. */
  peeking: boolean;
}
/** From the tap until the marks, the answer comes from memory: the words in the drawing and the explanation are covered. */
export const fromMemory = ({ hearing, phase, steps, peeking }: Room): boolean => {
  const last = steps.at(-1);
  return !peeking && (hearing === "practice" || (phase === "thinking" && last?.kind === "practice" && !last.marks));
};

const NOTHING: string[] = [];
const fresh = (mode: Mode): Room => ({ phase: "idle", hearing: null, ready: false, mode, sessionId: null, steps: [], pages: [], shown: 0, live: NOTHING, sentence: null, reading: null, invited: false, free: null, peeking: false });
/** A second of quiet ends a question. An answer has room for thinking. */
const QUIET = { ask: 1.3, practice: 2.8 };
/** The voice waits this long, in milliseconds, for a drawing that is on its way. It counts from when the first sentence could be said. */
const PATIENCE = 6000;
/** A drawing that comes sooner than this, in milliseconds, needs no words to wait by. */
const SOON = 600;
/** How many of those lines each language has, in public/openers. */
const OPENERS = 3;
let keys = 0;
let openers = 0;

const blank = (topic: Topic, change: Partial<Page>): Page => ({ key: ++keys, topic, board: null, state: "none", marks: null, first: null, since: null, fresh: [], inking: false, following: false, ...change });
/** Puts an answer's marks on the page, beside the first ones it got. */
function marked(page: Page, marks: Marks | null): Page {
  if (!marks) return { ...page, marks, since: null, fresh: [] };
  if (!page.first) return { ...page, marks, first: marks, since: null, fresh: [] };
  const last = page.marks ?? page.first;
  return { ...page, marks, since: sinceFirst(page.first, marks, page.board), fresh: sinceFirst(last, marks, page.board).added };
}

export class Lesson {
  room: Room = fresh("study");
  language = "en-IN";
  onLevel: (level: number, seconds: number) => void = () => {};
  onMinutes: (secondsLeft: number) => void = () => {};
  onSession: (id: string) => void = () => {};
  #listeners = new Set<() => void>();
  #player = new Player();
  #mic: Listening | null = null;
  #request: AbortController | null = null;
  #cues = new Set<number>();
  /** The sentence being said, and when it began. */
  #saying = { index: -1, seconds: 0, began: 0 };
  /** Lets the voice start. Set while it waits for the drawing. */
  #go: (() => void) | null = null;
  #patience: number | undefined;
  #opener: number | undefined;
  #turn = 0;

  constructor() {
    this.#player.onStart = (index, seconds) => this.#speaking(index, seconds);
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };
  read = () => this.room;
  #set(change: Partial<Room>) {
    this.room = { ...this.room, ...change };
    for (const listener of this.#listeners) listener();
  }

  /** A clean board. */
  begin(mode: Mode) {
    this.stop();
    this.#set(fresh(mode));
  }

  open(id: string, mode: Mode, exchanges: Exchange[]) {
    this.stop();
    const steps: Step[] = [];
    const pages: Page[] = [];
    for (const e of exchanges) {
      if (e.topic && e.kind !== "practice") pages.push(blank(e.topic, { board: e.board, state: e.board ? "ready" : e.kind === "question" ? "hidden" : "none" }));
      const page = pages.at(-1);
      if (page && e.kind === "practice") {
        const board = e.board ?? page.board;
        pages[pages.length - 1] = marked({ ...page, board, state: board ? "ready" : "none" }, e.marks);
      }
      steps.push({ key: ++keys, kind: e.kind, heard: e.heard, said: e.said ? [e.said] : [], cues: [], stronger: e.stronger, marks: e.marks, since: e.marks && e.kind === "practice" ? (pages.at(-1)?.since ?? null) : null, sources: e.sources, problem: null });
    }
    this.#set({ ...fresh(mode), sessionId: id, steps, pages, shown: Math.max(0, pages.length - 1) });
  }

  /** Brings the words back while answering. */
  peek = () => this.#set({ peeking: true });

  show = (shown: number) => this.#set({ shown, live: NOTHING });

  /** Gets the microphone's parts ready. It stays off until the tap. */
  warm = () => void prepare().catch(() => {});

  #hearing(level: number, seconds: number) {
    // The button says "listening" only once sound is really arriving.
    if (seconds > 0 && !this.room.ready && this.room.phase === "listening") this.#set({ ready: true });
    this.onLevel(level, seconds);
  }

  /** Puts the front page's question on the board. The microphone waits for its own tap. */
  tryIt(language: string) {
    this.begin("interview");
    this.#set({ free: { kind: "answer", language }, pages: [blank(TRY, { state: "hidden", inking: true })] });
  }

  /** A clean board for one question from someone signed out. */
  askFree(language: string) {
    this.begin("study");
    this.#set({ free: { kind: "question", language } });
  }

  /** One tap on the talk button: start, finish, or interrupt. */
  async talk(kind: "ask" | "practice") {
    // While the browser still asks about the microphone there is nothing to finish, so a tap takes the question back.
    if (this.room.phase === "listening") return this.#mic ? this.#mic.stop() : this.stop();
    this.stop();
    this.#player.unlock();
    const turn = this.#turn;
    this.#set({ phase: "listening", hearing: kind, invited: false, ready: false, peeking: false });
    // An answer is always about the latest question, so that is the drawing to say it from.
    if (kind === "practice") this.#set({ shown: Math.max(0, this.room.pages.length - 1) });
    api.wake();
    try {
      const mic = await listen({ quiet: QUIET[kind], longest: kind === "ask" || this.room.free ? MAX_CLIP_SECONDS : MAX_PRACTICE_SECONDS, onLevel: (level, seconds) => this.#hearing(level, seconds) });
      if (turn !== this.#turn) return mic.cancel();
      this.#mic = mic;
      const clips = await mic.done;
      if (turn !== this.#turn) return;
      this.#mic = null;
      if (!clips) return this.#fail(kind, "no_speech");
      const form = new FormData();
      for (const clip of clips) form.append("audio", clip);
      await this.#run(kind, form);
    } catch (error) {
      if (turn === this.#turn) this.#fail(kind, error instanceof MicError ? error.problem : "failed");
    }
  }

  ask(text: string) {
    this.stop();
    this.#player.unlock();
    const form = new FormData();
    form.append("text", text);
    return this.#run("ask", form, text);
  }

  /** Something tapped on another page. The lesson page starts it once it is open. */
  queued: (() => void) | null = null;
  queue(text: string) {
    this.#queue("study", () => void this.ask(text));
  }
  /** A question that comes back, because an earlier answer left parts of it out. */
  queueAgain(id: string) {
    this.#queue("interview", () => void this.question("again", id));
  }
  #queue(mode: Mode, start: () => void) {
    // Browsers only allow sound that starts with a tap, and this is the tap.
    this.#player.unlock();
    this.begin(mode);
    this.queued = start;
  }

  /** The interviewer's next question. */
  question(source: string, again = "") {
    this.stop();
    this.#player.unlock();
    const form = new FormData();
    form.append("source", source);
    if (again) form.append("again", again);
    return this.#run("question", form);
  }

  /** Reads a stronger answer aloud, for saying it along. */
  async readAloud({ key, stronger }: Step) {
    const { sessionId } = this.room;
    if (!sessionId) return;
    this.stop();
    this.#player.unlock();
    const turn = this.#turn;
    this.#set({ phase: "thinking", reading: key });
    this.#request = new AbortController();
    const form = new FormData();
    form.append("session", sessionId);
    form.append("answer", stronger);
    try {
      await streamLesson("/api/read", form, this.#request.signal, (event) => {
        // The words are on the page already.
        if (turn === this.#turn && event.type !== "say") this.#handle(event);
      });
      if (turn !== this.#turn) return;
      this.#request = null;
      await this.#player.finished();
    } catch (error) {
      if (turn !== this.#turn) return;
      this.#last({ problem: error instanceof ApiError ? error.code : "failed" });
    }
    if (turn === this.#turn) this.#rest();
  }

  /** Stops the microphone, the voice and the request. */
  stop = () => {
    this.#turn++;
    this.#mic?.cancel();
    this.#mic = null;
    this.#request?.abort();
    this.#request = null;
    this.#player.stop();
    this.#letGo();
    this.#dropCues();
    this.#set({ pages: this.room.pages.map((p) => (p.state === "waiting" ? { ...p, state: "none" as const } : p)) });
    this.#rest();
  };
  /** Nothing is happening any more, so whatever is on the board is shown whole. */
  #rest() {
    this.#set({ phase: "idle", hearing: null, live: NOTHING, sentence: null, reading: null, pages: this.room.pages.map((p) => (p.following ? { ...p, following: false } : p)) });
  }

  /** The page could not show a picture, so ask for a plain sketch instead. */
  async redraw(key: number) {
    const { sessionId } = this.room;
    if (!sessionId) return this.#page(key, { state: "none", board: null });
    this.#page(key, { state: "waiting" });
    const board = await api.redraw(sessionId).then(
      (r) => r.board,
      () => null,
    );
    this.#page(key, { board, state: board ? "ready" : "none", inking: true });
    if (board?.kind === "sketch" || !board) this.#letGo();
  }

  /** The voice holds back until the drawing it explains is on the page. */
  #holdVoice() {
    this.#letGo();
    this.#player.wait(new Promise<void>((go) => (this.#go = go)));
    // Until then the tutor says that a drawing is coming, so nobody sits in silence wondering if they were heard.
    const opener = window.setTimeout(() => void this.#player.interject(api.opener(this.room.free?.language ?? this.language, openers++ % OPENERS), () => opener === this.#opener), SOON);
    this.#opener = opener;
  }
  #letGo() {
    this.#noOpener();
    clearTimeout(this.#patience);
    this.#patience = undefined;
    this.#go?.();
    this.#go = null;
  }
  #noOpener() {
    clearTimeout(this.#opener);
    this.#opener = undefined;
  }
  /** A diagram or chart has finished drawing itself. */
  drawn = (key: number) => {
    if (key === this.room.pages.at(-1)?.key) this.#letGo();
  };

  /** Plays a recorded lesson with the same board and voice as a live one. Scenes before `from` are shown but not played, and `from` starts with the tutor. */
  async play(scenes: Scene[], clip: (name: string) => Promise<ArrayBuffer | null>, from = 0) {
    this.begin("study");
    this.#player.unlock();
    const turn = this.#turn;
    const gone = () => turn !== this.#turn;
    const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    // Everything is fetched at once, so there is no wait between sentences.
    const voices = scenes.map((s, i) => ({ learner: from && i <= from ? null : clip(s.voice), tutor: i < from ? [] : s.clips.map(clip) }));
    for (const [i, { kind, heard, events }] of scenes.entries()) {
      const { learner, tutor } = voices[i]!;
      this.#step(kind, "");
      if (learner) {
        this.#set({ phase: "listening", hearing: kind, peeking: false });
        this.#player.add({ index: -1, audio: learner });
        await learner.catch(() => null);
        await pause(600);
        if (gone()) return;
      }
      this.#last({ heard });
      await this.#player.finished();
      if (gone()) return;
      this.#set({ phase: "thinking", hearing: null });
      if (i < from) {
        for (const event of events) if (event.type !== "audio") this.#handle(event);
        continue;
      }
      await pause(700);
      if (gone()) return;
      for (const event of events) {
        if (event.type === "audio") this.#player.add({ index: event.index, audio: tutor[event.index]! });
        else this.#handle(event);
        if (event.type === "marks") await pause(1200);
        if (gone()) return;
      }
      await this.#player.finished();
      if (gone()) return;
    }
    this.#rest();
  }

  async #run(kind: Exchange["kind"], form: FormData, text = "") {
    const turn = this.#turn;
    form.append("language", this.room.free?.language ?? this.language);
    if (this.room.sessionId) form.append("session", this.room.sessionId);
    this.#step(kind, text);
    this.#set({ phase: "thinking", hearing: null, invited: false });
    this.#request = new AbortController();
    try {
      await streamLesson(this.room.free ? (this.room.free.kind === "answer" ? "/api/try" : "/api/ask") : kind === "ask" ? "/api/turn" : kind === "practice" ? "/api/practice" : "/api/question", form, this.#request.signal, (event) => {
        if (turn === this.#turn) this.#handle(event);
      });
      if (turn !== this.#turn) return;
      this.#request = null;
      await this.#player.finished();
      if (turn === this.#turn) this.#rest();
    } catch (error) {
      if (turn !== this.#turn) return;
      this.#last({ problem: error instanceof ApiError ? error.code : "failed" });
      this.stop();
    }
  }

  #handle(event: LessonEvent) {
    const { pages, steps } = this.room;
    const last = steps.at(-1)!;
    switch (event.type) {
      case "session":
        if (this.room.sessionId !== event.id) {
          this.#set({ sessionId: event.id });
          this.onSession(event.id);
        }
        return;
      case "heard":
        return this.#last({ heard: event.text });
      case "topic": {
        const page = blank(event.topic, { state: event.drawing ? "waiting" : "hidden", inking: true, following: true });
        if (event.drawing) this.#holdVoice();
        return this.#set({ pages: [...pages, page], shown: pages.length });
      }
      case "board": {
        const page = pages.at(-1);
        // A second try that fails leaves the earlier picture up.
        if (page) this.#page(page.key, event.board ? { board: event.board, state: "ready", inking: true } : { state: page.board ? "ready" : "none" });
        const go = this.#go;
        this.#noOpener();
        if (!event.board) this.#letGo();
        // Diagrams and charts say themselves when they are done.
        else if (event.board.kind === "sketch") setTimeout(() => go === this.#go && this.#letGo(), INKING);
        return;
      }
      case "sources":
        return this.#last({ sources: event.names });
      case "say":
        return this.#last({ said: [...last.said, event.text], cues: [...last.cues, event.cues] });
      case "cues": {
        this.#last({ cues: last.cues.with(event.index, event.cues) });
        // It may come when the sentence has already begun.
        if (this.room.sentence === event.index) this.#point();
        return;
      }
      case "audio":
        if (this.#go) this.#patience ??= window.setTimeout(() => this.#letGo(), PATIENCE);
        return this.#player.add({ index: event.index, audio: Promise.resolve(event.mp3 ? fromBase64(event.mp3) : null) });
      case "practice":
        return this.#set({ invited: true });
      case "marks": {
        const page = pages.at(-1) && marked(pages.at(-1)!, event.marks);
        if (page) this.#page(page.key, page);
        this.#set({ shown: pages.length - 1 });
        return this.#last({ marks: event.marks, since: page?.since ?? null });
      }
      case "stronger":
        return this.#last({ stronger: event.text });
      case "minutes":
        return this.onMinutes(event.secondsLeft);
      case "error":
        this.#last({ problem: event.code });
        this.#letGo();
        this.#set({ pages: this.room.pages.map((p) => (p.state === "waiting" ? { ...p, state: "none" } : p)) });
    }
  }

  /** A sentence starts: light it up, and point at the parts it is about. */
  #speaking(index: number, seconds: number) {
    // The learner's own recording in a sample.
    if (index < 0) return;
    this.#saying = { index, seconds, began: performance.now() };
    this.#set({ phase: "speaking", sentence: index, live: NOTHING });
    // A stronger answer is read for its sound, so the board stays still.
    if (this.room.reading === null) this.#point();
  }
  #point() {
    this.#dropCues();
    const { pages, steps } = this.room;
    const { index, seconds, began } = this.#saying;
    const board = pages.at(-1)?.board;
    if (!board || board.kind === "chart") return;
    const step = steps.at(-1);
    const cues = step?.cues[index] ?? cuesFor(step?.said[index] ?? "", board.kind === "sketch" ? shapesOf(board.drawing) : labelsOf(board.code).map((t) => ({ id: t.ids[0]!, label: t.label })));
    if (!cues.length) return this.#set({ live: NOTHING });
    const pointAt = (at: number) => this.#set({ live: cues.filter((c) => c.at === at).map((c) => c.id) });
    const wait = (at: number) => at * seconds * 1000 - (performance.now() - began);
    const moments = [...new Set(cues.map((c) => c.at))].sort((a, b) => a - b);
    // What is due is pointed at in the same step as the sentence, so the board never shows a moment of nothing in between.
    const due = moments.findLast((at) => wait(at) <= 0);
    if (due !== undefined) pointAt(due);
    for (const at of moments) {
      if (due !== undefined && at <= due) continue;
      const timer = window.setTimeout(() => {
        this.#cues.delete(timer);
        pointAt(at);
      }, wait(at));
      this.#cues.add(timer);
    }
  }
  #dropCues() {
    for (const timer of this.#cues) clearTimeout(timer);
    this.#cues.clear();
  }

  #fail(kind: Exchange["kind"], problem: Problem) {
    this.#step(kind, "");
    this.#last({ problem });
    this.#set({ phase: "idle", hearing: null });
  }
  #step(kind: Exchange["kind"], heard: string) {
    // A failed try makes way for the next one.
    const kept = this.room.steps.filter((s) => !s.problem || s.said.length || s.heard);
    const pages = this.room.pages.map((p) => (p.following ? { ...p, following: false } : p));
    // Whatever was being said is over, or the page would go on following that sentence.
    this.#dropCues();
    this.#set({ live: NOTHING, sentence: null, pages, steps: [...kept, { key: ++keys, kind, heard, said: [], cues: [], stronger: "", marks: null, since: null, sources: [], problem: null }] });
  }
  #last(change: Partial<Step>) {
    const { steps } = this.room;
    this.#set({ steps: [...steps.slice(0, -1), { ...steps.at(-1)!, ...change }] });
  }
  #page(key: number, change: Partial<Page>) {
    this.#set({ pages: this.room.pages.map((p) => (p.key === key ? { ...p, ...change } : p)) });
  }
}
