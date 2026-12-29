// What a visitor sees before signing in: what the app is for, a question of their own, a lesson they can play, and the way in.
import { useEffect, useState, useSyncExternalStore } from "react";
import { LANGUAGES, languageFor, type LanguageCode } from "../shared/languages";
import type { Me, Scene } from "../shared/lesson";
import { api } from "./api";
import { BoardPanel } from "./BoardPanel";
import { CallExample, ClipExample } from "./Examples";
import { Icon } from "./Icons";
import { Moment } from "./Moment";
import { Sketching } from "./Picture";
import { Link } from "./router";
import type { Lesson } from "./room";
import { StudyStart } from "./Studio";
import { Conversation, Dock } from "./Talk";
import { problemOf } from "./words";

/** Lessons saved from the app itself. In the other languages, and about AI, the sample's words were written by hand. */
const REAL: LanguageCode[] = ["en-IN", "hi-IN"];
type About = "vaccines" | "rag";
/** One free answer and one free question a day in each browser. The server keeps the counts that protect the credits. */
const USED = { answer: "bolo-tried", question: "bolo-asked" };
type Free = keyof typeof USED;
const today = () => new Date().toISOString().slice(0, 10);
const usedToday = (kind: Free) => {
  try {
    return localStorage.getItem(USED[kind]) === today();
  } catch {
    return false;
  }
};

export function Welcome({ me, lesson, onIn }: { me: Me; lesson: Lesson; onIn: () => void }) {
  const room = useSyncExternalStore(lesson.subscribe, lesson.read);
  const [code, setCode] = useState<LanguageCode>("en-IN");
  const [about, setAbout] = useState<About>("vaccines");
  const [problem, setProblem] = useState(new URLSearchParams(location.search).get("signin") === "failed" ? "Google sign-in didn't finish. Try again." : "");
  const [used, setUsed] = useState(() => ({ answer: usedToday("answer"), question: usedToday("question") }));
  const free = room.free?.kind ?? null;
  const playing = room.steps.length > 0 || free !== null;
  // Their turn to speak: the question is on the board, or nothing has been asked yet.
  const asking = free === "answer" ? room.pages.at(-1)?.state === "hidden" : free === "question" && !room.steps.some((s) => s.heard);
  const spent = free !== null && room.steps.some((s) => (free === "answer" ? s.marks : s.said.length));
  useEffect(() => lesson.stop, [lesson]);
  useEffect(() => {
    if (!spent || !free) return;
    setUsed((now) => ({ ...now, [free]: true }));
    try {
      localStorage.setItem(USED[free], today());
    } catch {
      // Private windows may refuse. The server still counts.
    }
  }, [spent, free]);
  const answering = free === "question" && room.phase !== "idle";
  const canAsk = me.askOpen && !used.question && !answering;
  const canAnswer = me.tryOpen && !used.answer;

  // The board is empty until the tutor starts to draw.
  const starting = room.phase !== "idle";
  const isReal = about === "vaccines" && REAL.includes(code);
  const play = async (code: LanguageCode, about: About, from = 0) => {
    setCode(code);
    setAbout(about);
    setProblem("");
    try {
      const res = await fetch(`/samples/${about === "vaccines" && REAL.includes(code) ? "real/" : ""}${code}/lesson.json`);
      if (!res.ok || !res.headers.get("content-type")?.includes("json")) throw new Error("missing");
      const scenes = (await res.json()) as Scene[];
      await lesson.play(scenes, async (name) => (await fetch(`/samples/${name}.mp3`)).arrayBuffer(), from);
    } catch {
      setProblem("The sample didn't load. Check your connection and try again.");
    }
  };

  const resting = room.phase === "idle" && !free && room.pages.length === 0;
  const front = !playing || resting;
  const trouble = problem && (
    <p className="problem" role="alert">
      {problem}
    </p>
  );

  return (
    <main className="welcome">
      {front ? (
        <section className="front">
          <div className="scene">
            <div className="say">
              <h1>
                Say it out loud.
                <br />
                See what you left out.
              </h1>
              <p>
                Your live voice tutor and interview coach.<span className="more"> Ask about anything: it draws the answer and talks you through it in your language. Then you say it back in English.</span>
              </p>
              <div className="act">
                {canAsk && (
                  <>
                    <button className="go" onClick={() => lesson.askFree(code)}>
                      <Icon name="mic" size={22} /> Ask your own question
                    </button>
                    <p className="free">One question free, no sign-in.</p>
                  </>
                )}
                {(!canAsk || !me.google) && <SignIn me={me} onIn={onIn} quiet={canAsk} />}
                {!canAsk && me.google && <p className="free">15 free minutes of your own.</p>}
                <div className="ways">
                  <button className="link" onClick={() => void play(code, "vaccines")}>
                    <Icon name="play" size={18} /> Hear a sample lesson
                  </button>
                  {canAnswer && (
                    <button className="link other" onClick={() => lesson.tryIt(code)}>
                      <Icon name="mic" size={18} /> Answer it yourself
                    </button>
                  )}
                </div>
                {trouble}
              </div>
            </div>
            <Moment />
          </div>
          <div className="tongues" role="group" aria-label="The language you ask in">
            {LANGUAGES.map((l) => (
              <button key={l.code} lang={l.code} aria-pressed={l.code === code} onClick={() => setCode(l.code)}>
                {l.nativeName}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <div className={`studio started${room.phase === "idle" ? "" : " sounding"}`}>
          {room.pages.length > 0 ? (
            <BoardPanel room={room} onShow={lesson.show} onDrawn={lesson.drawn} onPeek={lesson.peek} onBroken={(page) => void lesson.redraw(page.key)} />
          ) : free === "question" && (asking || room.phase === "idle") ? (
            <StudyStart lesson={lesson} busy={room.phase !== "idle"} visitor />
          ) : (
            <section className="panel board" aria-label="Board">
              <Sketching words="Listening to the question…" />
            </section>
          )}
          <aside>
            {asking && !room.steps.length ? (
              <div className="pitch">
                <h1>{free === "answer" ? "Your turn." : "Ask it anything."}</h1>
                <p>
                  {free === "answer"
                    ? "Say what you know, in English and in your own words. A rough answer is fine. The drawing will show you what you left out."
                    : `Out loud in ${languageFor(code)!.name}, the way you'd ask a friend. You'll get a drawing, and a voice that walks you through it.`}
                </p>
              </div>
            ) : (
              <Conversation room={room} language={code} />
            )}
            {asking ? (
              <>
                <Dock lesson={lesson} room={room} minutes={1} open />
                <p className="free">
                  Your voice goes to Sarvam AI to be {free === "answer" ? "written down and marked" : "understood and answered"}. We keep nothing you say. <Link href="/privacy">Privacy</Link>
                </p>
                {room.phase === "idle" && (
                  <button className="link" onClick={() => lesson.begin("study")}>
                    Back
                  </button>
                )}
              </>
            ) : (
              <div className="dock">
                <div className="row">
                  <label className="select">
                    <span className="hidden">Language of the sample</span>
                    <select
                      value={code}
                      onChange={(e) => {
                        lesson.begin("study");
                        setCode(e.target.value as LanguageCode);
                      }}
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code} lang={l.code}>
                          {l.nativeName}
                        </option>
                      ))}
                    </select>
                    <Icon name="down" size={18} />
                  </label>
                  {room.phase === "idle" && !free && code === "en-IN" ? (
                    <button className="plain" onClick={() => void play("hi-IN", about)}>
                      <Icon name="play" size={18} /> Now hear it in <span lang="hi-IN">हिन्दी</span>
                    </button>
                  ) : room.phase === "idle" ? (
                    <button className="plain" onClick={() => void play(code, about)}>
                      <Icon name="play" size={18} /> {free ? "Hear a sample lesson" : "Play it again"}
                    </button>
                  ) : (
                    <button className="plain" onClick={lesson.stop}>
                      <Icon name="stop" size={18} /> Stop
                    </button>
                  )}
                </div>
                {room.phase === "idle" && canAnswer && free !== "question" && about === "vaccines" && (
                  <button className="plain" onClick={() => lesson.tryIt(code)}>
                    <Icon name="mic" size={18} /> Now you answer it
                  </button>
                )}
                {starting && !free && !room.steps.some((s) => s.marks) && (
                  <button className="link skip" onClick={() => void play(code, about, 1)}>
                    Skip to the marks
                  </button>
                )}
                {room.phase === "idle" && !free && REAL.includes(code) && (
                  <button className="link other" onClick={() => void play(code, about === "rag" ? "vaccines" : "rag")}>
                    {about === "rag" ? "Or hear one about vaccines" : "Or hear one about AI: why RAG fails"}
                  </button>
                )}
                <p className="free">
                  {answering
                    ? "Your free question."
                    : free === "question"
                      ? "Now say it back in English, and see what you left out. Sign in for 15 free minutes."
                      : free
                        ? "We kept nothing you said. Sign in for 15 free minutes of your own."
                        : isReal
                          ? "A real lesson, saved on 26 December. The answers were marked on the 28th."
                          : "Words written by hand. Real voices and marks."}
                </p>
                {canAsk && (
                  <button className="go" onClick={() => lesson.askFree(code)}>
                    <Icon name="mic" size={20} /> Ask your own question
                  </button>
                )}
                <SignIn me={me} onIn={onIn} quiet={canAsk || answering} />
                {trouble}
              </div>
            )}
          </aside>
        </div>
      )}
      <Strip language={languageFor(code)!.name} />
      <section className="strip pair" aria-label="Real examples">
        <article>
          <CallExample />
          <p className="note">Have your own, free, once you sign in.</p>
        </article>
        <article>
          <ClipExample titled />
          <p className="note">Sign in to add a recording of yours, free.</p>
        </article>
      </section>
      <footer className="foot">
        <span>बोलो Board (Bolo Board), for anyone who thinks in one language and has to explain in another.</span>
        <Link href="/privacy">Privacy</Link>
      </footer>
    </main>
  );
}

/** `quiet` while something else on the page is the main thing to press. */
function SignIn({ me, onIn, quiet }: { me: Me; onIn: () => void; quiet: boolean }) {
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  if (me.google)
    return (
      <a className={quiet ? "plain" : "go"} href="/api/auth/google">
        <Google /> Continue with Google
      </a>
    );
  const tryIt = async () => {
    setBusy(true);
    setProblem("");
    await api.trial().then(onIn, (error: unknown) => setProblem(problemOf(error)));
    setBusy(false);
  };
  return (
    <>
      <button className={quiet ? "plain" : "go"} disabled={busy} onClick={() => void tryIt()}>
        <Icon name="mic" size={18} /> {busy ? "Opening…" : "Try it now, free for 5 minutes"}
      </button>
      {me.invite &&
        (asking ? (
          <InviteCode label="Start learning" onIn={onIn} />
        ) : (
          <button className="link" onClick={() => setAsking(true)}>
            I have an invite code
          </button>
        ))}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

function InviteCode({ label, onIn }: { label: string; onIn: () => void }) {
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const enter = async () => {
    setBusy(true);
    setProblem("");
    await api.invite(code).then(onIn, (error: unknown) => setProblem(problemOf(error)));
    setBusy(false);
  };
  return (
    <>
      <form
        className="typed"
        onSubmit={(e) => {
          e.preventDefault();
          void enter();
        }}
      >
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Invite code" aria-label="Invite code" autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <button className="plain short" disabled={busy || !code.trim()}>
          {busy ? "Checking…" : label}
        </button>
      </form>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

const Google = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#fff" />
    <path fill="#4285F4" d="M18.6 12.2c0-.5 0-.9-.1-1.3H12v2.5h3.7a3.2 3.2 0 0 1-1.4 2.1v1.7h2.2c1.300-1.200 2.100-3 2.100-5Z" />
    <path fill="#34A853" d="M12 19c1.900 0 3.500-.6 4.600-1.700l-2.200-1.700c-.6.4-1.400.7-2.400.7a4.200 4.200 0 0 1-3.900-2.900H5.800v1.800A7 7 0 0 0 12 19Z" />
    <path fill="#FBBC05" d="M8.100 13.400a4.200 4.200 0 0 1 0-2.700V8.900H5.800a7 7 0 0 0 0 6.300l2.300-1.800Z" />
    <path fill="#EA4335" d="M12 7.800c1 0 2 .4 2.700 1.100l2-2A7 7 0 0 0 5.800 8.900l2.300 1.800A4.200 4.200 0 0 1 12 7.800Z" />
  </svg>
);

/** Three panels of a strip, each a real moment from the app. */
function Strip({ language }: { language: string }) {
  return (
    <section className="strip" aria-label="What you can do here">
      <article className="study">
        <h2>Study it</h2>
        <p>Stuck on photosynthesis, GST or RAG at eleven at night? Ask the way you'd ask a friend, in {language === "English" ? "Hindi, Tamil or nine other languages" : `${language} or any of ten others`}. The technical words stay in English, so you learn the ones your exam or interviewer will use.</p>
        <p className="scripts" aria-hidden="true">
          {LANGUAGES.map((l) => (
            <span key={l.code} lang={l.code}>
              {l.nativeName}
            </span>
          ))}
        </p>
      </article>
      <article className="face">
        <h2>Face it</h2>
        <p>Upload your resume and get asked about your own project, the one you know best and explain worst.</p>
        <p className="balloon tutor">You used a vector database there. Why not plain keyword search?</p>
      </article>
      <article className="fix">
        <h2>Fix it</h2>
        <p>Answer out loud in English. See your marks, the parts you left out on the drawing, and a stronger version in your own words.</p>
      </article>
    </section>
  );
}
