// Every call to Sarvam goes through here, and each one adds what it cost to `rupees`.
import { languageFor, type LanguageCode } from "../shared/languages";
import type { Word } from "../shared/voice";

const BASE = "https://api.sarvam.ai";

// Rupees, from sarvam.ai/api-pricing on 25 Dec 2026.
const PRICE = {
  hearPerSecond: 0.49 / 60,
  speakPerCharacter: 2 / 1000,
  tutorIn: 10 / 1e6,
  tutorOut: 25 / 1e6,
  drawIn: 14 / 1e6,
  drawOut: 55 / 1e6,
  decideIn: 4 / 1e6,
  readPerPage: 0.5,
  dictatePerSecond: 0.5 / 60,
  translatePerCharacter: 2 / 1000,
};
/** Dubbing, for each second and language. */
export const DUB_PER_SECOND = 40 / 60;
/** Bulbul's MP3s are 128 kbit/s, so their length follows from their size. */
const MP3_BYTES_PER_SECOND = 16_000;

/** How long a quick call may take, in milliseconds, before it is let go and asked once more. They normally answer in a second or two. */
const QUICK: Record<string, number> = { "/text-to-speech": 9000, "/v2/systemone": 9000, "/v2/embeddings": 6000, "/speech-to-text": 15_000 };
/** The longest any other call may take. */
const LONGEST = 60_000;

export class SarvamError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(`Sarvam answered ${status}: ${detail.slice(0, 300)}`);
  }
}

export type Message = { role: "system" | "user" | "assistant"; content: string };
export type Question =
  | { type: "noul"; instructions: string; criteria?: { true: string; false: string } }
  | { type: "choice"; instructions: string; criteria: Record<string, string> }
  | { type: "score"; instructions: string; criteria: string[] };
export interface Answer {
  noul?: number;
  choice?: string;
  confidence?: number;
  score?: number;
}

export class Sarvam {
  rupees = 0;
  /** Seconds of speech made so far. */
  spoken = 0;
  /** Seconds of speech this person may still hear. After that the words arrive without a voice. */
  voiceLeft = Infinity;

  constructor(
    readonly key: string,
    readonly request: typeof fetch = (...args) => fetch(...args),
    readonly signal?: AbortSignal,
  ) {}

  /** Speech to text. Technical English stays in English letters; the rest stays in the speaker's own script. */
  async transcribe(wav: Uint8Array<ArrayBuffer>, seconds: number, language: LanguageCode, terms: string[] = []): Promise<string> {
    return (await this.#hear(wav, seconds, language, terms)).text;
  }
  /** The same, with the time of every word. */
  listen = (wav: Uint8Array<ArrayBuffer>, seconds: number, language: LanguageCode, terms: string[] = []) => this.#hear(wav, seconds, language, terms, true);
  async #hear(wav: Uint8Array<ArrayBuffer>, seconds: number, language: LanguageCode, terms: string[], timed = false): Promise<{ text: string; words: Word[] }> {
    const form = new FormData();
    form.append("file", new Blob([wav], { type: "audio/wav" }), "speech.wav");
    form.append("model", "saaras:v4");
    form.append("mode", language === "en-IN" ? "transcribe" : "codemix");
    form.append("language_code", language);
    if (timed) form.append("timestamp_granularity", "word");
    if (terms.length) form.append("keyterms", JSON.stringify(terms));
    const { transcript, words } = await this.#send<{ transcript: string; words?: Word[] }>("/speech-to-text", form);
    this.rupees += seconds * PRICE.hearPerSecond;
    return { text: transcript.trim(), words: words ?? [] };
  }

  /** Dictate: what the speaker meant to write, without the "um"s and false starts. */
  async dictate(wav: Uint8Array<ArrayBuffer>, seconds: number, language: LanguageCode): Promise<string> {
    const form = new FormData();
    form.append("file", new Blob([wav], { type: "audio/wav" }), "note.wav");
    form.append("model", "dictate-v1");
    // Dictate spells Odia's code its own way.
    form.append("language_code", language === "od-IN" ? "or-IN" : language);
    if (language !== "en-IN") form.append("mode", "codemix");
    const { text } = await this.#send<{ text: string }>("/v2/dictate", form);
    this.rupees += seconds * PRICE.dictatePerSecond;
    return text.trim();
  }

  /** Mayura: English into everyday speech in another language, with technical terms left in English. */
  async translate(english: string, language: LanguageCode): Promise<string> {
    const { translated_text } = await this.#send<{ translated_text: string }>("/translate", {
      input: english,
      source_language_code: "en-IN",
      target_language_code: language,
      model: "mayura:v1",
      mode: "modern-colloquial",
    });
    this.rupees += english.length * PRICE.translatePerCharacter;
    return translated_text.trim();
  }

  /** Text to speech, as a base64 MP3. */
  async speak(text: string, language: LanguageCode, voice: string = languageFor(language)!.voice): Promise<string> {
    const { audios } = await this.#send<{ audios: string[] }>("/text-to-speech", {
      // In capitals the voice spells it out. People say it as a word.
      text: text.replace(/\bRAG\b/g, "Rag"),
      language_code: language,
      model: "bulbul:v4-flash",
      speaker: voice,
      output_audio_codec: "mp3",
    });
    const mp3 = audios[0]!;
    this.rupees += text.length * PRICE.speakPerCharacter;
    this.spoken += (mp3.length * 0.75) / MP3_BYTES_PER_SECOND;
    return mp3;
  }

  async embed(text: string): Promise<number[]> {
    return (await this.embedAll([text]))[0]!;
  }
  async embedAll(texts: string[]): Promise<number[][]> {
    const { data } = await this.#send<{ data: { index: number; embedding: number[] }[] }>("/v2/embeddings", { model: "embeddinggemma-2", input: texts });
    return data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
  }

  /** Sarvam Vision reads PDFs, photos and Word files. This starts the job; `document` asks how it is going. */
  async readDocument(file: File): Promise<string> {
    const form = new FormData();
    form.append("file", file, file.name);
    form.append("language", "en-IN");
    form.append("output_format", "md");
    form.append("digital_text", "true");
    return (await this.#send<{ job_id: string }>("/doc-ai/v1/job/parse", form)).job_id;
  }
  /** The text of each page, `null` while it is still being read, or "failed". */
  async document(jobId: string): Promise<string[] | "failed" | null> {
    const { status } = await this.#get<{ status: string }>(`/doc-ai/v1/job/${jobId}/status`);
    if (status === "failed" || status === "rejected") return "failed";
    if (status !== "completed" && status !== "partially_completed") return null;
    type Block = { text?: string | null; reading_order?: number };
    const { documents } = await this.#get<{ documents: { pages?: { blocks?: Block[] }[] }[] }>(`/doc-ai/v1/job/${jobId}/results`);
    const pages = documents.flatMap((d) => d.pages ?? []);
    this.rupees += pages.length * PRICE.readPerPage;
    return pages.map(({ blocks = [] }) =>
      blocks
        .toSorted((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0))
        .map((b) => (b.text ?? "").replace(/<\/(?:td|th)>/g, " ").replace(/<\/tr>/g, "\n").replace(/<[^>]+>/g, ""))
        .join("\n"),
    );
  }

  /** Content Studio's dubbing takes four steps: make a job, upload the sound, start it, then ask how it is going. */
  async makeDub(name: string, to: LanguageCode): Promise<{ id: string; address: string }> {
    // Dubbing spells Odia's code its own way.
    const target = to === "od-IN" ? "or-IN" : to;
    const { data } = await this.#send<{ data: { job_id: string; upload_url: string } }>("/dubbing/jobs", {
      src_lang: "auto",
      target_langs: [target],
      export_options: ["audio", "srt"],
      voice_cloning: false,
      num_speakers: 1,
      voice_id: "ishita",
      job_name: name,
    });
    return { id: data.job_id, address: data.upload_url };
  }
  async uploadDub(address: string, wav: Uint8Array<ArrayBuffer>): Promise<void> {
    // The address is signed, so the key stays here.
    const res = await this.request(address, { method: "PUT", headers: { "content-type": "audio/wav", "x-ms-blob-type": "BlockBlob" }, body: wav });
    if (!res.ok) throw new SarvamError(res.status, await res.text());
  }
  async startDub(jobId: string): Promise<void> {
    await this.#send(`/dubbing/jobs/${jobId}/start`, {});
  }
  /** Where the dubbed sound and its subtitles are, `null` while they are being made, or "failed". */
  async dubbed(jobId: string): Promise<{ audio: string; words: string } | "failed" | null> {
    const { data: job } = await this.#get<{ data: { status: string } }>(`/dubbing/jobs/${jobId}/live-status`);
    if (job.status === "failed" || job.status === "deleted") return "failed";
    if (job.status !== "completed" && job.status !== "partial_failure") return null;
    type Made = { export_type: string; status: string; download_url?: string | null };
    const { data } = await this.#get<{ data: { exports: Made[] | null } }>(`/dubbing/jobs/${jobId}/export-status?limit=20`);
    const made = data.exports ?? [];
    if (made.some((e) => e.status === "failed")) return "failed";
    const at = (type: string) => made.find((e) => e.export_type === type && e.status === "completed")?.download_url;
    const [audio, words] = [at("audio"), at("srt")];
    return audio && words ? { audio, words } : null;
  }
  async fetchDub(address: string): Promise<Response> {
    const res = await this.request(address);
    if (!res.ok) throw new SarvamError(res.status, await res.text());
    return res;
  }

  /** Sarvam Prism: answers fixed questions about `state`, with a probability for every option. */
  async decide<Q extends Record<string, Question>>(state: unknown, questions: Q): Promise<Record<keyof Q, Answer>> {
    const { answers, usage } = await this.#send<{ answers: Record<keyof Q, Answer>; usage: { input_tokens: number } }>("/v2/systemone", {
      model: "sarvam-prism",
      state,
      questions,
    });
    this.rupees += usage.input_tokens * PRICE.decideIn;
    return answers;
  }

  /** Sarvam 105B, piece by piece as it is written. */
  async *write(messages: Message[], maxTokens: number): AsyncGenerator<string> {
    const res = await this.#post("/v2/chat/completions", {
      model: "sarvam-105b-conversations",
      messages,
      max_tokens: maxTokens,
      temperature: 0.4,
      stream: true,
    });
    let waiting = "";
    for await (const chunk of res.body!.pipeThrough(new TextDecoderStream())) {
      const lines = (waiting + chunk).split("\n");
      waiting = lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith("data: {")) continue;
        const part = JSON.parse(line.slice(6)) as {
          choices?: { delta?: { content?: string | null } }[];
          usage?: { prompt_tokens: number; completion_tokens: number } | null;
        };
        if (part.usage) this.rupees += part.usage.prompt_tokens * PRICE.tutorIn + part.usage.completion_tokens * PRICE.tutorOut;
        const text = part.choices?.[0]?.delta?.content;
        if (text) yield text;
      }
    }
  }

  async writeAll(messages: Message[], maxTokens: number): Promise<string> {
    let all = "";
    for await (const piece of this.write(messages, maxTokens)) all += piece;
    return all.trim();
  }

  /** For the drawing model, whose replies are read in draw.ts. */
  countDrawing(usage: { prompt_tokens: number; completion_tokens: number }) {
    this.rupees += usage.prompt_tokens * PRICE.drawIn + usage.completion_tokens * PRICE.drawOut;
  }

  async #send<T>(path: string, body: FormData | object): Promise<T> {
    return (await (await this.#post(path, body)).json()) as T;
  }

  async #get<T>(path: string): Promise<T> {
    const res = await this.request(BASE + path, { headers: { "api-subscription-key": this.key }, signal: this.#until(LONGEST) });
    if (!res.ok) throw new SarvamError(res.status, await res.text());
    return (await res.json()) as T;
  }

  /** Stops when the learner leaves, or when this much time has passed. */
  #until = (ms: number) => AbortSignal.any([AbortSignal.timeout(ms), ...(this.signal ? [this.signal] : [])]);

  async #post(path: string, body: FormData | object): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      const isForm = body instanceof FormData;
      const res = await this.request(BASE + path, {
        method: "POST",
        headers: { "api-subscription-key": this.key, ...(isForm ? {} : { "content-type": "application/json" }) },
        body: isForm ? body : JSON.stringify(body),
        signal: this.#until(QUICK[path] ?? LONGEST),
      }).catch((error: unknown) => {
        if (attempt === 1 && path in QUICK && (error as Error).name === "TimeoutError") return null;
        throw error;
      });
      if (!res) continue;
      if (res.ok) return res;
      const error = new SarvamError(res.status, await res.text());
      // A full queue or a hiccup is worth one more try. A bad key or an empty account is not.
      if (attempt === 2 || (res.status !== 429 && res.status < 500)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
}
