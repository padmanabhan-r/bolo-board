// Plays the tutor's sentences one after another, without gaps, and says when each one starts.
export interface Clip {
  index: number;
  /** MP3 bytes, or null when a sentence could not be spoken. */
  audio: Promise<ArrayBuffer | null>;
}

export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer as ArrayBuffer;

export class Player {
  #context: AudioContext | null = null;
  #round = 0;
  #queue: Promise<void> = Promise.resolve();
  #next = 0;
  #playing = new Set<AudioBufferSourceNode>();
  #timers = new Set<number>();
  onStart: (index: number, seconds: number) => void = () => {};

  /** Browsers only allow sound after a tap, so this is called from one. */
  unlock() {
    this.#context ??= new AudioContext();
    if (this.#context.state !== "running") void this.#context.resume();
  }

  add({ index, audio }: Clip) {
    const round = this.#round;
    this.#queue = this.#queue.then(async () => {
      const bytes = await audio.catch(() => null);
      const context = this.#context;
      if (round !== this.#round || !context) return;
      const buffer = bytes && (await context.decodeAudioData(bytes).catch(() => null));
      if (round !== this.#round) return;
      const start = Math.max(context.currentTime + 0.03, this.#next);
      const seconds = buffer?.duration ?? 0;
      this.#next = start + seconds + 0.12;
      this.#later((start - context.currentTime) * 1000, () => this.onStart(index, seconds));
      if (buffer) this.#start(context, buffer, start);
    });
  }

  /** Says something at once, ahead of everything that is waiting. The next sentence starts after it. */
  async interject(audio: Promise<ArrayBuffer | null>, still: () => boolean) {
    const round = this.#round;
    const bytes = await audio.catch(() => null);
    const context = this.#context;
    const buffer = bytes && context && (await context.decodeAudioData(bytes).catch(() => null));
    if (!buffer || round !== this.#round || !still()) return;
    const start = Math.max(context.currentTime + 0.03, this.#next);
    this.#next = start + buffer.duration + 0.25;
    this.#start(context, buffer, start);
  }

  #start(context: AudioContext, buffer: AudioBuffer, at: number) {
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.connect(context.destination);
    node.onended = () => this.#playing.delete(node);
    this.#playing.add(node);
    node.start(at);
  }

  /** Nothing added from now on is said until this is done. */
  wait(until: Promise<void>) {
    this.#queue = this.#queue.then(() => until);
  }

  /** Resolves when everything added so far has been heard, or was stopped. */
  async finished(): Promise<void> {
    const round = this.#round;
    await this.#queue;
    const left = this.#context ? this.#next - this.#context.currentTime : 0;
    if (round === this.#round && left > 0) await new Promise<void>((resolve) => this.#later(left * 1000, resolve));
  }

  stop() {
    this.#round++;
    this.#next = 0;
    this.#queue = Promise.resolve();
    for (const node of this.#playing) node.stop();
    this.#playing.clear();
    for (const timer of this.#timers) clearTimeout(timer);
    this.#timers.clear();
  }

  #later(ms: number, run: () => void) {
    const timer = window.setTimeout(() => {
      this.#timers.delete(timer);
      run();
    }, Math.max(0, ms));
    this.#timers.add(timer);
  }
}
