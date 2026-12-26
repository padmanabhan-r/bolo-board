// The planned week: seven days of study made for this learner's goal and weakest subjects, each with questions to tap and ask.
import { useEffect, useState } from "react";
import type { Me, WeekState } from "../shared/lesson";
import { api } from "./api";
import { Icon } from "./Icons";
import type { Lesson } from "./room";
import { Link, go } from "./router";
import { problemOf } from "./words";

export function WeekPlan({ me, lesson, marked }: { me: Me; lesson: Lesson; marked: boolean }) {
  const [state, setState] = useState<WeekState | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const planning = state?.status === "planning";
  useEffect(() => void api.week().then(setState, (e: unknown) => setProblem(problemOf(e))), []);
  useEffect(() => {
    if (!planning) return;
    const timer = setInterval(() => void api.week().then(setState, () => {}), 3000);
    return () => clearInterval(timer);
  }, [planning]);

  const make = async () => {
    setBusy(true);
    setProblem("");
    try {
      setState(await api.planWeek());
    } catch (error) {
      setProblem(problemOf(error));
    }
    setBusy(false);
  };
  const ask = (question: string) => {
    lesson.queue(question);
    go("/");
  };
  const week = state?.week;
  if (!me.planner && !week) return null;
  return (
    <section className="week">
      <h2>Your week</h2>
      {(problem || state?.status === "failed") && (
        <p className="problem" role="alert">
          {problem || "The plan didn't come together this time. Wait a minute, then try again."}
        </p>
      )}
      {planning ? (
        <p className="note" role="status">
          Looking up what your goal asks for and planning seven days. About half a minute.
        </p>
      ) : (
        week && (
          <>
            <p>{week.summary}</p>
            <ol className="days">
              {week.days.map((day, i) => (
                <li key={i}>
                  <h3>
                    Day {i + 1}: {day.focus}
                  </h3>
                  <p>{day.why}</p>
                  <ul>
                    {day.ask.map((question) => (
                      <li key={question}>
                        <button className="plain ask" disabled={me.secondsLeft <= 0 || !me.open} onClick={() => ask(question)}>
                          <Icon name="chat" size={18} /> {question}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {day.read && (
                    <p className="note">
                      Read:{" "}
                      <a href={day.read.url} target="_blank" rel="noreferrer noopener">
                        {day.read.title}
                      </a>
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </>
        )
      )}
      {state && !planning && !week && (me.goal || marked) && <p className="note">Seven days, half an hour each, built around {me.goal ? `"${me.goal}"` : "your marks"}{me.goal && marked ? " and the subjects you scored lowest on" : ""}.</p>}
      {state && !planning && !me.goal && !marked && (
        <p className="note">
          Say what you are preparing for in <Link href="/you">your details</Link>, and a week can be planned around it.
        </p>
      )}
      {me.planner && state?.again && !planning && (me.goal || marked) && (
        <button className="plain" disabled={busy || !me.open} onClick={() => void make()}>
          {busy ? "Starting…" : week ? "Plan the next week" : "Plan my week"}
        </button>
      )}
    </section>
  );
}
