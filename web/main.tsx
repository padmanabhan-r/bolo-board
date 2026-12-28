import { Component, StrictMode, useEffect, type ReactNode, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/baloo-2/index.css";
import "@fontsource-variable/anek-latin/index.css";
import "@fontsource-variable/anek-devanagari/index.css";
import "@fontsource-variable/anek-bangla/index.css";
import "@fontsource-variable/anek-gujarati/index.css";
import "@fontsource-variable/anek-gurmukhi/index.css";
import "@fontsource-variable/anek-kannada/index.css";
import "@fontsource-variable/anek-malayalam/index.css";
import "@fontsource-variable/anek-odia/index.css";
import "@fontsource-variable/anek-tamil/index.css";
import "@fontsource-variable/anek-telugu/index.css";
import "./app.css";
import { LANGUAGES } from "../shared/languages";
import type { Me } from "../shared/lesson";
import { isPage } from "../shared/places";
import { api } from "./api";
import { Icon } from "./Icons";
import { WAYS, pointBy, pointing, type Pointing } from "./pointing";
import { Link, usePath } from "./router";
import { Lesson } from "./room";
import { Live } from "./Live";
import { SetUp } from "./SetUp";
import { Files, Privacy, ProgressPage, Sessions, You } from "./Shelf";
import { Studio } from "./Studio";
import { Welcome } from "./Welcome";
import { minutesLeft, problemOf } from "./words";

const lesson = new Lesson();
pointBy(pointing());
const PLACES = [
  { href: "/", name: "Study" },
  { href: "/interview", name: "Interview" },
  { href: "/sessions", name: "Sessions" },
  { href: "/progress", name: "Progress" },
  { href: "/files", name: "My files" },
];

function App() {
  const path = usePath();
  const [me, setMe] = useState<Me | null>(null);
  const [problem, setProblem] = useState("");
  const mode = useSyncExternalStore(lesson.subscribe, () => lesson.room.mode);
  const load = () => {
    setProblem("");
    api.me().then(setMe, (error: unknown) => setProblem(problemOf(error)));
  };
  useEffect(load, []);
  useEffect(() => {
    lesson.onMinutes = (secondsLeft) => setMe((now) => now && { ...now, secondsLeft });
  }, []);
  const language = me?.language || "en-IN";
  useEffect(() => void (lesson.language = language), [language]);

  if (!me)
    return (
      <>
        <header className="bar">
          <Brand />
        </header>
        {problem && (
          <main className="page">
            <section className="panel message">
              <h1>{problem}</h1>
              <button className="plain" onClick={load}>
                Try again
              </button>
            </section>
          </main>
        )}
      </>
    );

  const inside = me.signedIn && me.agreed;
  // An open session belongs to the place it was started from.
  const place = path.startsWith("/s/") ? (mode === "interview" ? "/interview" : "/") : path === "/interview/live" ? "/interview" : path;
  const page =
    path === "/privacy" ? (
      <Privacy />
    ) : !isPage(path) ? (
      <Nowhere />
    ) : !me.signedIn ? (
      <Welcome me={me} lesson={lesson} onIn={load} />
    ) : !me.agreed ? (
      <main className="page">
        <SetUp me={me} onDone={setMe} />
      </main>
    ) : path === "/sessions" ? (
      <Sessions />
    ) : path === "/progress" ? (
      <ProgressPage me={me} lesson={lesson} />
    ) : path === "/files" ? (
      <Files me={me} onMinutes={(secondsLeft) => setMe({ ...me, secondsLeft })} />
    ) : path === "/interview/live" ? (
      <Live me={me} lesson={lesson} onMinutes={(secondsLeft) => setMe({ ...me, secondsLeft })} />
    ) : path === "/you" ? (
      <You me={me} onChange={setMe} />
    ) : (
      <Studio me={me} lesson={lesson} id={path.match(/^\/s\/([\w-]{36})$/)?.[1] ?? null} mode={path === "/interview" ? "interview" : "study"} language={language} />
    );

  return (
    <>
      <header className="bar">
        <Brand />
        {inside && (
          <nav className="places" aria-label="Main">
            {PLACES.map((p) => (
              <Link key={p.href} href={p.href} aria-current={place === p.href ? "page" : undefined}>
                {p.name}
              </Link>
            ))}
          </nav>
        )}
        <span className="space" />
        {inside && (
          <>
            <label className="select">
              <span className="hidden">Language you learn in</span>
              <select
                value={language}
                onChange={(e) => {
                  const next = e.target.value;
                  setMe({ ...me, language: next });
                  void api.setUp({ language: next, goal: me.goal, agreed: true }).catch(() => {});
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
            <span className={`minutes${me.secondsLeft <= 120 ? " low" : ""}`} role="status">
              {minutesLeft(me.secondsLeft)}
              <span className="long"> left</span>
            </span>
          </>
        )}
        {!me.signedIn && me.google && (
          <a className="plain small" href="/api/auth/google">
            Sign in
          </a>
        )}
        {me.signedIn && <Account me={me} inside={inside} path={path} />}
      </header>
      {page}
    </>
  );
}

const Nowhere = () => (
  <main className="page">
    <section className="panel message">
      <h1>There is nothing at this address.</h1>
      <p>The link may be old, or a letter may be missing.</p>
      <Link className="go" href="/">
        Go to Bolo Board
      </Link>
    </section>
  </main>
);

const Brand = () => (
  <Link className="brand" href="/" aria-label="Bolo Board, home">
    <span lang="hi">बोलो</span> Board
  </Link>
);

function Account({ me, inside, path }: { me: Me; inside: boolean; path: string }) {
  const menu = useRef<HTMLDivElement>(null);
  const [way, setWay] = useState(pointing);
  useEffect(() => {
    menu.current?.hidePopover();
  }, [path]);
  return (
    <>
      <button className="round account" popoverTarget="account" aria-label="Your account">
        {me.picture ? <img src={me.picture} alt="" referrerPolicy="no-referrer" width="40" height="40" /> : <Icon name="user" />}
      </button>
      <div id="account" popover="auto" className="menu" ref={menu}>
        {(me.name || me.email) && (
          <p>
            <strong>{me.name}</strong>
            <small>{me.email}</small>
          </p>
        )}
        {inside && (
          <nav aria-label="Your account">
            {PLACES.map((p) => (
              <Link key={p.href} href={p.href} className="only-small">
                {p.name}
              </Link>
            ))}
            <Link href="/you">Your details</Link>
            <Link href="/privacy">Privacy</Link>
          </nav>
        )}
        <fieldset className="point-by">
          <legend>Point by</legend>
          <div className="chips">
            {(Object.keys(WAYS) as Pointing[]).map((w) => (
              <label key={w} className="chip">
                <input type="radio" name="pointing" checked={way === w} onChange={() => (pointBy(w), setWay(w))} />
                <span>{WAYS[w]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <button className="link" onClick={() => void api.signOut().finally(() => location.assign("/"))}>
          Sign out
        </button>
      </div>
    </>
  );
}

/** If the page itself breaks, say so and offer a way on instead of going blank. */
class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="page">
        <section className="panel message">
          <h1>The page tripped over something.</h1>
          <p>Your sessions are saved. Load it again to carry on.</p>
          <button className="go" onClick={() => location.reload()}>
            Load it again
          </button>
        </section>
      </main>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Safe>
      <App />
    </Safe>
  </StrictMode>,
);
