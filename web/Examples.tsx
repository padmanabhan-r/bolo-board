// What live interviews and dubbing really gave back, for people who have not tried them yet. Every word and sound was saved by the app.
import { languageFor } from "../shared/languages";
import type { CallLine } from "../shared/lesson";
import examples from "./examples.json";
import { Lines } from "./Live";

const SHOWN = 3;

export function CallExample() {
  const { lines, said, stronger } = examples.call as { lines: CallLine[]; said: string; stronger: string };
  return (
    <div className="example">
      <h2>Example: a live interview</h2>
      <p className="note">From a real call with the interviewer, word for word. A computer voice played the candidate, preparing for an AI engineer job. The interviewer opened by asking about something they were proud of.</p>
      <div className="talk">
        <Lines lines={lines.slice(0, SHOWN)} />
      </div>
      <details>
        <summary>Read the rest</summary>
        <div className="talk">
          <Lines lines={lines.slice(SHOWN)} />
        </div>
      </details>
      <h3>The feedback</h3>
      <p lang="en-IN">{said}</p>
      <details>
        <summary>A stronger answer</summary>
        <p lang="en-IN">{stronger}</p>
      </details>
    </div>
  );
}

export function ClipExample({ titled = false }: { titled?: boolean }) {
  return (
    <div className="example">
      {titled && <h2>Example: a lecture clip</h2>}
      <p className="note">Nineteen seconds on why the sky is blue, before and after. A computer voice reads the English one. The Hindi one is what the app gave back.</p>
      {examples.clip.map(({ language, sound, words }, i) => {
        const name = languageFor(language)!.name;
        return (
          <div className="example" key={language}>
            <h3>
              {i ? "After" : "Before"}: {name}
            </h3>
            <audio controls preload="none" src={sound} aria-label={`Example clip in ${name}`} />
            <p lang={language}>{words}</p>
          </div>
        );
      })}
    </div>
  );
}
