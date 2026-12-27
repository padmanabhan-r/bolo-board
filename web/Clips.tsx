// Lecture clips: a short piece of someone teaching, heard again in the learner's own language.
import { useEffect, useRef, useState } from "react";
import { languageFor } from "../shared/languages";
import { MAX_DUB_SECONDS, type DubbedClip, type Me } from "../shared/lesson";
import { ClipExample } from "./Examples";
import { ClipError, cutClip } from "./audio";
import { api } from "./api";
import { Icon } from "./Icons";
import { Delete } from "./Delete";
import { problemOf } from "./words";

const CUT = {
  too_big: "That file is over 25 MB. Trim it to the part you want and try again.",
  no_sound: "No sound was found in that file. Try an MP3, M4A, WAV or MP4.",
};

export function Clips({ me, onReady }: { me: Me; onReady: () => void }) {
  const [clips, setClips] = useState<DubbedClip[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const language = languageFor(me.language)?.name ?? "English";
  const working = clips?.some((c) => c.status === "dubbing") ?? false;

  useEffect(() => void api.clips().then(setClips, (e: unknown) => setProblem(problemOf(e))), []);
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(
      () =>
        void api.clips().then(
          (next) => {
            setClips(next);
            // Its words have just joined the notes.
            if (!next.some((c) => c.status === "dubbing")) onReady();
          },
          () => {},
        ),
      5000,
    );
    return () => clearInterval(timer);
  }, [working]);

  // What this person has left, or what everyone has left today if that is less.
  const mine = MAX_DUB_SECONDS - (clips ?? []).filter((c) => c.status !== "failed").reduce((sum, c) => sum + c.seconds, 0);
  const left = Math.min(mine, me.dubLeft);
  const add = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setProblem("");
    try {
      setClips(await api.addClip(await cutClip(file, left), file.name.replace(/\.\w+$/, ""), me.language || "en-IN"));
    } catch (error) {
      setProblem(error instanceof ClipError ? CUT[error.problem] : problemOf(error));
    }
    setBusy(false);
  };

  return (
    <>
      <h2>Lecture clips</h2>
      <p className="note">Add a recording of someone teaching. Its first {MAX_DUB_SECONDS} seconds come back spoken in {language}, and the words join your notes.</p>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {clips && clips.length > 0 && (
        <ul className="rows clips">
          {clips.map((c) => (
            <li key={c.id} className={c.status}>
              <span>
                <strong>{c.name}</strong>
                <small role={c.status === "dubbing" ? "status" : undefined}>
                  {c.status === "dubbing" && `Being spoken again in ${languageFor(c.language)?.name}. This takes a minute or two`}
                  {c.status === "ready" && `${languageFor(c.language)?.name} · ${Math.round(c.seconds)} seconds`}
                  {c.status === "failed" && "Couldn't be dubbed. Try a clip with one clear voice"}
                </small>
                {c.status === "ready" && (
                  <>
                    <audio controls preload="none" src={`/api/clips/${c.id}`} aria-label={`${c.name} in ${languageFor(c.language)?.name}`} />
                    {c.words && (
                      <details>
                        <summary>Read it</summary>
                        <p lang={c.language}>{c.words}</p>
                      </details>
                    )}
                  </>
                )}
              </span>
              <Delete what={c.name} onDelete={() => api.deleteClip(c.id).then(() => setClips((now) => now!.filter((x) => x.id !== c.id)), (e: unknown) => setProblem(problemOf(e)))} />
            </li>
          ))}
        </ul>
      )}
      {clips && left < 5 && mine >= 5 && (
        <>
          <p className="note">The dubbing is all used for now. Try again tomorrow. Here is what it does.</p>
          <ClipExample />
        </>
      )}
      {clips && left >= 5 && (
        <>
          <input
            ref={picker}
            type="file"
            className="hidden"
            tabIndex={-1}
            aria-label="Recording to add"
            accept="audio/*,video/mp4,video/quicktime,video/webm"
            onChange={(e) => {
              void add(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button className="plain" disabled={busy || working || !me.open} onClick={() => picker.current?.click()}>
            <Icon name="upload" size={18} /> {busy ? "Sending it…" : "Add a recording"}
          </button>
          <p className="note">
            {left < MAX_DUB_SECONDS ? `${Math.floor(left)} seconds left. ` : ""}Only add recordings you are allowed to use. The voice you hear is Sarvam's, never a copy of the speaker's.
          </p>
        </>
      )}
      {clips && mine < 5 && <p className="note">You have used your {MAX_DUB_SECONDS} seconds of dubbing.</p>}
    </>
  );
}
