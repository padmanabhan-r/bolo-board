// One short form, once: the language to learn in, the goal, a resume if there is one, and consent. The same form is
// used later to change those details.
import { useRef, useState } from "react";
import { LANGUAGES } from "../shared/languages";
import { FILE_TYPES, type Me } from "../shared/lesson";
import { api } from "./api";
import { Icon } from "./Icons";
import { Link } from "./router";
import { problemOf } from "./words";

const GOALS = ["AI engineer", "Software engineer", "Class 12 science", "UPSC", "MBA interviews"];

export function SetUp({ me, onDone }: { me: Me; onDone: (me: Me) => void }) {
  const [language, setLanguage] = useState(me.language);
  const [goal, setGoal] = useState(me.goal);
  const [agreed, setAgreed] = useState(me.agreed);
  const [resume, setResume] = useState<File | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const first = me.agreed === false;

  const save = async () => {
    if (!language) return setProblem("Pick the language you want to learn in.");
    if (!agreed) return setProblem("Tick the box so the tutor may listen to you.");
    setBusy(true);
    setProblem("");
    try {
      const next = await api.setUp({ language, goal, agreed });
      // A resume that fails to upload should not hold up the first lesson. My files shows it and offers another go.
      if (resume) await api.upload(resume, "resume").catch(() => {});
      onDone(next);
    } catch (error) {
      setProblem(problemOf(error));
      setBusy(false);
    }
  };

  return (
    <form
      className="panel setup"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h1>{first ? `${me.name ? `Hello, ${me.name.split(" ")[0]}. ` : ""}A little about you.` : "Your details"}</h1>
      <fieldset>
        <legend>Which language do you think in?</legend>
        <div className="chips">
          {LANGUAGES.map((l) => (
            <label key={l.code} className="chip" lang={l.code}>
              <input type="radio" name="language" value={l.code} checked={language === l.code} onChange={() => setLanguage(l.code)} />
              <span>{l.nativeName}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>
          What are you preparing for? <small>Optional</small>
        </legend>
        <input className="field" value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={200} placeholder="A job, an exam, a subject" aria-label="What are you preparing for?" />
        <div className="chips">
          {GOALS.map((g) => (
            <button key={g} type="button" className="chip-button" aria-pressed={goal === g} onClick={() => setGoal(g)}>
              {g}
            </button>
          ))}
        </div>
      </fieldset>
      {first && (
        <fieldset>
          <legend>
            Add your resume <small>Optional</small>
          </legend>
          <p className="note">The interviewer asks about your own projects, and examples fit your background.</p>
          <input ref={picker} type="file" accept={FILE_TYPES.join(",")} className="hidden" tabIndex={-1} aria-label="Resume file" onChange={(e) => setResume(e.target.files?.[0] ?? null)} />
          <button type="button" className="plain" onClick={() => picker.current?.click()}>
            <Icon name={resume ? "check" : "upload"} size={18} /> {resume ? resume.name : "Choose a file"}
          </button>
        </fieldset>
      )}
      {first && (
        <label className="agree">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>
            I am 18 or older. बोलो Board may send my voice and files to Sarvam AI to run my lessons, and keep my sessions and files until I delete them. My recordings are not kept, except in live interviews, which ask me first. <Link href="/privacy">How this works</Link>
          </span>
        </label>
      )}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <button className="go" disabled={busy}>
        {busy ? "Saving…" : first ? "Start learning" : "Save"}
      </button>
    </form>
  );
}
