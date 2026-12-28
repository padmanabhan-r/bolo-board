// The lesson screen: the board on one side, the conversation on the other.
import { useEffect, useState, useSyncExternalStore } from "react";
import { languageFor } from "../shared/languages";
import { isAboutAI, type Me, type Mode, type Progress, type StoredFile } from "../shared/lesson";
import { api } from "./api";
import { BoardPanel } from "./BoardPanel";
import { CallReview } from "./Live";
import { Icon } from "./Icons";
import { Link, go } from "./router";
import type { Lesson } from "./room";
import { GREETINGS } from "./greetings";
import { Conversation, Dock } from "./Talk";
import { problemOf } from "./words";

const TO_ASK = [
  "How does photosynthesis work?",
  "What is GST, and who really pays it?",
  "What is RAG, and when does it fail?",
  "How does a vaccine train the body?",
  "Why is the sky blue?",
];
const TO_ASK_ABOUT_AI = [
  "How does an LLM actually produce text?",
  "What is RAG, and when does it fail?",
  "How is a multi-agent system put together?",
  "Fine-tuning or RAG: how do I choose?",
  "Why do LLMs make things up?",
];

export function Studio({ me, lesson, id, mode, language }: { me: Me; lesson: Lesson; id: string | null; mode: Mode; language: string }) {
  const room = useSyncExternalStore(lesson.subscribe, lesson.read);
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(false);

  // The address decides what is open: a saved session, or a clean board.
  useEffect(() => {
    setProblem("");
    if (!id) {
      if (lesson.room.sessionId || lesson.room.mode !== mode || lesson.room.steps.length) lesson.begin(mode);
      if (!lesson.queued) return;
      const timer = setTimeout(() => {
        const start = lesson.queued;
        lesson.queued = null;
        start?.();
      });
      return () => clearTimeout(timer);
    }
    if (lesson.room.sessionId === id) return;
    let gone = false;
    setLoading(true);
    api.session(id).then(
      ({ session, exchanges }) => {
        if (gone) return;
        lesson.open(id, session.mode, exchanges);
        setLoading(false);
      },
      (error: unknown) => {
        if (gone) return;
        setProblem(problemOf(error));
        setLoading(false);
      },
    );
    return () => void (gone = true);
  }, [id, mode, lesson]);
  useEffect(() => {
    lesson.onSession = (started) => go(`/s/${started}`, true);
    return () => void (lesson.onSession = () => {});
  }, [lesson]);
  useEffect(() => lesson.stop, [lesson]);

  if (problem)
    return (
      <main className="page">
        <section className="panel message">
          <h1>{problem}</h1>
          <Link className="plain" href="/sessions">
            See your sessions
          </Link>
        </section>
      </main>
    );
  const call = room.steps.find((s) => s.kind === "call");
  if (call && id) return <CallReview step={call} session={id} language={language} />;
  const started = room.pages.length > 0;
  const closed = me.secondsLeft <= 0 || !me.open;
  return (
    <main className={`studio${started ? " started" : room.mode === "interview" && !loading ? " wide" : ""}`}>
      {loading ? (
        <section className="panel board" aria-busy="true" />
      ) : started ? (
        <BoardPanel
          onPeek={lesson.peek}
          room={room}
          onShow={lesson.show}
          onPick={room.phase === "idle" || room.phase === "speaking" ? (shape) => void lesson.ask(`Tell me more about "${shape.label.replaceAll("\n", " ")}" in this diagram.`) : undefined}
          onDrawn={lesson.drawn}
          onBroken={(page) => void lesson.redraw(page.key)}
        />
      ) : room.mode === "interview" ? (
        <InterviewStart lesson={lesson} goal={me.goal} live={me.live} busy={room.phase === "thinking" || closed} />
      ) : (
        <StudyStart lesson={lesson} name={me.name} goal={me.goal} busy={room.phase !== "idle" || closed} />
      )}
      <aside>
        {started && (
          <div className="above">
            <Link className="plain small" href={room.mode === "interview" ? "/interview" : "/"}>
              <Icon name="plus" size={16} /> New {room.mode === "interview" ? "interview" : "session"}
            </Link>
          </div>
        )}
        <Conversation room={room} lesson={lesson} language={language} greeting={room.mode === "study" && !closed ? GREETINGS[languageFor(language)?.code ?? "en-IN"] : undefined} />
        {!(room.mode === "interview" && !started) && <Dock lesson={lesson} room={room} minutes={me.secondsLeft} open={me.open} />}
      </aside>
    </main>
  );
}

/** Where a lesson begins. A visitor gets the same screen, without the files. */
export function StudyStart({ lesson, name = "", goal = "", busy, visitor = false }: { lesson: Lesson; name?: string; goal?: string; busy: boolean; visitor?: boolean }) {
  return (
    <section className="panel board start">
      <h1>{name ? `${name.split(" ")[0]}, what` : "What"} should we work out today?</h1>
      <p className="lead">Ask about anything, out loud in your own language, the way you'd ask a friend. Or start with one of these.</p>
      <ul className="asks">
        {(isAboutAI(goal) ? TO_ASK_ABOUT_AI : TO_ASK).map((question) => (
          <li key={question}>
            <button onClick={() => void lesson.ask(question)} disabled={busy}>
              {question} <Icon name="next" size={18} />
            </button>
          </li>
        ))}
      </ul>
      {!visitor && (
        <p className="hint">
          Learning from your own notes? <Link href="/files">Add them</Link> and the tutor teaches from them.
        </p>
      )}
    </section>
  );
}

function InterviewStart({ lesson, goal, live, busy }: { lesson: Lesson; goal: string; live: Me["live"]; busy: boolean }) {
  const [files, setFiles] = useState<StoredFile[] | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  useEffect(() => {
    void api.files().then(setFiles, () => setFiles([]));
    void api.progress().then(setProgress, () => {});
  }, []);
  const resume = files?.find((f) => f.kind === "resume");
  const weakest = progress?.areas[0];
  const ai = isAboutAI(goal);
  const choices = [
    ...(ai ? [] : [{ source: "goal", title: "What I'm preparing for", detail: goal || "Tell us the job, exam or subject first", ready: Boolean(goal), add: goal ? "" : "/you" }]),
    {
      source: "resume",
      title: "Something on my resume",
      detail: resume?.status === "ready" ? `From ${resume.name}` : resume?.status === "reading" ? "Your resume is still being read" : files ? "Add your resume first" : "",
      ready: resume?.status === "ready",
      add: files !== null && (!resume || resume.status === "failed") ? "/files" : "",
    },
    { source: "weak", title: "My weakest subject", detail: weakest ? `${weakest.area}, ${weakest.average} out of 10 so far` : "Opens after your first marked answer", ready: Boolean(weakest), add: "" },
    { source: "any", title: ai ? "A must-know question" : "An AI engineering question", detail: "The ones interviewers ask most", ready: true, add: "" },
  ];
  return (
    <section className="panel board start">
      <h1>Practise the real thing.</h1>
      <p className="lead">You get a question in English and up to 90 seconds to answer out loud. Then you see your marks, what you missed on the drawing, and a stronger answer to learn from.</p>
      <ul className="asks">
        {live && (
          <li>
            {!busy ? (
              <Link href="/interview/live">
                <span>
                  A live interview
                  <small>{live === "ready" ? "Five minutes of real back and forth, with follow-up questions" : "All taken for now. See an example"}</small>
                </span>
                <Icon name="chat" size={20} />
              </Link>
            ) : (
              <button disabled>
                <span>
                  A live interview
                  <small>Real back and forth, with follow-up questions</small>
                </span>
                <Icon name="chat" size={20} />
              </button>
            )}
          </li>
        )}
        {choices.map((c) => (
          <li key={c.source}>
            {c.add ? (
              <Link href={c.add}>
                <span>
                  {c.title}
                  <small>{c.detail}</small>
                </span>
                <Icon name={c.add === "/files" ? "upload" : "next"} size={c.add === "/files" ? 20 : 18} />
              </Link>
            ) : (
              <button onClick={() => void lesson.question(c.source)} disabled={busy || !c.ready}>
                <span>
                  {c.title}
                  <small>{c.detail}</small>
                </span>
                <Icon name="next" size={18} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
