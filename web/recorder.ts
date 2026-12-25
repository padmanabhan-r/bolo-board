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

/** Loads what the microphone needs ahead of the tap, so the first word is never lost to the network. */
let ready: Promise<AudioContext> | null = null;
export const prepare = () => (ready ??= open());
async function open(): Promise<AudioContext> {
  const context = new AudioContext();
  await context.audioWorklet.addModule("/recorder-worklet.js");
  return context;
}

export async function listen({ quiet, longest, onLevel }: { quiet: number; longest: number; onLevel: (level: number, seconds: number) => void }): Promise<Listening> {
  if (!navigator.mediaDevices?.getUserMedia) throw new MicError("missing");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).catch((error: DOMException) => {
    throw new MicError(error.name === "NotFoundError" ? "missing" : "blocked");
  });
  const release = () => stream.getTracks().forEach((t) => t.stop());
  const connect = async () => {
    const context = await prepare();
    await context.resume();
    return { context, source: context.createMediaStreamSource(stream) };
  };
  // A headset plugged in since then can change the sound's rate, and some browsers then need a new start.
  const { context, source } = await connect()
    .catch(() => {
      ready = null;
      return connect();
    })
    .catch((error) => {
      ready = null;
      release();
      throw error;
    });

  const chunks: Float32Array[] = [];
  const ear = new Ear();
  const node = new AudioWorkletNode(context, "recorder", { numberOfOutputs: 0 });
  let finish: (keep: boolean) => void = () => {};
  const done = new Promise<Blob[] | null>((resolve) => {
    let finished = false;
    finish = (keep) => {
      if (finished) return;
      finished = true;
      release();
      source.disconnect();
      node.port.onmessage = null;
      void context.suspend();
      onLevel(0, 0);
      if (!keep || ear.start === null) return resolve(null);
      // A full second before the first loud sound, because a soft first word is easy to miss, and a little after the last.
      const from = Math.max(0, ear.start - CHUNKS_PER_SECOND);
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
  source.connect(node);
  // Unplugging the microphone ends the turn with what was heard so far.
  stream.getAudioTracks()[0]!.onended = () => finish(true);
  return { done, stop: () => finish(true), cancel: () => finish(false) };
}
