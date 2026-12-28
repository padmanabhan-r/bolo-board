// Files a learner uploads. Sarvam Vision reads them, the text is cut into passages, and each passage gets a search vector,
// so the tutor can teach from their own notes. A resume is also summed up, so examples can fit their background.
import { FILE_TYPES, MAX_FILE_BYTES, MAX_FILES, type ErrorCode, type StoredFile } from "../shared/lesson";
import { Sarvam } from "./sarvam";
import type { Store } from "./store";

const PASSAGE = 900;
const OVERLAP = 150;
const MOST_PASSAGES = 120;
/** Reading costs Rs 0.50 a page, so each person gets a fair share. */
const MOST_PAGES = 40;
const HOLD_RUPEES = 10;

const where = (personId: string, fileId: string) => `${personId}/${fileId}`;
const ending = (name: string) => name.toLowerCase().match(/\.\w+$/)?.[0] ?? "";

/** Cuts text at paragraph and sentence ends into pieces of about 900 characters that overlap a little. */
export function passagesFrom(text: string): string[] {
  const clean = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  const passages: string[] = [];
  for (let start = 0; start < clean.length && passages.length < MOST_PASSAGES; ) {
    let end = Math.min(clean.length, start + PASSAGE);
    if (end < clean.length) {
      const piece = clean.slice(start, end);
      const stop = Math.max(piece.lastIndexOf("\n"), piece.lastIndexOf(". ") + 1, piece.lastIndexOf("। ") + 1);
      if (stop > PASSAGE / 2) end = start + stop;
    }
    const passage = clean.slice(start, end).trim();
    if (passage.length > 20 || !passages.length) passages.push(passage);
    if (end >= clean.length) break;
    start = end - OVERLAP;
  }
  return passages.filter(Boolean);
}

export class Files {
  constructor(
    readonly store: Store,
    readonly bucket: R2Bucket,
    readonly sarvam: Sarvam,
  ) {}

  async list(personId: string): Promise<StoredFile[]> {
    const files = await this.store.files(personId);
    await Promise.all(files.filter((f) => f.status === "reading" && f.jobId).map((f) => this.advance(personId, f)));
    return (await this.store.files(personId)).map(({ id, name, kind, status, pages }) => ({ id, name, kind, status, pages }));
  }

  async add(personId: string, file: File, kind: StoredFile["kind"]): Promise<{ id: string } | { error: ErrorCode }> {
    const type = ending(file.name);
    if (!FILE_TYPES.includes(type) || !file.size) return { error: "unreadable" };
    if (file.size > MAX_FILE_BYTES) return { error: "too_long" };
    const files = await this.store.files(personId);
    // A new resume takes the place of the old one.
    if (kind === "resume") for (const old of files.filter((f) => f.kind === "resume")) await this.remove(personId, old.id);
    const kept = files.filter((f) => kind !== "resume" || f.kind !== "resume");
    if (kept.length >= MAX_FILES || kept.reduce((sum, f) => sum + f.pages, 0) >= MOST_PAGES) return { error: "too_many_files" };

    const id = crypto.randomUUID();
    const isText = type === ".txt" || type === ".md";
    if (!isText && !(await this.store.takeDaily("file", personId))) return { error: "files_today" };
    if (!isText && !(await this.store.spend(HOLD_RUPEES))) return { error: "busy" };
    let jobId: string | null = null;
    try {
      if (!isText) jobId = await this.sarvam.readDocument(file);
    } catch (error) {
      if (!isText) await this.store.refund(HOLD_RUPEES);
      throw error;
    }
    await this.bucket.put(where(personId, id), file.stream(), { httpMetadata: { contentType: file.type || "application/octet-stream" } });
    await this.store.addFile(personId, { id, name: file.name.slice(0, 120), kind, jobId });
    if (isText) await this.index(personId, id, kind, [await file.text()]);
    return { id };
  }

  async hasRoom(personId: string): Promise<boolean> {
    const files = await this.store.files(personId);
    return files.length < MAX_FILES && files.reduce((sum, f) => sum + f.pages, 0) < MOST_PAGES;
  }

  /** Files a spoken note like any other, named after its first words. */
  addSpoken(personId: string, text: string): Promise<{ id: string } | { error: ErrorCode }> {
    const start = text.split(/\s+/).slice(0, 6).join(" ").replace(/[.,;:!?।]+$/, "");
    return this.add(personId, new File([text], `${start.slice(0, 80)}.txt`, { type: "text/plain" }), "notes");
  }

  /** Checks on a file that is still being read, and files its text away once it is done. */
  async advance(personId: string, file: { id: string; jobId: string | null; kind: StoredFile["kind"] }): Promise<boolean> {
    if (!file.jobId) return true;
    const pages = await this.sarvam.document(file.jobId);
    if (!pages) return false;
    if (!(await this.store.claimFile(file.id))) return true;
    await this.store.refund(HOLD_RUPEES - (pages === "failed" ? 0 : pages.length * 0.5));
    if (pages === "failed") await this.store.failFile(file.id);
    else await this.index(personId, file.id, file.kind, pages);
    return true;
  }

  async index(personId: string, id: string, kind: StoredFile["kind"], pages: string[]): Promise<void> {
    const text = pages.join("\n\n").trim();
    const passages = passagesFrom(text);
    if (!passages.length) return this.store.failFile(id);
    try {
      const batches: string[][] = [];
      for (let i = 0; i < passages.length; i += 32) batches.push(passages.slice(i, i + 32));
      const [vectors, summary] = await Promise.all([Promise.all(batches.map((b) => this.sarvam.embedAll(b))), kind === "resume" ? this.#summary(text) : ""]);
      const all = vectors.flat();
      await this.store.finishFile(id, personId, passages.map((p, i) => ({ text: p, embedding: all[i]! })), pages.length, summary);
    } catch (error) {
      console.error("Indexing failed:", error instanceof Error ? error.message : error);
      await this.store.failFile(id);
    }
  }

  #summary = (text: string) =>
    this.sarvam.writeAll(
      [
        {
          role: "system",
          content:
            "Sum up this resume for a tutor who will use it to pick fitting examples and interview questions. Four short sentences in English: current role and years of experience, main skills, and the two or three projects most worth talking about, with what the person did in each. Leave out the name, contact details, address, age, and anything about family, religion or health. Only what the resume says.",
        },
        { role: "user", content: text.slice(0, 9000) },
      ],
      260,
    );

  async remove(personId: string, id: string): Promise<void> {
    await Promise.all([this.bucket.delete(where(personId, id)), this.store.deleteFile(personId, id)]);
  }
  async removeAll(personId: string): Promise<void> {
    const { objects } = await this.bucket.list({ prefix: `${personId}/` });
    if (objects.length) await this.bucket.delete(objects.map((o) => o.key));
  }
}
