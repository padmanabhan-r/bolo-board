// Everything a learner comes back to: past sessions, marks by subject, and the files the tutor teaches from.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LANGUAGES, languageFor, writtenIn } from "../shared/languages";
import { FILE_TYPES, MAX_CLIP_SECONDS, MAX_FILES, type Comeback, type Me, type ProgressReport, type SessionSummary, type StoredFile } from "../shared/lesson";
import { api } from "./api";
import { Clips } from "./Clips";
import { Delete } from "./Delete";
import { Icon } from "./Icons";
import type { Lesson } from "./room";
import { Link, go } from "./router";
import { SetUp } from "./SetUp";
import { MicError, listen, prepare, type Listening } from "./recorder";
import { WeekPlan } from "./Week";
import { PROBLEMS, problemOf, whenWas } from "./words";

function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState("");
  const reload = () => {
    setProblem("");
    load().then(setData, (error: unknown) => setProblem(problemOf(error)));
  };
  useEffect(reload, []);
  return { data, setData, problem, setProblem, reload };
}

const Shell = ({ title, lead, action, children }: { title: string; lead?: string; action?: ReactNode; children: ReactNode }) => (
  <main className="page">
    <section className="panel shelf">
      <header>
        <h1>{title}</h1>
        {action}
      </header>
      {lead && <p className="lead">{lead}</p>}
      {children}
    </section>
  </main>
);
const Waiting = () => (
  <div className="waiting" role="status" aria-label="Loading">
    <i />
    <i />
    <i />
  </div>
);
const Trouble = ({ text, retry }: { text: string; retry: () => void }) => (
  <p className="problem" role="alert">
    {text}{" "}
    <button className="link" onClick={retry}>
      Try again
    </button>
  </p>
);

export function Sessions() {
  const { data, setData, problem, setProblem, reload } = useLoad(api.sessions);
  return (
    <Shell title="Your sessions">
      {problem && <Trouble text={problem} retry={reload} />}
      {!data && !problem && <Waiting />}
      {data?.length === 0 && (
        <div className="empty">
          <p>Every question you ask is kept here with its drawing, so you can go over it the night before.</p>
          <Link className="go" href="/">
            Ask your first question
          </Link>
        </div>
      )}
      {data && data.length > 0 && (
        <ul className="rows">
          {data.map((s) => (
            <li key={s.id}>
              <Link href={`/s/${s.id}`}>
                <strong lang={s.language}>{s.title}</strong>
                <small>
                  {s.mode === "interview" ? "Interview" : "Study"} in {languageFor(s.language)?.name ?? "English"} · {whenWas(s.updatedAt)}
                </small>
              </Link>
              {s.score !== null && <span className="score">{Math.round(s.score * 10) / 10} / 10</span>}
              <Delete what={s.title} onDelete={() => api.deleteSession(s.id).then(() => setData(data.filter((x) => x.id !== s.id)), (e: unknown) => setProblem(problemOf(e)))} />
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

export function ProgressPage({ me, lesson }: { me: Me; lesson: Lesson }) {
  const { data, problem, reload } = useLoad<ProgressReport>(api.progress);
  const weakest = data?.areas[0];
  return (
    <Shell title="Your progress">
      {problem && <Trouble text={problem} retry={reload} />}
      {!data && !problem && <Waiting />}
      {data?.answers === 0 && (
        <div className="empty">
          <p>Answer one question out loud and your marks show up here, subject by subject.</p>
          <Link className="go" href="/interview">
            Answer a question
          </Link>
        </div>
      )}
      {data?.answers === 0 && <WeekPlan me={me} lesson={lesson} marked={false} />}
      {data && data.answers > 0 && (
        <>
          <p className="lead">
            {data.answers === 1 ? "One answer" : `${data.answers} answers`} so far, averaging {data.average} out of 10.{" "}
            {weakest && data.areas.length > 1 && weakest.average < 7 && (
              <>
                {weakest.area} needs you most. <Link href="/interview">Practise it</Link>
              </>
            )}
          </p>
          <Comebacks me={me} lesson={lesson} all={data.comebacks} />
          <table className="areas">
            <caption>Average marks by subject, weakest first</caption>
            <thead>
              <tr>
                <th scope="col">Subject</th>
                <th scope="col">Out of 10</th>
                <th scope="col">Answers</th>
              </tr>
            </thead>
            <tbody>
              {data.areas.map((a) => (
                <tr key={a.area}>
                  <th scope="row">{a.area}</th>
                  <td>
                    <span className="meter">
                      <span style={{ width: `${a.average * 10}%` }} />
                    </span>
                    {a.average}
                  </td>
                  <td>{a.answers}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <WeekPlan me={me} lesson={lesson} marked comebacks={data.comebacks} />
          <h2>Latest answers</h2>
          <ul className="rows">
            {data.recent.map((r, i) => (
              <li key={i}>
                <span>
                  <strong>{r.question}</strong>
                  <small>{whenWas(r.at)}</small>
                </span>
                <span className="score">{r.score} / 10</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Shell>
  );
}

/** Some, and how many more. */
const few = (names: string[], most = 3) => names.slice(0, most).join(", ") + (names.length > most ? ` and ${names.length - most} more` : "");
/** The most shown at once. The rest take their place as these are cleared. */
const AT_ONCE = 5;

/** Questions whose answers left something out, back on a later day. */
function Comebacks({ me, lesson, all }: { me: Me; lesson: Lesson; all: Comeback[] }) {
  if (!all.length) return null;
  const due = all.filter((c) => c.dueAt <= Date.now());
  const later = all.length - due.length;
  return (
    <section className="again">
      <h2>Come back to these</h2>
      {due.length > 0 && (
        <ul className="asks">
          {due.slice(0, AT_ONCE).map((c) => (
            <li key={c.id}>
              <button
                disabled={me.secondsLeft <= 0 || !me.open}
                onClick={() => {
                  lesson.queueAgain(c.id);
                  go("/interview");
                }}
              >
                <span>
                  <span lang={writtenIn(c.question, languageFor(me.language) ?? LANGUAGES[0]).code}>{c.question}</span>
                  <small>You left out: {few(c.parts)}</small>
                </span>
                <Icon name="again" size={20} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="note">
        {due.length > AT_ONCE && `${due.length - AT_ONCE} more after these. `}
        {due.length > 0 && "Say what you missed and it drops off the list. "}
        {later > 0 && (due.length ? `${later} more ${later === 1 ? "comes" : "come"} back in the next few days.` : `Nothing today. ${later === 1 ? "One question comes" : `${later} questions come`} back in the next few days, with the parts you left out.`)}
      </p>
    </section>
  );
}

const STATUS: Record<StoredFile["status"], string> = { reading: "Being read. This takes a few seconds a page", ready: "Ready", failed: "Couldn't be read. Try a clearer copy or a PDF" };

/** Say a note instead of writing it. It comes back tidied up, and the tutor can search it. */
function SpokenNote({ me, off, onSaved }: { me: Me; off: boolean; onSaved: (files: StoredFile[], secondsLeft: number) => void }) {
  const [phase, setPhase] = useState<"idle" | "opening" | "listening" | "writing">("idle");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [left, setLeft] = useState(MAX_CLIP_SECONDS);
  const mic = useRef<Listening | null>(null);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    void prepare().catch(() => {});
    return () => {
      gone.current = true;
      mic.current?.cancel();
    };
  }, []);

  const record = async () => {
    if (phase === "listening") return mic.current?.stop();
    setProblem("");
    setText("");
    setLeft(MAX_CLIP_SECONDS);
    setPhase("opening");
    try {
      mic.current = await listen({
        quiet: 4,
        longest: MAX_CLIP_SECONDS,
        onLevel: (_, seconds) => {
          if (!seconds || gone.current) return;
          setPhase("listening");
          setLeft(Math.ceil(MAX_CLIP_SECONDS - seconds));
        },
      });
      if (gone.current) return mic.current.cancel();
      const clips = await mic.current.done;
      mic.current = null;
      if (gone.current) return;
      if (!clips?.[0]) setProblem(PROBLEMS.no_speech);
      else {
        setPhase("writing");
        const note = await api.speakNote(clips[0], me.language);
        onSaved(note.files, note.secondsLeft);
        setText(note.text);
      }
    } catch (error) {
      setProblem(error instanceof MicError ? (error.problem === "blocked" ? "Your browser is blocking the microphone. Allow it from the icon beside the address." : "No microphone was found. Plug one in and try again.") : problemOf(error));
    }
    setPhase("idle");
  };
  const label = { idle: "Speak a note", opening: "Turning on your microphone", listening: `Done, ${left} s left`, writing: "Writing it up…" }[phase];
  return (
    <div className="spoken">
      <button className={phase === "listening" ? "go" : "plain"} disabled={off || phase === "opening" || phase === "writing"} onClick={() => void record()}>
        <Icon name={phase === "listening" ? "stop" : "mic"} size={18} /> {label}
      </button>
      {phase === "idle" && !text && !problem && <p className="note">Up to {MAX_CLIP_SECONDS} seconds, in {languageFor(me.language)?.name ?? "your language"}. The "um"s and false starts are taken out.</p>}
      {text && (
        <div role="status">
          <p className="saved">
            <Icon name="check" size={18} /> Saved to your notes
          </p>
          <blockquote lang={me.language}>{text}</blockquote>
        </div>
      )}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

export function Files({ me, onMinutes }: { me: Me; onMinutes: (secondsLeft: number) => void }) {
  const { data, setData, problem, setProblem, reload } = useLoad(api.files);
  const [busy, setBusy] = useState<StoredFile["kind"] | null>(null);
  const [over, setOver] = useState(false);
  const [noted, setNoted] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const kind = useRef<StoredFile["kind"]>("notes");
  const reading = data?.some((f) => f.status === "reading");
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(() => void api.files().then(setData, () => {}), 4000);
    return () => clearInterval(timer);
  }, [reading]);

  const add = async (file: File | undefined, as: StoredFile["kind"]) => {
    if (!file || busy) return;
    setBusy(as);
    setProblem("");
    try {
      setData(await api.upload(file, as));
    } catch (error) {
      const { code } = error as { code?: string };
      setProblem(code === "too_long" ? "That file is over 8 MB. Try a smaller one." : problemOf(error));
    }
    setBusy(null);
  };
  const choose = (as: StoredFile["kind"]) => {
    kind.current = as;
    picker.current?.click();
  };
  const resume = data?.find((f) => f.kind === "resume");
  const notes = data?.filter((f) => f.kind === "notes") ?? [];
  const row = (f: StoredFile) => (
    <li key={f.id} className={f.status}>
      <span>
        <strong>{f.name}</strong>
        <small>
          {STATUS[f.status]}
          {f.status === "ready" && f.pages > 0 ? ` · ${f.pages} ${f.pages === 1 ? "page" : "pages"}` : ""}
        </small>
      </span>
      <Delete what={f.name} onDelete={() => api.deleteFile(f.id).then(() => setData(data!.filter((x) => x.id !== f.id)), (e: unknown) => setProblem(problemOf(e)))} />
    </li>
  );

  return (
    <Shell title="My files" lead="The tutor searches these when you ask, and tells you when an answer comes from one of them.">
      <input
        ref={picker}
        type="file"
        className="hidden"
        tabIndex={-1}
        aria-label="File to add"
        accept={FILE_TYPES.join(",")}
        onChange={(e) => {
          void add(e.target.files?.[0], kind.current);
          e.target.value = "";
        }}
      />
      {problem && (data ? <p className="problem" role="alert">{problem}</p> : <Trouble text={problem} retry={reload} />)}
      {!data && !problem && <Waiting />}
      {data && (
        <>
          <h2>Resume</h2>
          {resume ? <ul className="rows">{row(resume)}</ul> : <p className="note">Add it and the interviewer asks about your own projects.</p>}
          <button className="plain" onClick={() => choose("resume")} disabled={busy !== null}>
            <Icon name="upload" size={18} /> {busy === "resume" ? "Uploading…" : resume ? "Replace it" : "Add your resume"}
          </button>
          <h2>Notes</h2>
          {notes.length > 0 && <ul className="rows">{notes.map(row)}</ul>}
          {(data.length < MAX_FILES || noted) && (
            <SpokenNote
              me={me}
              off={busy !== null || data.length >= MAX_FILES || me.secondsLeft <= 0 || !me.open}
              onSaved={(files, secondsLeft) => {
                setNoted(true);
                setData(files);
                onMinutes(secondsLeft);
              }}
            />
          )}
          {data.length < MAX_FILES && (
            <button
              className={`drop${over ? " over" : ""}`}
              onClick={() => choose("notes")}
              disabled={busy !== null}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                void add(e.dataTransfer.files[0], "notes");
              }}
            >
              <Icon name="upload" />
              <strong>{busy === "notes" ? "Uploading…" : "Drop a file here, or choose one"}</strong>
              <small>PDF, Word, photo or text. Up to 8 MB and 20 pages each, {MAX_FILES} files in all.</small>
            </button>
          )}
          <Clips me={me} onReady={() => void api.files().then(setData, () => {})} />
        </>
      )}
    </Shell>
  );
}

export function You({ me, onChange }: { me: Me; onChange: (me: Me) => void }) {
  const [saved, setSaved] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  return (
    <main className="page">
      <SetUp
        me={me}
        onDone={(next) => {
          onChange(next);
          setSaved(true);
        }}
        key={saved ? "saved" : "edit"}
      />
      {saved && (
        <p className="saved" role="status">
          <Icon name="check" size={18} /> Saved. Your next answer uses it.
        </p>
      )}
      <section className="panel shelf">
        <h2>Delete my account</h2>
        <p className="note">This removes your name, email, sessions, drawings, marks and files for good. The minutes you have used stay counted, under a code that no longer names you.</p>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        {asking ? (
          <span className="sure">
            <button
              className="plain danger"
              onClick={() =>
                void api.deleteAccount().then(
                  () => {
                    go("/");
                    location.reload();
                  },
                  (e: unknown) => setProblem(problemOf(e)),
                )
              }
            >
              Yes, delete everything
            </button>
            <button className="link" onClick={() => setAsking(false)}>
              Keep my account
            </button>
          </span>
        ) : (
          <button className="plain" onClick={() => setAsking(true)}>
            <Icon name="trash" size={18} /> Delete my account
          </button>
        )}
      </section>
    </main>
  );
}

export const Privacy = () => (
  <main className="page">
    <article className="panel prose">
      <h1>What happens to your words</h1>
      <p>You are trusting बोलो Board with your voice, your resume and your wrong answers. Here is all of it.</p>
      <h2>Your voice</h2>
      <p>The microphone is on only while the button says it is listening. A spoken note is kept as text, never as a recording. The recording goes to our server and straight on to Sarvam AI, an Indian company, which turns it into text. We do not store the recording. If you try the app without signing in, by answering the question on the front page or asking one of your own, we do not keep your words, the lesson or your marks either.</p>
      <h2>Live interviews are different</h2>
      <p>A live interview is a call with a voice agent run by Sarvam AI. Sarvam records every one of these calls and we cannot switch that off, or delete a recording for you from here. We have set Sarvam to keep the recording and its transcript for one day. The agent is told what you are preparing for, a short summary of your resume and your weakest subject, never your name or email address. You are asked before each call. We keep the written conversation and the feedback, which you can delete.</p>
      <h2>Lecture clips and your planned week</h2>
      <p>A recording you add is cut to its first minute on your own device, and only that minute is sent. Sarvam AI turns it into speech in your language with one of its own voices, never a copy of the speaker's. Sarvam may hold the clip for a limited time. We keep the new version and its words until you delete them, and we do not keep the original.</p>
      <p>To plan your week, an agent run by Sarvam AI gets what you are preparing for and your marks by subject, never your name, email address or files. It searches the web for them. Once the plan is ready, we delete the conversation at Sarvam and keep the plan.</p>
      <h2>What we keep</h2>
      <p>If you sign in with Google, your name, email address and picture. Bolo Board uses them only to sign you in, show whose account is open and count your free minutes. The language and goal you chose. The text of what you asked and what the tutor said, the drawings, your marks, and the parts you left out, so they can come back. The files you upload, and the searchable passages made from them. It all sits in our Cloudflare account, and only you can open it from the app.</p>
      <h2>Who else handles it</h2>
      <p>
        Sarvam AI processes your speech, questions and files to run the lesson, and may hold them for a limited time under <a href="https://www.sarvam.ai/privacy-policy">its own policy</a>. Cloudflare hosts the app. To check facts, our server looks up the subject of a question in Wikipedia, as a few words such as "photosynthesis". It never sends your name, voice or files there. Nobody else gets anything. There are no ads and no trackers.
      </p>
      <h2>Deleting it</h2>
      <p>
        Delete any session or file whenever you like. <Link href="/you">Deleting your account</Link> removes everything above. We keep one thing: a scrambled code made from your Google account and the minutes you used, so the free minutes can't be claimed twice. If you try the app without signing in, we also keep a scrambled code made from your network address for that day, to limit free tries.
      </p>
      <h2>Getting it wrong</h2>
      <p>The tutor is an AI. It can mishear you and it can be mistaken, and the marks are a practice guide, not a verdict. Check anything that matters.</p>
      <p>
        Questions? Write to <a href="mailto:hello@hammerlimbo.site">hello@hammerlimbo.site</a>.
      </p>
    </article>
  </main>
);
