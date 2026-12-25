// The microphone. It is on only between the tap and the end of the sentence, and the browser's red dot goes out after.
import { MAX_CLIP_SECONDS } from "../shared/lesson";
import { Ear, loudness, resample, split, toWav } from "./audio";

export type MicProblem = "blocked" | "missing";
export class MicError extends Error {
  constructor(readonly problem: MicProblem) {
    super(problem);
  }
}

const CHUNKS_PER_SECOND = 40;
const GIVE_UP_SECONDS = 9;

export interface Listening {
  /** WAV files of what was said, or null when nothing was. */
  done: Promise<Blob[] | null>;
  /** Finish now and keep what was said. */
  stop(): void;
  /** Throw it away. */
  cancel(): void;
}

export async function listen({ quiet, longest, onLevel }: { quiet: number; longest: number; onLevel: (level: number, seconds: number) => void }): Promise<Listening> {
  if (!navigator.mediaDevices?.getUserMedia) throw new MicError("missing");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).catch((error: DOMException) => {
    throw new MicError(error.name === "NotFoundError" ? "missing" : "blocked");
  });
  const context = new AudioContext();
  const close = () => {
    stream.getTracks().forEach((t) => t.stop());
    if (context.state !== "closed") void context.close();
  };
  try {
    await context.audioWorklet.addModule("/recorder-worklet.js");
    await context.resume();
  } catch (error) {
    close();
    throw error;
  }

  const chunks: Float32Array[] = [];
  const ear = new Ear();
  const node = new AudioWorkletNode(context, "recorder", { numberOfOutputs: 0 });
  let finish: (keep: boolean) => void = () => {};
  const done = new Promise<Blob[] | null>((resolve) => {
    let finished = false;
    finish = (keep) => {
      if (finished) return;
      finished = true;
      close();
      onLevel(0, 0);
      if (!keep || ear.start === null) return resolve(null);
      // A little air before the first word and after the last, and none of the silence around them.
      const from = Math.max(0, ear.start - 12);
      const kept = chunks.slice(from, ear.end + 14);
      const all = new Float32Array(kept.reduce((sum, c) => sum + c.length, 0));
      let at = 0;
      for (const c of kept) {
        all.set(c, at);
        at += c.length;
      }
      resolve(split(resample(all, context.sampleRate), MAX_CLIP_SECONDS).map((piece) => toWav(piece)));
    };
  });
  node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
    chunks.push(data);
    const level = loudness(data);
    const silent = ear.hear(level);
    const seconds = chunks.length / CHUNKS_PER_SECOND;
    onLevel(Math.min(1, level * 7), seconds);
    if (silent > quiet * CHUNKS_PER_SECOND || seconds >= longest) finish(true);
    else if (ear.start === null && seconds > GIVE_UP_SECONDS) finish(false);
  };
  context.createMediaStreamSource(stream).connect(node);
  // Unplugging the microphone ends the turn with what was heard so far.
  stream.getAudioTracks()[0]!.onended = () => finish(true);
  return { done, stop: () => finish(true), cancel: () => finish(false) };
}
