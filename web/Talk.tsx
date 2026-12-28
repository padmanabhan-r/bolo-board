// What was said, in balloons, and the button to talk.
import { added, bySentence, withoutLastSpace } from "../shared/added";
import { Fragment, useEffect, useRef, useState } from "react";
import { MAX_CLIP_SECONDS, MAX_PRACTICE_SECONDS, WIKIPEDIA, type Marks } from "../shared/lesson";
import { sentencesOf } from "../shared/sentences";
import type { Since } from "../shared/tries";
import { LONG, tipFor, type Voice } from "../shared/voice";
import { Icon } from "./Icons";
import { fromMemory, type Lesson, type Room, type Step } from "./room";
import { api } from "./api";
import { languageFor } from "../shared/languages";
import { PROBLEMS, SPEAK_ONLY, problemOf } from "./words";
import { glide } from "./motion";

export function Conversation({ room, lesson, language, greeting }: { room: Room; lesson?: Lesson; language: string; greeting?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const last = room.steps.at(-1);
  const covered = fromMemory(room);
  const speaking = room.sentence !== null;
  const read = useRef(false);
  // Follows the sentence being spoken. Between sentences it keeps the newest thing in view.
  useEffect(() => {
    const view = box.current;
    if (!view) return;
    // After a stronger answer was read aloud, the page stays where they are reading.
    const wasRead = read.current;
    read.current = room.reading !== null;
    const now = view.querySelector<HTMLElement>(".now");
    if (now) {
      const from = now.getBoundingClientRect();
      const to = view.getBoundingClientRect();
      // Advice follows the marks, so it moves up only as far as it must and the marks stay in sight.
      const top = last?.marks ? from.bottom + 12 - to.bottom : from.top + from.height / 2 - (to.top + to.height * 0.45);
      if (!last?.marks || top > 0 || from.top < to.top) view.scrollBy({ top, behavior: glide() });
    } else if (!speaking && !wasRead) {
      // After an answer the marks come first, with the advice below them.
      const marks = last?.marks ? [...view.querySelectorAll<HTMLElement>(".result")].at(-1) : null;
      view.scrollTo({ top: marks ? marks.offsetTop - 8 : view.scrollHeight, behavior: glide() });
    }
  }, [room.sentence, speaking, room.steps.length, last?.heard, last?.marks, last?.problem]);
  return (
    <div className={`talk${covered ? " covered-up" : ""}`} role="log" aria-label="Conversation" ref={box}>
      {greeting && !room.steps.length && (
        <div className="balloon tutor hello" lang={language}>
          <p>{greeting}</p>
        </div>
      )}
      {room.steps.map((step, i) => (
        <Exchange key={step.key} step={step} covered={covered} lesson={lesson} session={i < room.steps.length - 1 || room.phase === "idle" || room.reading !== null ? room.sessionId : null} language={language} reading={room.reading === step.key ? (room.sentence ?? -1) : null} speaking={i === room.steps.length - 1 && room.reading === null ? room.sentence : null} busy={i === room.steps.length - 1 && room.phase === "thinking"} />
      ))}
    </div>
  );
}

interface ExchangeProps {
  step: Step;
  /** The words are hidden while an answer is said from memory, from a screen reader too. */
  covered: boolean;
  lesson?: Lesson;
  session: string | null;
  language: string;
  speaking: number | null;
  /** The sentence of the stronger answer being read aloud. -1 while the voice is on its way. */
  reading: number | null;
  busy: boolean;
}
function Exchange({ step, covered, lesson, session, language, speaking, reading, busy }: ExchangeProps) {
  const { kind, heard, said, marks, since, sources, stronger, problem } = step;
  return (
    <>
      {kind !== "question" && (heard || busy) && (
        <p className={`balloon you${heard ? "" : " faint"}`} lang={kind === "practice" ? "en-IN" : language}>
          {heard || "Listening back…"}
        </p>
      )}
      {marks && <Result marks={marks} since={since} />}
      {said.length > 0 && kind !== "question" && (
        <div className="balloon tutor" lang={language}>
          <p aria-hidden={covered || undefined}>
            {said.map((sentence, i) => (
              <Fragment key={i}>
                <span className={speaking === i ? "now" : undefined}>{sentence.trimEnd()}</span>{" "}
              </Fragment>
            ))}
          </p>
          {sources.length > 0 && (
            <p className="sources">
              <Icon name="file" size={16} />{" "}
              <span>
                From{" "}
                {sources.map((name, i) => (
                  <span key={name}>
                    {i > 0 && ", "}
                    {name.startsWith(WIKIPEDIA) ? (
                      <a href={`https://en.wikipedia.org/wiki/${encodeURIComponent(name.slice(WIKIPEDIA.length).replaceAll(" ", "_"))}`} target="_blank" rel="noreferrer">
                        {name}
                      </a>
                    ) : (
                      name
                    )}
                  </span>
                ))}
              </span>
            </p>
          )}
        </div>
      )}
      {busy && heard && !said.length && !marks && <Thinking label={kind === "practice" ? "Marking your answer" : "Thinking"} />}
      {kind === "question" && busy && !said.length && <Thinking label="Choosing a question" />}
      {stronger && (
        <details className="stronger" open>
          <summary>
            A stronger answer <Icon name="down" size={18} />
          </summary>
          <Stronger text={stronger} said={heard} reading={reading} covered={covered} />
          <div className="choices">
            {session && lesson && (
              <button className="plain small" onClick={() => (reading === null ? void lesson.readAloud(step) : lesson.stop())}>
                <Icon name={reading === null ? "play" : "stop"} size={16} /> {reading === null ? "Hear it, and say it along" : "Stop"}
              </button>
            )}
            {session && language !== "en-IN" && <Meaning key={language} session={session} answer={stronger} language={language} />}
          </div>
        </details>
      )}
      {problem && (
        <p className="problem" role="alert">
          {kind !== "ask" && (problem === "blocked" || problem === "missing") ? SPEAK_ONLY[problem] : PROBLEMS[problem]}
        </p>
      )}
    </>
  );
}

/** Their own answer, made stronger. What they did not say yet is highlighted. */
function Stronger({ text, said, reading, covered }: { text: string; said: string; reading: number | null; covered: boolean }) {
  const parts = added(text, said);
  return (
    <>
      <p lang="en-IN" aria-hidden={covered || undefined}>
        {bySentence(parts, sentencesOf(text)).map((runs, i) => (
          <Fragment key={i}>
            <span className={reading === i ? "now" : undefined}>{withoutLastSpace(runs).map((p, n) => (p.isNew ? <mark key={n}>{p.text}</mark> : p.text))}</span>{" "}
          </Fragment>
        ))}
      </p>
      {parts.some((p) => p.isNew) && <p className="key"><mark>Highlighted</mark> is what to add next time.</p>}
    </>
  );
}

/** The stronger answer in the learner's own language, fetched when they ask for it. */
export function Meaning({ session, answer, language }: { session: string; answer: string; language: string }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if (text) return <p lang={language} className="meaning">{text}</p>;
  const read = async () => {
    setBusy(true);
    setProblem("");
    try {
      setText((await api.meaning(session, answer, language)).text);
    } catch (error) {
      setProblem(problemOf(error));
    }
    setBusy(false);
  };
  return (
    <>
      <button className="plain small" disabled={busy} onClick={() => void read()}>
        {busy ? "Translating…" : <>Read it in <span lang={language}>{languageFor(language)?.nativeName}</span></>}
      </button>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </>
  );
}

const Thinking = ({ label }: { label: string }) => (
  <p className="balloon tutor thinking" role="status" aria-label={label}>
    <i />
    <i />
    <i />
  </p>
);

/** Whole marks lose the ".0". */
const mark = (n: number) => String(Math.round(n * 10) / 10);
function Result({ marks, since }: { marks: Marks; since: Since | null }) {
  const rows = [
    ["Correct", "correct"],
    ["Complete", "complete"],
    ["Clear", "clear"],
  ] as const;
  return (
    <section className="result" aria-label={`${mark(marks.total)} out of 10`}>
      <p className="total">
        <strong>{mark(marks.total)}</strong> out of 10
      </p>
      <dl>
        {rows.map(([name, key]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <span className="meter">
                <span style={{ width: `${marks[key] * 10}%` }} />
                {since && <i style={{ left: `${since.first[key] * 10}%` }} />}
              </span>
              {mark(marks[key])}
            </dd>
          </div>
        ))}
      </dl>
      {since && (
        <p className="since">
          <span>
            First try: {since.parts && `${since.parts.before} of ${since.parts.all} parts, `}
            {mark(since.first.total)} out of 10.
          </span>{" "}
          <strong>
            Now: {since.parts && `${since.parts.now} of ${since.parts.all}, `}
            {mark(marks.total)} out of 10.
          </strong>
        </p>
      )}
      {marks.voice && <Sound voice={marks.voice} />}
    </section>
  );
}

/** How it sounded, which is never part of the marks. */
function Sound({ voice }: { voice: Voice }) {
  const { pace, pause, fillers } = voice;
  const tip = tipFor(voice);
  return (
    <div className="sound">
      <h3>How you sounded</h3>
      <ul>
        <li>{pace} words a minute</li>
        <li>{pause >= LONG ? `Longest pause ${mark(pause)} seconds` : "No long pauses"}</li>
        <li>{fillers ? `“Um” or “ah” ${fillers === 1 ? "once" : `${fillers} times`}` : "No “um”s"}</li>
      </ul>
      {tip && <p>{tip}</p>}
    </div>
  );
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function Dock({ lesson, room, minutes, open }: { lesson: Lesson; room: Room; minutes: number; open: boolean }) {
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const page = room.pages.at(-1);
  const { kind, problem } = room.steps.at(-1) ?? {};
  // A question can be typed instead. An answer has to be spoken.
  const micProblem = kind === "ask" && (problem === "blocked" || problem === "missing");
  useEffect(() => {
    if (micProblem) setTyping(true);
  }, [micProblem]);
  useEffect(() => lesson.warm(), [lesson]);
  useEffect(() => {
    lesson.onLevel = (level, seconds) => {
      button.current?.style.setProperty("--level", level.toFixed(3));
      if (time.current) time.current.textContent = clock(seconds);
    };
    return () => void (lesson.onLevel = () => {});
  }, [lesson]);

  // The last answer is heard to its end, with its Stop button, before the lesson closes.
  const over = room.phase === "idle";
  if (over && minutes <= 0) return <p className="closed">Your 15 free minutes are used up. Everything you made is still here: open past sessions, drawings and marks any time.</p>;
  if (over && !open) return <p className="closed">Lessons are paused because today's shared credit ran out. Your past sessions still open, and new lessons return soon.</p>;

  const { phase, hearing, mode } = room;
  const listening = phase === "listening";
  // An interview question waits for its answer. Everything else starts with a question.
  const toAnswer = mode === "interview" && page?.state === "hidden";
  const answered = mode === "interview" && page && !toAnswer;
  const speaking = phase === "speaking";
  const stop = { label: "Stop", icon: "stop", run: lesson.stop } as const;
  const next = answered
    ? ({ label: "Next question", icon: "next", run: () => void lesson.question("any") } as const)
    : ({ label: speaking ? "Interrupt and ask" : page ? "Ask your next question" : "Tap and ask", icon: "mic", run: () => void lesson.talk("ask") } as const);
  // From the tap until the voice ends, the same button stops it.
  const main = listening
    ? ({ label: room.ready ? "Tap when you're done" : "Turning on your microphone", icon: "stop", run: () => void lesson.talk(hearing ?? "ask") } as const)
    : phase === "thinking"
      ? stop
      : toAnswer
        ? ({ label: speaking ? "Answer now" : "Answer out loud", icon: "mic", run: () => void lesson.talk("practice") } as const)
        : speaking
          ? stop
          : next;
  const form = typing && !toAnswer && !listening;

  return (
    <div className="dock">
      {(speaking || (form && phase === "thinking")) && (
        <div className="row">
          {form || toAnswer ? (
            <button className="plain" onClick={stop.run}>
              <Icon name="stop" size={18} /> Stop
            </button>
          ) : (
            <button className="plain" onClick={next.run}>
              <Icon name={next.icon} size={18} /> {next.label}
            </button>
          )}
        </div>
      )}
      {phase === "idle" && page && !toAnswer && page.state !== "waiting" && (
        <div className="row">
          <button className={`plain${room.invited ? " invited" : ""}`} onClick={() => void lesson.talk("practice")}>
            <Icon name="mic" size={18} /> {page.marks ? "Try it again" : "Now say it in English"}
          </button>
          {mode === "interview" && (
            <button className="plain" onClick={() => void lesson.ask(`Explain this to me: ${page.topic.question}`)}>
              Explain it to me
            </button>
          )}
        </div>
      )}
      {form ? (
        <form
          className="typed"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            void lesson.ask(text.trim());
            setText("");
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={400} placeholder="Type your question" aria-label="Type your question" autoFocus />
          <button className="round go" disabled={!text.trim()} aria-label="Ask">
            <Icon name="send" />
          </button>
          <button type="button" className="round" onClick={() => setTyping(false)} aria-label="Use the microphone instead">
            <Icon name="mic" />
          </button>
        </form>
      ) : (
        <div className="row main">
          <button ref={button} className={`go ${main === stop ? "stopping" : phase}`} onClick={main.run}>
            <Icon name={main.icon} />
            <span>{main.label}</span>
            {listening && room.ready && (
              <span className="time">
                <span ref={time}>0:00</span> / {clock(hearing === "practice" && !room.free ? MAX_PRACTICE_SECONDS : MAX_CLIP_SECONDS)}
              </span>
            )}
          </button>
          {!listening && !toAnswer && phase !== "thinking" && (
            <button className="round big" onClick={() => setTyping(true)} aria-label="Type instead">
              <Icon name="type" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
