// One turn of a study session: hear the learner, find the facts, answer aloud, and put a picture on the board.
import type { Language } from "../shared/languages";
import { isAboutAI, titleOf, type Board, type LessonEvent, type Topic } from "../shared/lesson";
import { isShape } from "../shared/drawing";
import { takeSentences } from "../shared/sentences";
import { aim } from "./aim";
import { chart, mermaid, sketch, type MermaidKind, type Subject } from "./draw";
import { AI, byId, closest, drawingFor, examplesFor, isAI, topicFor, type Known } from "./knowledge";
import { factsFor } from "./facts";
import type { Message, Question, Sarvam } from "./sarvam";
import type { Passage } from "./store";
import { termsFor } from "./terms";

export type Send = (event: LessonEvent) => void;
export interface Clip {
  wav: Uint8Array<ArrayBuffer>;
  seconds: number;
}
export interface Learner {
  language: Language;
  goal: string;
  /** What their resume says, in a few sentences, or "". */
  background: string;
  search: (embedding: number[], most: number) => Promise<Passage[]>;
}
/** Where the session stands. */
export interface Before {
  topic: Topic | null;
  board: Board | null;
  /** What the tutor said about the topic. */
  explanation: string;
  history: Message[];
}
export interface Turn extends Before {
  learner: Learner;
  /** What the learner said, or text when they tapped a part of the drawing or a suggested question. */
  clip?: Clip;
  text?: string;
}

/** Long enough for a 90-second answer in any script. */
const ANSWER_TOKENS = 1100;
/** A match this close is the same question, whatever subject it seems to belong to. */
const SAME_QUESTION = 0.9;
/** How sure Prism must be about where a question belongs. In a trial, questions off the drawing scored 0.95 and up, and unclear ones 0.65 and down. */
const SURE = 0.8;

function instructions({ language, goal, background }: Learner, notes: Pick<Known, "question" | "answer">[], passages: Passage[], onBoard: string): string {
  const { name, script } = language;
  const voice =
    name === "English"
      ? "Speak plain, warm English, the way someone who knows the subject well explains it to a friend."
      : `Speak ${name}, the way people in India really talk: everyday spoken ${name} written in ${script} script, never formal or textbook ${name}. Keep every technical term in English, in English letters (photosynthesis, interest rate, embedding, latency). Never translate a technical term and never write ${name} in English letters.`;
  return `You are the tutor in Bolo Board. You teach any subject: science, maths, computing, AI, medicine, business, history, a skill, whatever they ask. Afterwards the learner will explain it in English themselves, in an interview, an exam or at work. You explain the answer out loud while a diagram of it appears beside you.

${voice}

When they ask a question:
- The first sentence answers it directly.
- Then say how it works, one step after another, naming each part with the English word an expert would use.
- Finish with one concrete example, trade-off or common mistake.
- Seven to nine short sentences, 90 to 120 words in total.
When they ask more about the same topic, or about one part of the diagram, answer just that in three to five short sentences.

This is speech. Use short sentences of under 20 words. No lists, headings, symbols, formulas, code or links. Say a formula in words. Do not greet them, do not praise the question, and do not end by offering more help.
Examples come from everyday life that anyone, anywhere, would recognise. Never assume the learner's country, currency or exam board unless they name it. Say only what you are sure is true. Say a name, date, score or number only when it is in your notes or you are certain of it. Never say what they may be asked next. Never invent a number, a paper or a product.
If they ask what to do about their own health, legal trouble or money, explain how the thing works in general and say in one sentence who to see about their own case. If an answer would help someone hurt people, say in one sentence that you cannot teach that.
If you cannot tell what they meant, ask them to say it again, in one sentence.${goal ? `\n\nThey are preparing for: ${goal}` : ""}${background ? `\n\nTheir background, from their resume. Use it to pick an example they would recognise, when one fits:\n${background}` : ""}${
    onBoard ? `\n\nOn the board now: ${onBoard}\nUse these names for the parts as you explain, so they can follow along.` : ""
  }${notes.length ? `\n\nNotes to teach from. Use what fits the question and ignore the rest. Never mention that you have notes.\n\n${notes.map((n) => `Question: ${n.question}\n${n.answer.slice(0, 2600)}`).join("\n\n")}` : ""}${
    passages.length ? `\n\nFrom files the learner uploaded. When you use one, say it is from their file.\n\n${passages.map((p) => `File ${p.file}:\n${p.text}`).join("\n\n")}` : ""
  }`;
}

/** What the tutor should know is on the board: its title and the names of its parts. */
export const describe = (board: Board | null) =>
  !board ? "" : board.kind === "sketch" ? `${board.drawing.title}. Parts: ${board.drawing.items.filter(isShape).map((s) => s.label.replaceAll("\n", " ")).join(", ")}` : titleOf(board);

/** Everything written on the board, stages, arrows and small print included, so that a follow-up can be checked against it. */
function written(board: Board | null): string {
  if (!board) return "nothing yet";
  if (board.kind !== "sketch") return `${board.title}. ${board.caption}${board.kind === "mermaid" ? `\n${board.code.slice(0, 1500)}` : ""}`;
  const { title, caption, items } = board.drawing;
  const words = items.flatMap((i): string[] =>
    isShape(i) ? [[i.label, ...(i.lines ?? [])].join(", ")] : i.kind === "panel" ? [[i.label, ...i.rows].join(", ")] : i.kind === "strip" ? [i.cells.join(", ")] : i.kind === "text" ? [i.text] : i.kind === "region" || i.kind === "arrow" ? (i.label ? [i.label] : []) : [],
  );
  return `${title}. ${caption}\nIt shows: ${words.join("; ").replaceAll("\n", " ")}`;
}
/** A tap on the drawing asks about a part by its name, so that part is there for certain. */
const names = (board: Board | null, text: string) => board?.kind === "sketch" && board.drawing.items.filter(isShape).some((s) => text.includes(`"${s.label.replaceAll("\n", " ")}"`));

const QUESTIONS = {
  kind: {
    type: "choice",
    instructions: "What does the learner want from the tutor now?",
    criteria: {
      new_question: "Asks about a topic, in any subject, that is not the one on the board",
      follow_up: "Asks more about the topic on the board, or about one part of it",
      redraw: "Asks for another diagram, chart or picture of the topic on the board",
      practice: "Wants to try saying the answer themselves",
      chat: "A greeting, thanks, an unclear sound, or small talk with nothing to explain",
    },
  },
  place: {
    type: "choice",
    instructions: "Where is the answer to the learner's question, compared with what `drawing` shows?",
    criteria: {
      on_it: "On the drawing: the question is about something it names, why a step in it happens or fails, or it asks for an example, a simpler version or more detail",
      off_it: "Not on the drawing: the question is about another process or other things that it does not name, so a teacher would draw a new picture",
    },
  },
  subject: {
    type: "choice",
    instructions: "Which subject is the learner's question about?",
    criteria: {
      [AI]: "AI, machine learning, language models, RAG, AI agents, and building or running AI systems",
      "Software and computing": "Programming, databases, networks, operating systems and other computing that is not AI",
      Science: "Physics, chemistry, biology, space, the earth, and how machines and devices work",
      Maths: "Arithmetic, algebra, geometry, calculus, probability and statistics",
      "Health and medicine": "The body, illness, treatment, nursing and medicine",
      "Business and money": "Companies, marketing, accounts, tax, banking, investing and economics",
      "History and society": "History, politics, law, geography and culture",
      "Language and writing": "Grammar, words, literature and writing",
      "Skills and work": "Jobs, interviews, crafts, cooking, sport, music and other everyday skills",
    },
  },
  picture: {
    type: "choice",
    instructions: "Which picture would explain this best?",
    criteria: {
      system: "What something is, how it works, its parts or steps, where it fails, two things side by side, or a flowchart",
      sequence: "The question is about the order of calls between a few parties, such as an API call or a tool call",
      states: "One thing moving between named states",
      overview: "The kinds or branches of a broad subject, with no flow between them",
      curve: "How one number changes with another, such as temperature, loss or cost",
      named: "The learner names a kind of diagram: class, ER, timeline, Gantt or quadrant",
    },
  },
} satisfies Record<string, Question>;

export async function teach(turn: Turn, sarvam: Sarvam, send: Send): Promise<void> {
  const { learner, clip, history, board } = turn;
  // AI words help an AI question and get in the way of others: "GST" was once heard as "KV cache".
  const aboutAI = turn.topic ? isAI(turn.topic.area) || isAboutAI(learner.goal) : !learner.goal || isAboutAI(learner.goal);
  const text = clip ? await sarvam.transcribe(clip.wav, clip.seconds, learner.language.code, termsFor(board, aboutAI)) : (turn.text ?? "");
  if (!text) return send({ type: "error", code: "no_speech" });
  send({ type: "heard", text });

  const state = { on_the_board: board ? titleOf(board) : "nothing yet", drawing: written(board), learner_said: text };
  const [embedding, { kind, picture, subject: about, place }] = await Promise.all([
    // Without it the tutor still teaches, only without the written notes and the learner's files.
    sarvam.embed(text).catch((error): null => {
      console.error("Matching failed:", error instanceof Error ? error.message : error);
      return null;
    }),
    sarvam.decide(state, QUESTIONS),
  ]);
  const placed = names(board, text) ? "on_it" : (place.confidence ?? 1) >= SURE ? place.choice : undefined;
  // A question about a part of the drawing keeps the drawing, even when it sounds like a new one.
  const wants = kind.choice === "new_question" && board && turn.topic && placed === "on_it" ? "follow_up" : (kind.choice ?? "new_question");
  if (wants === "practice" && turn.topic) return send({ type: "practice" });
  const redraw = wants === "redraw" && turn.topic !== null;
  const isNew = wants === "new_question" || (wants !== "chat" && !turn.topic);
  // "How does the water get up there?" can follow a drawing that has no roots or stem. That needs a page of its own.
  const movedOn = wants === "follow_up" && turn.topic !== null && board !== null && placed === "off_it";

  const area = about.choice ?? AI;
  // The set is only about AI, and "What is recursion?" would otherwise find an answer about AI that improves itself.
  const near = (embedding ? closest(embedding, 8) : []).filter((m) => area === AI || m.score >= SAME_QUESTION);
  let matches = near.slice(0, 3);
  let passages = wants === "chat" || !embedding ? [] : await learner.search(embedding, 3);
  // "How does an LLM work?" sits closest to "How does vLLM work?", so the nearest few with a diagram are each checked and the best fit wins.
  const drawn = isNew ? near.filter((m) => drawingFor(m.id)).slice(0, 3) : [];
  let fits: Known | undefined;
  if (drawn.length || passages.length) {
    const checks: Record<string, Question> = Object.fromEntries([
      ...passages.map((p, i): [string, Question] => [`passage${i}`, { type: "noul", instructions: `Would this passage help to answer the learner?\n${p.text}` }]),
      ...drawn.map((m, i): [string, Question] => [`fits${i}`, { type: "noul", instructions: `Would a diagram called "${drawingFor(m.id)!.title}", drawn for the question "${m.question}", answer what the learner asked?` }]),
    ]);
    const checked = await sarvam.decide<Record<string, Question>>(state, checks);
    passages = passages.filter((_, i) => (checked[`passage${i}`]?.noul ?? 0) >= 0.6);
    const score = (i: number) => checked[`fits${i}`]?.noul ?? 0;
    const best = drawn.map((_, i) => i).toSorted((x, y) => score(y) - score(x))[0];
    if (best !== undefined && score(best) >= 0.5) fits = drawn[best];
    if (fits) matches = [near.find((m) => m.id === fits!.id)!, ...matches.filter((m) => m.id !== fits!.id)];
    // Its notes answer another question, unless nothing else is close.
    else if (matches.length > 1 && matches[0]!.id === drawn[0]?.id) matches = matches.slice(1);
  }
  const ready = fits && drawingFor(fits.id);

  let notes: Known[] = matches.slice(0, 2);
  // "And why is that slow?" matches nothing by itself, so a follow-up keeps the notes the topic started with.
  const current = turn.topic && byId(turn.topic.id);
  if (!isNew && current) notes = [current, ...notes.filter((n) => n.id !== current.id)].slice(0, 2);
  if (passages.length) send({ type: "sources", names: [...new Set(passages.map((p) => p.file))] });

  const topic: Topic | null = isNew ? (notes[0] ? topicFor(notes[0]) : { id: "", question: text, area }) : movedOn ? { id: "", question: text, area: turn.topic!.area || area } : turn.topic;
  let onBoard = isNew || movedOn ? null : board;
  if (isNew) {
    send({ type: "topic", topic: topic!, drawing: true });
    if (ready) {
      onBoard = { kind: "sketch", drawing: ready };
      send({ type: "board", board: onBoard });
    }
  } else if (redraw || movedOn) send({ type: "topic", topic: topic!, drawing: true });

  // Our own sketch suits almost everything, so another kind is used only when it is clearly the better one.
  const kindOfPicture = (picture.confidence ?? 1) >= 0.6 ? (picture.choice ?? "system") : "system";
  const mustDraw = redraw || movedOn || (isNew && !ready);
  const subject = { question: isNew ? text : `${turn.topic!.question}\nThe learner now asks: ${text}`, examples: embedding && isAI(topic?.area ?? area) ? examplesFor(embedding) : [] };
  const toDraw = movedOn ? `${text}\n(Asked during a lesson on "${turn.topic!.question}". Draw only what answers the new question.)` : subject.question;
  // What the voice will be pointing at, once it is known.
  let show = (_: Board | null) => {};
  const inView = mustDraw ? new Promise<Board | null>((resolve) => (show = resolve)) : Promise.resolve(onBoard);
  const drawFrom = (facts: string) =>
    drawPicture(kindOfPicture, { ...subject, question: toDraw, notes: facts }, sarvam).then((b) => {
      send({ type: "board", board: b });
      show(b);
    });
  // With written notes the drawing can start at once. Otherwise it waits to hear what the tutor says.
  // Outside the written set, short facts are written first, so the voice and the drawing say the same true things.
  const facts = !notes.length && wants !== "chat" && !passages.length ? await factsFor(subject.question, sarvam) : { text: "", from: [] };
  if (facts.from.length) send({ type: "sources", names: facts.from });
  const teachFrom = facts.text ? [{ question: subject.question, answer: facts.text }] : notes;
  // The notes a moved-on follow-up keeps are about the earlier question, so they are not what to draw.
  const early = mustDraw && teachFrom[0] && !(movedOn && !facts.text) ? drawFrom(teachFrom[0].answer.slice(0, 2400)) : null;

  const messages: Message[] = [{ role: "system", content: instructions(learner, teachFrom, passages, describe(onBoard)) }, ...history, { role: "user", content: text }];
  const { said, finished } = await speakAnswer(messages, new Speech(sarvam, learner.language, send, inView));
  await Promise.all([finished, early, mustDraw && !early && drawFrom(said)]);
}

/** Speaks an answer while it is still being written. */
async function speakAnswer(messages: Message[], speech: Speech): Promise<{ said: string; finished: Promise<unknown> }> {
  let waiting = "";
  let said = "";
  for await (const piece of speech.sarvam.write(messages, ANSWER_TOKENS)) {
    said += piece;
    const { ready, rest } = takeSentences(waiting + piece);
    waiting = rest;
    for (const sentence of ready) speech.say(sentence);
  }
  if (waiting.trim()) speech.say(waiting.trim());
  return { said, finished: speech.finished() };
}

/** Draws the kind of picture that suits the subject. A picture that fails becomes a plain sketch. */
export async function drawPicture(kind: string, subject: Subject, sarvam: Sarvam): Promise<Board | null> {
  const options = { key: sarvam.key, fetch: sarvam.request, signal: sarvam.signal, count: sarvam.countDrawing.bind(sarvam) };
  try {
    if (kind === "curve") {
      const board = await chart(subject, options);
      if (board) return board;
    } else if (kind !== "system") {
      const board = await mermaid(kind as MermaidKind, subject, options);
      if (board) return board;
    }
    const drawing = await sketch(subject, options);
    if (drawing) return { kind: "sketch", drawing };
    // A map of the subject is still better than an empty board.
    return await mermaid("overview", subject, options);
  } catch (error) {
    // The voice carries on without a picture.
    console.error("Drawing failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** How fast the tutor talks, near enough. */
const LETTERS_A_SECOND = 14;

/** Speaks sentences side by side but hands them over in order, each with what to point at on the board. */
export class Speech {
  #count = 0;
  #inOrder: Promise<void> = Promise.resolve();
  #pointing: Promise<void>[] = [];
  #before = "";
  #letters = 0;

  constructor(
    readonly sarvam: Sarvam,
    readonly language: Language,
    readonly send: Send,
    readonly board: Promise<Board | null> = Promise.resolve(null),
  ) {}

  say(text: string) {
    const index = this.#count++;
    this.send({ type: "say", index, text });
    // Guessed from the letters, since every sentence is asked for before the first has come back.
    const late = this.#letters / LETTERS_A_SECOND >= this.sarvam.voiceLeft;
    this.#letters += text.length;
    const clip = late ? Promise.resolve(null) : this.sarvam.speak(text, this.language.code).catch((error) => {
      console.error("Speech failed:", error instanceof Error ? error.message : error);
      return null;
    });
    this.#inOrder = this.#inOrder.then(async () => this.send({ type: "audio", index, mp3: await clip }));
    if (!late) this.#pointing.push(this.#point(index, text, this.#before));
    this.#before = text;
  }
  async #point(index: number, text: string, before: string) {
    const board = await this.board;
    if (!board || board.kind === "chart") return;
    await aim(text, before, board, this.sarvam).then(
      (cues) => this.send({ type: "cues", index, cues }),
      // The page then goes by the words.
      (error) => console.error("Pointing failed:", error instanceof Error ? error.message : error),
    );
  }
  finished = () => Promise.all([this.#inOrder, ...this.#pointing]);
}
