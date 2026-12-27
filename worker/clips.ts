// Lecture clips: a short piece of someone teaching, dubbed into the learner's own language by Sarvam. The new words also go
// into the learner's notes, so the tutor can teach from them. The voice is one of Sarvam's own; nobody's voice is copied.
import { languageFor, type LanguageCode } from "../shared/languages";
import { MAX_DUB_SECONDS, type DubbedClip, type ErrorCode } from "../shared/lesson";
import type { Files } from "./files";
import { DUB_PER_SECOND, type Sarvam } from "./sarvam";
import type { ClipRow, Store } from "./store";

/** Dubbing is the dearest thing here, so everyone together gets this much a day. */
export const DUB_SECONDS_A_DAY = 80;
const GIVE_UP_AFTER = 20 * 60_000;

const where = (personId: string, id: string) => `${personId}/clips/${id}.wav`;

/** The words of a subtitle file, without its numbers and times. */
export const wordsFrom = (srt: string) =>
  srt
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .map((block) => block.split("\n").filter((line, i) => !(i === 0 && /^\d+$/.test(line.trim())) && !line.includes("-->")).join(" ").trim())
    .filter(Boolean)
    .join(" ");

export class Clips {
  constructor(
    readonly store: Store,
    readonly bucket: R2Bucket,
    readonly sarvam: Sarvam,
    readonly files: Files,
  ) {}

  /** Seconds this person can still have dubbed today. */
  async left(personId: string): Promise<number> {
    const { mine, today, rupees } = await this.store.dubbed(personId, Date.now());
    return Math.max(0, Math.floor(Math.min(MAX_DUB_SECONDS - mine, DUB_SECONDS_A_DAY - today, (this.store.shared - rupees) / DUB_PER_SECOND)));
  }

  async list(personId: string): Promise<DubbedClip[]> {
    const open = (await this.store.clips(personId)).filter((c) => c.status === "dubbing" || c.status === "saving");
    await Promise.all(open.map((c) => this.advance(personId, c).catch((error) => console.error("A clip got stuck:", error instanceof Error ? error.message : error))));
    return (await this.store.clips(personId)).map(({ id, name, language, seconds, status, words }) => ({ id, name, language, seconds, words, status: status === "saving" ? "dubbing" : status }));
  }

  async add(personId: string, name: string, wav: Uint8Array<ArrayBuffer>, length: number, to: LanguageCode): Promise<ErrorCode | null> {
    // Sarvam counts whole seconds.
    const seconds = Math.ceil(length);
    const id = crypto.randomUUID();
    if (!(await this.store.bookClip({ id, personId, name, language: to, seconds }, Date.now(), MAX_DUB_SECONDS, DUB_SECONDS_A_DAY))) return "clip_limit";
    const rupees = seconds * DUB_PER_SECOND;
    if (!(await this.store.spend(rupees, this.store.shared))) {
      await this.store.dropClip(id);
      return "busy";
    }
    let started = false;
    try {
      const job = await this.sarvam.makeDub(name, to);
      await this.sarvam.uploadDub(job.address, wav);
      started = true;
      await this.sarvam.startDub(job.id);
      await this.store.startClip(id, job.id);
    } catch (error) {
      // Nothing is charged before the job starts. After that it may be, so it stays counted.
      if (started) await this.store.failClip(id);
      else await Promise.all([this.store.dropClip(id), this.store.refund(rupees)]);
      throw error;
    }
    return null;
  }

  /** Checks on a clip that is being dubbed, and keeps its sound and words once it is done. */
  async advance(personId: string, clip: ClipRow): Promise<void> {
    if (!clip.jobId) return;
    const dub = await this.sarvam.dubbed(clip.jobId);
    if (dub === "failed" || (!dub && Date.now() - clip.madeAt > GIVE_UP_AFTER)) return this.store.failClip(clip.id);
    if (!dub || !(await this.store.claimClip(clip.id, Date.now()))) return;
    try {
      const [sound, srt] = await Promise.all([this.sarvam.fetchDub(dub.audio), this.sarvam.fetchDub(dub.words).then((r) => r.text())]);
      await this.bucket.put(where(personId, clip.id), sound.body, { httpMetadata: { contentType: "audio/wav" } });
      const words = wordsFrom(srt);
      // Deleted while it was being saved: leave nothing behind.
      if (!(await this.store.finishClip(clip.id, words))) return void (await this.bucket.delete(where(personId, clip.id)));
      if (words && (await this.files.hasRoom(personId))) {
        const language = languageFor(clip.language)?.name ?? "";
        await this.files.add(personId, new File([words], `${clip.name} (${language}).txt`, { type: "text/plain" }), "notes").catch(() => {});
      }
    } catch (error) {
      await this.store.unclaimClip(clip.id);
      throw error;
    }
  }

  /** The dubbed sound. Phones ask for it in parts. */
  async play(personId: string, id: string, asked: Headers): Promise<Response | null> {
    const part = asked.has("range");
    const object = await this.bucket.get(where(personId, id), part ? { range: asked } : undefined);
    if (!object) return null;
    const headers = new Headers({ "content-type": "audio/wav", "accept-ranges": "bytes", "cache-control": "private, max-age=3600" });
    if (!part || !object.range) {
      headers.set("content-length", String(object.size));
      return new Response(object.body, { headers });
    }
    const range = object.range as { offset?: number; length?: number; suffix?: number };
    const start = range.suffix === undefined ? (range.offset ?? 0) : Math.max(0, object.size - range.suffix);
    const length = Math.min(range.length ?? object.size - start, object.size - start);
    headers.set("content-range", `bytes ${start}-${start + length - 1}/${object.size}`);
    headers.set("content-length", String(length));
    return new Response(object.body, { status: 206, headers });
  }

  async remove(personId: string, id: string): Promise<void> {
    await this.store.deleteClip(personId, id);
    await this.bucket.delete(where(personId, id));
  }
}
