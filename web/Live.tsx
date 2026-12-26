// A live interview: a real conversation with a Sarvam voice agent, then feedback on it.
import type { ConversationAgent } from "@sarvam/voice-agents-sdk/browser";
import { useEffect, useRef, useState } from "react";
import { CALL_GREETING, MAX_CALL_SECONDS, withLine, type CallLine, type CallTicket, type Me } from "../shared/lesson";
import { api } from "./api";
import { CallExample } from "./Examples";
import { Icon } from "./Icons";
import type { Lesson, Step } from "./room";
import { Link, go } from "./router";
import { Meaning } from "./Talk";
import { InviteCode } from "./Welcome";
import { PROBLEMS, problemOf } from "./words";
import { resampler } from "./resample";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export const Lines = ({ lines }: { lines: CallLine[] }) =>
  lines.map((l, i) => (
    <p key={i} className={`balloon ${l.who === "you" ? "you" : "tutor"}`} lang="en-IN">
      {l.text}
    </p>
  ));

export function Live({ me, lesson, onMinutes }: { me: Me; lesson: Lesson; onMinutes: (secondsLeft: number) => void }) {
  const [phase, setPhase] = useState<"ready" | "connecting" | "live" | "ending">("ready");
  const [agreed, setAgreed] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [lines, setLines] = useState<CallLine[]>([]);
  const [left, setLeft] = useState(MAX_CALL_SECONDS);
  const [problem, setProblem] = useState("");
  const said = useRef<CallLine[]>([]);
  const open = useRef<{ ticket: CallTicket; agent: ConversationAgent; timer?: ReturnType<typeof setInterval> } | null>(null);
  const gone = useRef(false);
  const talk = useRef<HTMLDivElement>(null);

  /** Hangs up and settles, once, whoever ended it. */
  const hangUp = () => {
    const now = open.current;
    if (!now) return null;
    open.current = null;
    clearInterval(now.timer);
    void now.agent.stop().catch(() => {});
    return { id: now.ticket.id, done: api.endCall(now.ticket.id, said.current) };
  };
  const finish = async (trouble = "") => {
    const ended = hangUp();
    if (!ended) return;
    if (!gone.current) setPhase("ending");
    try {
      const { saved, secondsLeft } = await ended.done;
      if (gone.current) return;
      onMinutes(secondsLeft);
      if (saved) return go(`/s/${ended.id}`, true);
      setProblem(trouble || "That call was too short for feedback, so nothing was saved.");
    } catch (error) {
      if (!gone.current) setProblem(problemOf(error));
    }
    if (!gone.current) setPhase("ready");
  };
  useEffect(() => {
    gone.current = false;
    lesson.begin("interview");
    const leave = () => void hangUp()?.done.catch(() => {});
    addEventListener("pagehide", leave);
    return () => {
      gone.current = true;
      removeEventListener("pagehide", leave);
      leave();
    };
  }, [lesson]);
  useEffect(() => void talk.current?.scrollTo({ top: talk.current.scrollHeight }), [lines]);

  const start = async () => {
    setProblem("");
    setPhase("connecting");
    said.current = [{ who: "interviewer", text: CALL_GREETING }];
    setLines(said.current);
    try {
      // Asked for first, so that a blocked microphone never starts a call.
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true }).catch((error: DOMException) => {
        setProblem(error.name === "NotFoundError" ? "No microphone was found. Plug one in and try again." : "Your browser is blocking the microphone. Allow it from the icon beside the address.");
        return null;
      });
      if (!mic) return setPhase("ready");
      mic.getTracks().forEach((t) => t.stop());
      const { AgentState, BrowserAudioInterface, ConversationAgent, InteractionType } = await import("@sarvam/voice-agents-sdk/browser");
      if (gone.current) return;
      const ticket = await api.startCall();
      const audio = new BrowserAudioInterface(16000);
      // The SDK builds its microphone script on the fly, which our security rules refuse. This is the same script as a file.
      // It also converts each tenth of a second of the voice by itself, which clicks at every join. Ours runs on across them.
      Object.assign(audio, { loadWorklet: (context: AudioContext) => context.audioWorklet.addModule("/call-worklet.js"), resampleForOutput: resampler() });
      const agent = new ConversationAgent({
        // Our server adds the key and the agent's address.
        apiKey: "",
        baseUrl: `${location.origin}/api/live/${ticket.id}/`,
        config: {
          org_id: "ours",
          workspace_id: "ours",
          app_id: "interviewer",
          user_identifier_type: "custom",
          user_identifier: ticket.id,
          interaction_type: InteractionType.CALL,
          input_sample_rate: 16000,
          output_sample_rate: 16000,
          agent_variables: ticket.variables,
        },
        audioInterface: audio,
        stateCallback: (state) => setSpeaking(state === AgentState.SPEAKING),
        transcriptCallback: async ({ role, content }) => {
          said.current = withLine(said.current, (role as string) === "user" ? "you" : "interviewer", content);
          setLines(said.current);
        },
      });
      open.current = { ticket, agent };
      if (gone.current) return void hangUp()?.done.catch(() => {});
      await agent.start();
      if (!(await agent.waitForConnect(12))) return void finish("The interviewer didn't pick up. Try again in a minute.");
      if (!open.current) return;
      const ends = Date.now() + ticket.seconds * 1000;
      setLeft(ticket.seconds);
      setPhase("live");
      open.current.timer = setInterval(() => {
        const seconds = Math.max(0, Math.ceil((ends - Date.now()) / 1000));
        setLeft(seconds);
        if (!seconds) void finish();
      }, 500);
      void agent.waitForDisconnect().then(() => finish("The call dropped before you had said much. Try again."));
    } catch (error) {
      if (open.current) return void finish(PROBLEMS.failed);
      setProblem(problemOf(error));
      setPhase("ready");
    }
  };

  const trouble = problem && (
    <p className="problem" role="alert">
      {problem}
    </p>
  );
  if (me.live !== "ready" || me.secondsLeft < 60 || !me.open)
    return (
      <main className="page">
        <section className="panel message">
          <h1>{me.live !== "ready" ? "Live interviews need an invite code." : me.open ? "You need at least a minute left for a live interview." : PROBLEMS.busy}</h1>
          {trouble}
          {me.live !== "ready" && me.invite && <InviteCode label="Unlock" onIn={() => location.reload()} />}
          <Link className="plain" href="/interview">
            Practise one question instead
          </Link>
        </section>
        {me.live !== "ready" && (
          <section className="panel shelf">
            <CallExample />
          </section>
        )}
      </main>
    );
  if (phase === "ready" || phase === "connecting")
    return (
      <main className="page">
        <section className="panel shelf">
          <h1>A live interview.</h1>
          <p className="lead">
            Five minutes, in English, out loud. The interviewer asks, listens and follows up{me.goal ? `, and knows you are preparing for ${me.goal}` : ""}. Interrupt whenever you like. Feedback comes right after.
          </p>
          <label className="agree">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={phase === "connecting"} />
            <span>
              I agree that Sarvam AI records this call and keeps the recording for a day. बोलो Board can't switch that off. <Link href="/privacy">How this works</Link>
            </span>
          </label>
          {trouble}
          <button className="go" disabled={!agreed || phase === "connecting"} onClick={() => void start()}>
            <Icon name="mic" size={20} /> {phase === "connecting" ? "Connecting…" : "Start the interview"}
          </button>
        </section>
      </main>
    );
  return (
    <main className="page">
      <section className="panel shelf call">
        <header>
          <h1 role="status">{phase === "ending" ? "Looking back at your answers" : speaking ? "The interviewer is speaking" : "Your turn"}</h1>
          <span className="score">{clock(left)}</span>
        </header>
        <div className="talk" role="log" aria-label="Conversation" ref={talk}>
          <Lines lines={lines} />
        </div>
        <button className="go" disabled={phase === "ending"} onClick={() => void finish()}>
          <Icon name="stop" size={20} /> {phase === "ending" ? "Writing your feedback…" : "End the interview"}
        </button>
      </section>
    </main>
  );
}

/** A finished live interview, with the feedback first. */
export function CallReview({ step, session, language }: { step: Step; session: string; language: string }) {
  const lines = JSON.parse(step.heard) as CallLine[];
  return (
    <main className="page">
      <section className="panel shelf call">
        <h1>How it went</h1>
        <p className="lead">{step.said.join(" ") || "The feedback could not be written this time. Everything that was said is below."}</p>
        {step.stronger && (
          <details className="stronger" open>
            <summary>
              A stronger answer <Icon name="down" size={18} />
            </summary>
            <p lang="en-IN">{step.stronger}</p>
            {language !== "en-IN" && <Meaning key={language} session={session} answer={step.stronger} language={language} />}
          </details>
        )}
        <h2>What was said</h2>
        <div className="talk">
          <Lines lines={lines} />
        </div>
        <Link className="go" href="/interview">
          Practise again
        </Link>
      </section>
    </main>
  );
}
