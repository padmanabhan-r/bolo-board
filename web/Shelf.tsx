// Everything a learner comes back to: past sessions, marks by subject, and the files the tutor teaches from.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { languageFor } from "../shared/languages";
import { FILE_TYPES, MAX_FILES, type Me, type Progress, type SessionSummary, type StoredFile } from "../shared/lesson";
import { api } from "./api";
import { Icon } from "./Icons";
import { Link, go } from "./router";
import { SetUp } from "./SetUp";
import { problemOf, whenWas } from "./words";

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

/** A delete button that asks once more in place, so a slip costs nothing. */
function Delete({ what, onDelete }: { what: string; onDelete: () => Promise<unknown> }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!sure)
    return (
      <button className="round quiet" onClick={() => setSure(true)} aria-label={`Delete ${what}`}>
        <Icon name="trash" size={20} />
      </button>
    );
  return (
    <span className="sure">
      <button
        className="plain small danger"
        autoFocus
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void onDelete().finally(() => setBusy(false));
        }}
      >
        Delete
      </button>
      <button className="link" onClick={() => setSure(false)}>
        Keep
      </button>
    </span>
  );
}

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

export function ProgressPage() {
  const { data, problem, reload } = useLoad<Progress>(api.progress);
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

const STATUS: Record<StoredFile["status"], string> = { reading: "Being read. This takes a few seconds a page", ready: "Ready", failed: "Couldn't be read. Try a clearer copy or a PDF" };

export function Files() {
  const { data, setData, problem, setProblem, reload } = useLoad(api.files);
  const [busy, setBusy] = useState<StoredFile["kind"] | null>(null);
  const [over, setOver] = useState(false);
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
      <p>The microphone is on only while the button says it is listening. The recording goes to our server and straight on to Sarvam AI, an Indian company, which turns it into text. We do not store the recording.</p>
      <h2>What we keep</h2>
      <p>If you sign in with Google, your name, email address and picture. The language and goal you chose. The text of what you asked and what the tutor said, the drawings, and your marks. The files you upload, and the searchable passages made from them. It all sits in our Cloudflare account, and only you can open it from the app.</p>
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
