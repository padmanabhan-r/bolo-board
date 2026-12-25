// One turn of a study session: hear the learner, find the facts, answer aloud, and put a picture on the board.
import type { Language } from "../shared/languages";
import { titleOf, type Board, type LessonEvent, type Topic } from "../shared/lesson";
import { isShape } from "../shared/drawing";
import { takeSentences } from "../shared/sentences";
import { chart, mermaid, sketch, type MermaidKind, type Subject } from "./draw";
import { byId, closest, drawingFor, examplesFor, topicFor, type Known } from "./knowledge";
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

function instructions({ language, goal, background }: Learner, notes: Known[], passages: Passage[], onBoard: string): string {
  const { name, script } = language;
  const voice =
    name === "English"
      ? "Speak plain, warm Indian English, the way a good senior engineer explains something to a friend."
      : `Speak ${name}, the way engineers in India really talk: everyday spoken ${name} written in ${script} script, never formal or textbook ${name}. Keep every technical term in English, in English letters (embedding, vector index, latency, token). Never translate a technical term and never write ${name} in English letters.`;
  return `You are the tutor in Bolo Board. The learner is preparing for AI engineering interviews, which are held in English. You explain the answer out loud while a diagram of it appears beside you.

${voice}

When they ask a question:
- The first sentence answers it directly.
- Then say how it works, one step after another, naming each part with the English word an interviewer would use.
- Finish with one concrete example, trade-off or failure that an interviewer is likely to ask about next.
- Seven to nine short sentences, 90 to 120 words in total.
When they ask more about the same topic, or about one part of the diagram, answer just that in three to five short sentences.

This is speech. Use short sentences of under 20 words. No lists, headings, symbols, formulas, code or links. Say a formula in words. Do not greet them, do not praise the question, and do not end by offering more help.
Say only what you are sure is true. Never invent a number, a paper or a product.
If they ask about something other than AI, software or interviews, say in one sentence that you teach AI engineering, and suggest one question they could ask instead.
If you cannot tell what they meant, ask them to say it again, in one sentence.${goal ? `\n\nThey are preparing for: ${goal}` : ""}${background ? `\n\nTheir background, from their resume. Use it to pick an example they would recognise, when one fits:\n${background}` : ""}${
    onBoard ? `\n\nOn the board now: ${onBoard}\nUse these names for the parts as you explain, so they can follow along.` : ""
  }${notes.length ? `\n\nNotes to teach from. Use what fits the question and ignore the rest. Never mention that you have notes.\n\n${notes.map((n) => `Question: ${n.question}\n${n.answer.slice(0, 2600)}`).join("\n\n")}` : ""}${
    passages.length ? `\n\nFrom files the learner uploaded. When you use one, say it is from their file.\n\n${passages.map((p) => `File ${p.file}:\n${p.text}`).join("\n\n")}` : ""
  }`;
}

/** What the tutor should know is on the board: its title and the names of its parts. */
export const describe = (board: Board | null) =>
  !board ? "" : board.kind === "sketch" ? `${board.drawing.title}. Parts: ${board.drawing.items.filter(isShape).map((s) => s.label.replaceAll("\n", " ")).join(", ")}` : titleOf(board);

const QUESTIONS = {
  kind: {
    type: "choice",
    instructions: "What does the learner want from the tutor now?",
    criteria: {
      new_question: "Asks about a technical topic that is not the one on the board",
      follow_up: "Asks more about the topic on the board, or about one part of it",
      redraw: "Asks for another diagram, chart or picture of the topic on the board",
      practice: "Wants to try saying the answer themselves",
      chat: "A greeting, thanks, an unclear sound, or something that is not about AI, software or interviews",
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
  const text = clip ? await sarvam.transcribe(clip.wav, clip.seconds, learner.language.code, termsFor(board)) : (turn.text ?? "");
  if (!text) return send({ type: "error", code: "no_speech" });
  send({ type: "heard", text });

  const state = { on_the_board: board ? titleOf(board) : "nothing yet", learner_said: text };
  const [embedding, { kind, picture }] = await Promise.all([sarvam.embed(text), sarvam.decide(state, QUESTIONS)]);
  const wants = kind.choice ?? "new_question";
  if (wants === "practice" && turn.topic) return send({ type: "practice" });
  const redraw = wants === "redraw" && turn.topic !== null;
  const isNew = wants === "new_question" || (wants !== "chat" && !turn.topic);

  let matches = closest(embedding, 3);
  let passages = wants === "chat" ? [] : await learner.search(embedding, 3);
  // A near tie goes to the question that already has a diagram.
  const drawn = isNew ? matches.find((m) => drawingFor(m.id) && m.score >= matches[0]!.score - 0.03) : undefined;
  if (drawn || passages.length) {
    const checks: Record<string, Question> = Object.fromEntries(
      passages.map((p, i): [string, Question] => [`passage${i}`, { type: "noul", instructions: `Would this passage help to answer the learner?\n${p.text}` }]),
    );
    if (drawn) checks["fits"] = { type: "noul", instructions: `Would a diagram called "${drawingFor(drawn.id)!.title}", drawn for the question "${drawn.question}", answer what the learner asked?` };
    const checked = await sarvam.decide<Record<string, Question>>(state, checks);
    passages = passages.filter((_, i) => (checked[`passage${i}`]?.noul ?? 0) >= 0.6);
    if (drawn && (checked["fits"]?.noul ?? 0) >= 0.5) matches = [drawn, ...matches.filter((m) => m !== drawn)];
    else if (drawn) matches = matches.filter((m) => m !== drawn);
  }
  const ready = isNew && matches[0] && matches[0] === drawn ? drawingFor(matches[0].id) : undefined;

  let notes: Known[] = matches.slice(0, 2);
  // "And why is that slow?" matches nothing by itself, so a follow-up keeps the notes the topic started with.
  const current = turn.topic && byId(turn.topic.id);
  if (!isNew && current) notes = [current, ...notes.filter((n) => n.id !== current.id)].slice(0, 2);
  if (passages.length) send({ type: "sources", names: [...new Set(passages.map((p) => p.file))] });

  const topic: Topic | null = isNew ? (notes[0] ? topicFor(notes[0]) : { id: "", question: text, area: "" }) : turn.topic;
  let onBoard = isNew ? null : board;
  if (isNew) {
    send({ type: "topic", topic: topic!, drawing: true });
    if (ready) {
      onBoard = { kind: "sketch", drawing: ready };
      send({ type: "board", board: onBoard });
    }
  } else if (redraw) send({ type: "topic", topic: topic!, drawing: true });

  // Our own sketch suits almost everything, so another kind is used only when it is clearly the better one.
  const kindOfPicture = (picture.confidence ?? 1) >= 0.6 ? (picture.choice ?? "system") : "system";
  const mustDraw = redraw || (isNew && !ready);
  const subject = { question: isNew ? text : `${turn.topic!.question}\nThe learner now asks: ${text}`, examples: examplesFor(embedding) };
  const drawFrom = (facts: string) => drawPicture(kindOfPicture, { ...subject, notes: facts }, sarvam).then((b) => send({ type: "board", board: b }));
  // With written notes the drawing can start at once. Otherwise it waits to hear what the tutor says.
  const early = mustDraw && notes[0] ? drawFrom(notes[0].answer.slice(0, 2400)) : null;

  const messages: Message[] = [{ role: "system", content: instructions(learner, notes, passages, describe(onBoard)) }, ...history, { role: "user", content: text }];
  const { said, finished } = await speakAnswer(messages, sarvam, learner.language, send);
  await Promise.all([finished, early, mustDraw && !early && drawFrom(said)]);
}

/** Speaks an answer while it is still being written. */
async function speakAnswer(messages: Message[], sarvam: Sarvam, language: Language, send: Send): Promise<{ said: string; finished: Promise<void> }> {
  const speech = new Speech(sarvam, language, send);
  let waiting = "";
  let said = "";
  for await (const piece of sarvam.write(messages, ANSWER_TOKENS)) {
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

/** Speaks sentences side by side but hands them over in order. */
export class Speech {
  #count = 0;
  #inOrder: Promise<void> = Promise.resolve();

  constructor(
    readonly sarvam: Sarvam,
    readonly language: Language,
    readonly send: Send,
  ) {}

  say(text: string) {
    const index = this.#count++;
    this.send({ type: "say", index, text });
    const clip = this.sarvam.speak(text, this.language.code).catch((error) => {
      console.error("Speech failed:", error instanceof Error ? error.message : error);
      return null;
    });
    this.#inOrder = this.#inOrder.then(async () => this.send({ type: "audio", index, mp3: await clip }));
  }
  finished = () => this.#inOrder;
}
