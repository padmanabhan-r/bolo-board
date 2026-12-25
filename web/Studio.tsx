// The lesson screen: the board on one side, the conversation on the other.
import { useEffect, useState, useSyncExternalStore } from "react";
import { languageFor } from "../shared/languages";
import type { Me, Mode, Progress, StoredFile } from "../shared/lesson";
import { api } from "./api";
import { BoardPanel } from "./BoardPanel";
import { Icon } from "./Icons";
import { Link, go } from "./router";
import type { Lesson } from "./room";
import { GREETINGS } from "./greetings";
import { Conversation, Dock } from "./Talk";
import { problemOf } from "./words";

const TO_ASK = [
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
      return;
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
  const started = room.pages.length > 0;
  const closed = me.secondsLeft <= 0 || !me.open;
  return (
    <main className={`studio${started ? " started" : room.mode === "interview" && !loading ? " wide" : ""}`}>
      {loading ? (
        <section className="panel board" aria-busy="true" />
      ) : started ? (
        <BoardPanel
          pages={room.pages}
          shown={room.shown}
          live={room.live}
          onShow={lesson.show}
          onPick={room.phase === "idle" || room.phase === "speaking" ? (shape) => void lesson.ask(`Tell me more about "${shape.label.replaceAll("\n", " ")}" in this diagram.`) : undefined}
          onBroken={(page) => void lesson.redraw(page.key)}
        />
      ) : room.mode === "interview" ? (
        <InterviewStart lesson={lesson} busy={room.phase === "thinking" || closed} />
      ) : (
        <StudyStart lesson={lesson} name={me.name} busy={room.phase !== "idle" || closed} />
      )}
      <aside>
        {started && (
          <div className="above">
            <Link className="plain small" href={room.mode === "interview" ? "/interview" : "/"}>
              <Icon name="plus" size={16} /> New {room.mode === "interview" ? "interview" : "session"}
            </Link>
          </div>
        )}
        <Conversation room={room} language={language} greeting={room.mode === "study" && !closed ? GREETINGS[languageFor(language)?.code ?? "en-IN"] : undefined} />
        {!(room.mode === "interview" && !started) && <Dock lesson={lesson} room={room} minutes={me.secondsLeft} open={me.open} />}
      </aside>
    </main>
  );
}

function StudyStart({ lesson, name, busy }: { lesson: Lesson; name: string; busy: boolean }) {
  return (
    <section className="panel board start">
      <h1>{name ? `${name.split(" ")[0]}, what` : "What"} should we work out today?</h1>
      <p className="lead">Ask out loud in your own language, the way you'd ask a friend. Or start with one of these.</p>
      <ul className="asks">
        {TO_ASK.map((question) => (
          <li key={question}>
            <button onClick={() => void lesson.ask(question)} disabled={busy}>
              {question} <Icon name="next" size={18} />
            </button>
          </li>
        ))}
      </ul>
      <p className="hint">
        Learning from your own notes? <Link href="/files">Add them</Link> and the tutor teaches from them.
      </p>
    </section>
  );
}

function InterviewStart({ lesson, busy }: { lesson: Lesson; busy: boolean }) {
  const [files, setFiles] = useState<StoredFile[] | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  useEffect(() => {
    void api.files().then(setFiles, () => setFiles([]));
    void api.progress().then(setProgress, () => {});
  }, []);
  const resume = files?.find((f) => f.kind === "resume");
  const weakest = progress?.areas.find((a) => a.average < 7);
  const choices = [
    {
      source: "resume",
      title: "Something on my resume",
      detail: resume?.status === "ready" ? `From ${resume.name}` : resume?.status === "reading" ? "Your resume is still being read" : files ? "Add your resume first" : "",
      ready: resume?.status === "ready",
      add: files !== null && (!resume || resume.status === "failed"),
    },
    { source: "weak", title: "My weakest subject", detail: weakest ? `${weakest.area}, ${weakest.average} out of 10 so far` : "Opens after your first few answers", ready: Boolean(weakest), add: false },
    { source: "any", title: "A must-know question", detail: "The ones interviewers ask most", ready: true, add: false },
  ];
  return (
    <section className="panel board start">
      <h1>Practise the real thing.</h1>
      <p className="lead">You get a question in English and up to 90 seconds to answer out loud. Then you see your marks, what you missed on the drawing, and a stronger answer to learn from.</p>
      <ul className="asks">
        {choices.map((c) => (
          <li key={c.source}>
            {c.add ? (
              <Link href="/files">
                <span>
                  {c.title}
                  <small>{c.detail}</small>
                </span>
                <Icon name="upload" size={20} />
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
