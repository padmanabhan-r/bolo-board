// Everything we keep, in Cloudflare D1: people and their minutes, sessions, what was said, and uploaded files.
import { FREE_SECONDS, TRIAL_SECONDS, type Board, type Comeback, type Exchange, type Marks, type Mode, type Progress, type SessionSummary, type StoredFile, type Topic, type Week } from "../shared/lesson";
import type { Missed, Part } from "./missed";
import { likeness, pack, unpack } from "./vectors";

export interface Person {
  id: string;
  name: string;
  email: string;
  picture: string;
  language: string;
  goal: string;
  agreed: boolean;
  secondsLeft: number;
}
export interface Session {
  id: string;
  mode: Mode;
  language: string;
  title: string;
}
export interface Hold {
  personId: string;
  seconds: number;
  rupees: number;
}
export interface FileRow extends StoredFile {
  jobId: string | null;
  summary: string;
}
export interface ClipRow {
  id: string;
  name: string;
  language: string;
  seconds: number;
  status: "dubbing" | "saving" | "ready" | "failed";
  jobId: string | null;
  words: string;
  madeAt: number;
}
export interface PlanRow {
  status: "planning" | "ready" | "failed";
  madeAt: number;
  conversation: string | null;
  turn: string | null;
  week: Week | null;
}
export interface Passage {
  file: string;
  text: string;
  score: number;
}

/** The day turns at midnight UTC, for every daily limit. */
const dayStart = (now: number) => now - (now % 86_400_000);

/** Less than this is too short for a question and its answer. */
const SHORTEST_TURN = 15;
const MISSED = "SELECT id, topic, board, explanation, parts, tries, due_at AS dueAt FROM missed WHERE person_id = ?";
interface MissedRow extends Pick<Missed, "id" | "explanation" | "tries" | "dueAt"> {
  topic: string;
  board: string;
  parts: string;
}
const missedFrom = (r: MissedRow | null): Missed | null => r && { ...r, topic: JSON.parse(r.topic) as Topic, board: JSON.parse(r.board) as Board, parts: JSON.parse(r.parts) as Part[] };
const read = <T>(text: string | null): T | null => (text ? (JSON.parse(text) as T) : null);
const PERSON = "SELECT id, name, email, picture, language, goal, agreed_at, seconds_used FROM people WHERE id = ?";
const FILES = "SELECT id, name, kind, status, pages, summary, job_id AS jobId FROM files WHERE person_id = ? ORDER BY created_at DESC, rowid DESC";
const SESSION = "SELECT id, mode, language, title FROM sessions WHERE id = ? AND person_id = ?";
const EXCHANGES = "SELECT kind, heard, said, stronger, topic, board, marks, sources FROM exchanges WHERE session_id = ? ORDER BY id";
interface PersonRow extends Omit<Person, "agreed" | "secondsLeft"> {
  agreed_at: string | null;
  seconds_used: number;
}
interface ExchangeRow extends Pick<Exchange, "kind" | "heard" | "said" | "stronger"> {
  topic: string | null;
  board: string | null;
  marks: string | null;
  sources: string | null;
}
/** Trials stop here each day. They, live interviews and dubbing stop once this share of the budget is gone, so ordinary lessons still have some. */
const TRIALS_A_DAY = 20;
const TRIALS_EACH = 3;
const TRIAL_SHARE = 0.75;
/** What someone signed out can do each day: answer the front page's question, or ask one of their own. A network can be a whole office, so it gets a few. */
export const FREE = {
  answer: { mark: "try:", day: 30, each: 5, rupees: 2 },
  question: { mark: "ask:", day: 15, each: 3, rupees: 4 },
};
export type Free = keyof typeof FREE;
/** What costs credit but no minutes, so each person gets so many a day. */
const DAILY = { file: 15, redraw: 20 };
/** Each kind is counted beside trials, under its own mark. The codes themselves never hold a colon. */
const left = ({ mark, day }: (typeof FREE)[Free]) => `(SELECT COALESCE(SUM(count), 0) FROM trials WHERE day = ?1 AND visitor LIKE '${mark}%') < ${day}`;

const personFrom = ({ agreed_at, seconds_used, ...rest }: PersonRow): Person => ({ ...rest, agreed: Boolean(agreed_at), secondsLeft: Math.max(0, FREE_SECONDS - seconds_used) });
const exchangeFrom = (r: ExchangeRow): Exchange => ({ ...r, topic: read<Topic>(r.topic), board: read<Board>(r.board), marks: read<Marks>(r.marks), sources: read<string[]>(r.sources) ?? [] });
const write = (value: unknown) => (value == null ? null : JSON.stringify(value));

export class Store {
  constructor(
    readonly db: D1Database,
    readonly budget: number,
  ) {}
  /** The part of the budget that everything except ordinary lessons shares. */
  get shared(): number {
    return this.budget * TRIAL_SHARE;
  }

  // People

  /** Adds someone the first time, and brings back their minutes and history every time after. */
  async signIn(subject: string, { name = "", email = "", picture = "" } = {}): Promise<string> {
    const row = await this.db
      .prepare("INSERT INTO people (id, subject, name, email, picture) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (subject) DO UPDATE SET name = ?3, email = ?4, picture = ?5 RETURNING id")
      .bind(crypto.randomUUID(), subject, name.slice(0, 80), email.slice(0, 200), picture.slice(0, 400))
      .first<{ id: string }>();
    return row!.id;
  }

  /** A new account with only a few minutes in it. Null when this visitor, or everyone together, has had enough for today. */
  async startTrial(visitor: string, subject: string): Promise<string | null> {
    const day = new Date().toISOString().slice(0, 10);
    const [, mine] = await this.db.batch([
      this.db.prepare("DELETE FROM trials WHERE day < ?").bind(day),
      this.db
        .prepare(
          `INSERT INTO trials (day, visitor, count) SELECT ?1, ?2, 1
           WHERE (SELECT COALESCE(SUM(count), 0) FROM trials WHERE day = ?1 AND visitor NOT LIKE '%:%') < ?3 AND (SELECT rupees FROM spending WHERE id = 1) < ?4 * ?5
           ON CONFLICT (day, visitor) DO UPDATE SET count = count + 1 WHERE count < ?6 RETURNING count`,
        )
        .bind(day, visitor, TRIALS_A_DAY, this.budget, TRIAL_SHARE, TRIALS_EACH),
    ]);
    if (!mine!.results.length) return null;
    const id = await this.signIn(subject);
    await this.db.prepare("UPDATE people SET seconds_used = ?1 WHERE id = ?2").bind(FREE_SECONDS - TRIAL_SECONDS, id).run();
    return id;
  }

  /** Counts one free answer or question, and sets its money aside. False when there are none left today. */
  async takeFree(kind: Free, visitor: string): Promise<boolean> {
    const free = FREE[kind];
    const day = new Date().toISOString().slice(0, 10);
    const [, , money] = await this.db.batch([
      this.db.prepare("DELETE FROM trials WHERE day < ?").bind(day),
      this.db
        .prepare(
          `INSERT INTO trials (day, visitor, count) SELECT ?1, ?2, 1 WHERE ${left(free)} AND (SELECT rupees FROM spending WHERE id = 1) + ?3 <= ?4
           ON CONFLICT (day, visitor) DO UPDATE SET count = count + 1 WHERE count < ${free.each}`,
        )
        .bind(day, free.mark + visitor, free.rupees, this.budget * TRIAL_SHARE),
      this.db.prepare("UPDATE spending SET rupees = rupees + ?1 WHERE id = 1 AND changes() = 1 RETURNING rupees").bind(free.rupees),
    ]);
    return money!.results.length > 0;
  }

  /** Whether `takeFree` would say yes, so the page never offers what it cannot give. */
  async canFree(kind: Free, visitor: string): Promise<boolean> {
    const free = FREE[kind];
    const day = new Date().toISOString().slice(0, 10);
    return Boolean(
      await this.db
        .prepare(`SELECT 1 AS yes WHERE ${left(free)} AND (SELECT rupees FROM spending WHERE id = 1) + ?3 <= ?4 AND COALESCE((SELECT count FROM trials WHERE day = ?1 AND visitor = ?2), 0) < ${free.each}`)
        .bind(day, free.mark + visitor, free.rupees, this.budget * TRIAL_SHARE)
        .first(),
    );
  }

  /** Counts one more of these today. False once this person has had the day's share. */
  async takeDaily(kind: keyof typeof DAILY, personId: string): Promise<boolean> {
    const day = new Date().toISOString().slice(0, 10);
    const row = await this.db
      .prepare(`INSERT INTO trials (day, visitor, count) VALUES (?1, ?2, 1) ON CONFLICT (day, visitor) DO UPDATE SET count = count + 1 WHERE count < ${DAILY[kind]} RETURNING count`)
      .bind(day, `${kind}:${personId}`)
      .first();
    return row !== null;
  }

  async person(id: string): Promise<Person | null> {
    const row = await this.db.prepare(PERSON).bind(id).first<PersonRow>();
    return row && personFrom(row);
  }

  /** Everything a lesson needs to start, in one trip. The session is null when it belongs to someone else. */
  async forLesson(personId: string, sessionId: string): Promise<{ person: Person | null; files: FileRow[]; session: Session | null; exchanges: Exchange[] }> {
    const [people, files, sessions, exchanges] = await this.db.batch([
      this.db.prepare(PERSON).bind(personId),
      this.db.prepare(FILES).bind(personId),
      this.db.prepare(SESSION).bind(sessionId, personId),
      this.db.prepare(EXCHANGES).bind(sessionId),
    ]);
    const row = people!.results[0] as PersonRow | undefined;
    const session = (sessions!.results[0] as Session | undefined) ?? null;
    return { person: row ? personFrom(row) : null, files: files!.results as FileRow[], session, exchanges: session ? (exchanges!.results as ExchangeRow[]).map(exchangeFrom) : [] };
  }

  async setUp(id: string, language: string, goal: string, agreed: boolean): Promise<void> {
    await this.db
      .prepare("UPDATE people SET language = ?2, goal = ?3, agreed_at = CASE WHEN ?4 THEN COALESCE(agreed_at, CURRENT_TIMESTAMP) ELSE agreed_at END WHERE id = ?1")
      .bind(id, language, goal.slice(0, 200), agreed ? 1 : 0)
      .run();
  }

  /** Deletes everything about someone except the one-way code and the minutes used, so an account cannot be refilled. */
  async forget(id: string): Promise<void> {
    await this.db.batch([
      this.db.prepare("DELETE FROM missed WHERE person_id = ?").bind(id),
      this.db.prepare("DELETE FROM exchanges WHERE session_id IN (SELECT id FROM sessions WHERE person_id = ?)").bind(id),
      this.db.prepare("DELETE FROM sessions WHERE person_id = ?").bind(id),
      this.db.prepare("DELETE FROM passages WHERE person_id = ?").bind(id),
      this.db.prepare("DELETE FROM files WHERE person_id = ?").bind(id),
      // Still counted in the day's calls, but no longer anyone's.
      this.db.prepare("UPDATE calls SET person_id = '' WHERE person_id = ?").bind(id),
      this.db.prepare("DELETE FROM plans WHERE person_id = ?").bind(id),
      this.db.prepare("UPDATE clips SET person_id = '', name = '', words = '', job_id = NULL, status = 'deleted' WHERE person_id = ?").bind(id),
      // A new id, so that a cookie left in another browser no longer opens anything.
      this.db.prepare("UPDATE people SET id = ?2, name = '', email = '', picture = '', language = '', goal = '', agreed_at = NULL WHERE id = ?1").bind(id, crypto.randomUUID()),
    ]);
  }

  // Live interviews

  /** Whether this person, and everyone together, can have another call today. */
  async canCall(personId: string, now: number, rupees: number, { each, everyone }: { each: number; everyone: number }): Promise<boolean> {
    const row = await this.db
      .prepare(
        `SELECT COUNT(*) AS everyone, COALESCE(SUM(person_id = ?1), 0) AS mine, (SELECT rupees FROM spending WHERE id = 1) AS rupees
         FROM calls WHERE made_at >= ?2 AND (connected_at IS NOT NULL OR (ended_at IS NULL AND made_at > ?3 - 60000))`,
      )
      .bind(personId, dayStart(now), now)
      .first<{ everyone: number; mine: number; rupees: number }>();
    return row!.mine < each && row!.everyone < everyone && row!.rupees + rupees <= this.shared;
  }
  /** Books a call. False when as many are running as Sarvam allows. A call that was never ended stops counting after `longest`. */
  async makeCall(id: string, personId: string, now: number, longest: number, atOnce: number): Promise<boolean> {
    return Boolean(
      await this.db
        .prepare("INSERT INTO calls (id, person_id, made_at) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM calls WHERE ended_at IS NULL AND made_at > ?3 - ?4) < ?5 RETURNING id")
        .bind(id, personId, now, longest, atOnce)
        .first(),
    );
  }
  /** True once for each call, and only while it is fresh. */
  async connectCall(id: string, personId: string, now: number, freshFor: number): Promise<boolean> {
    return Boolean(
      await this.db
        .prepare("UPDATE calls SET connected_at = ?3 WHERE id = ?1 AND person_id = ?2 AND connected_at IS NULL AND ended_at IS NULL AND made_at > ?3 - ?4 RETURNING id")
        .bind(id, personId, now, freshFor)
        .first(),
    );
  }
  /** The call never opened, so it costs nothing. */
  async dropConnection(id: string): Promise<void> {
    await this.db.prepare("UPDATE calls SET connected_at = NULL WHERE id = ?").bind(id).run();
  }
  /** Seconds the call lasted by our clock, or null when it was ended before or is not theirs. */
  async endCall(id: string, personId: string, now: number): Promise<number | null> {
    const row = await this.db
      .prepare("UPDATE calls SET ended_at = ?3 WHERE id = ?1 AND person_id = ?2 AND ended_at IS NULL RETURNING connected_at AS since")
      .bind(id, personId, now)
      .first<{ since: number | null }>();
    return row && (row.since === null ? 0 : (now - row.since) / 1000);
  }

  // Time and money

  async open(): Promise<boolean> {
    const row = await this.db.prepare("SELECT rupees FROM spending WHERE id = 1").first<{ rupees: number }>();
    return (row?.rupees ?? 0) < this.budget;
  }

  /**
   * Sets time and money aside before a turn starts, so two tabs cannot spend the same minutes. The real amount
   * replaces it in `settle`. A first turn opens its session in the same trip. Each step runs only if the one before it
   * changed something.
   */
  async hold(personId: string, seconds: number, rupees: number, opening?: Omit<Session, "title">, most = this.budget): Promise<Hold | "minutes_used_up" | "busy"> {
    const [time, money] = await this.db.batch([
      this.db
        .prepare(
          `UPDATE people SET seconds_used = seconds_used + ?1
           WHERE id = ?2 AND seconds_used + ?3 <= ?4 AND (SELECT rupees FROM spending WHERE id = 1) + ?5 <= ?6 RETURNING seconds_used`,
        )
        .bind(seconds, personId, SHORTEST_TURN, FREE_SECONDS, rupees, most),
      this.db.prepare("UPDATE spending SET rupees = rupees + ?1 WHERE id = 1 AND changes() = 1 RETURNING rupees").bind(rupees),
      ...(opening ? [this.db.prepare("INSERT INTO sessions (id, person_id, mode, language) SELECT ?, ?, ?, ? WHERE changes() = 1").bind(opening.id, personId, opening.mode, opening.language)] : []),
    ]);
    if (time!.results.length && money!.results.length) return { personId, seconds, rupees };
    return (await this.person(personId))!.secondsLeft < SHORTEST_TURN ? "minutes_used_up" : "busy";
  }

  /** Swaps what was set aside for what was used. Returns the seconds left. */
  async settle(hold: Hold, seconds: number, rupees: number): Promise<number> {
    const [time] = await this.db.batch([
      this.db.prepare("UPDATE people SET seconds_used = MAX(0, seconds_used - ?1 + ?2) WHERE id = ?3 RETURNING seconds_used").bind(hold.seconds, seconds, hold.personId),
      this.#refund(hold.rupees - rupees),
    ]);
    const row = time!.results[0] as { seconds_used: number } | undefined;
    return Math.max(0, FREE_SECONDS - (row?.seconds_used ?? FREE_SECONDS));
  }

  /** Takes money from what is left for everyone. False when there is not enough. */
  async spend(rupees: number, most = this.budget): Promise<boolean> {
    return Boolean(await this.db.prepare("UPDATE spending SET rupees = rupees + ?1 WHERE id = 1 AND rupees + ?1 <= ?2 RETURNING rupees").bind(rupees, most).first());
  }
  async refund(rupees: number): Promise<void> {
    await this.#refund(rupees).run();
  }
  #refund = (rupees: number) => this.db.prepare("UPDATE spending SET rupees = MAX(0, rupees - ?) WHERE id = 1").bind(rupees);

  // Sessions

  /** Null when the session does not exist or belongs to someone else. */
  session(personId: string, id: string): Promise<Session | null> {
    return this.db.prepare(SESSION).bind(id, personId).first<Session>();
  }

  async sessions(personId: string): Promise<SessionSummary[]> {
    const { results } = await this.db
      .prepare(
        `SELECT s.id, s.title, s.mode, s.language, s.updated_at AS updatedAt, (SELECT AVG(score) FROM exchanges WHERE session_id = s.id AND score IS NOT NULL) AS score
         FROM sessions s WHERE s.person_id = ? AND s.title != '' ORDER BY s.updated_at DESC, s.rowid DESC LIMIT 50`,
      )
      .bind(personId)
      .all<SessionSummary>();
    return results;
  }

  async exchanges(sessionId: string): Promise<Exchange[]> {
    const { results } = await this.db.prepare(EXCHANGES).bind(sessionId).all<ExchangeRow>();
    return results.map(exchangeFrom);
  }

  async addExchange(sessionId: string, e: Exchange, title = e.topic?.question ?? ""): Promise<void> {
    await this.db.batch([
      this.db
        .prepare("INSERT INTO exchanges (session_id, kind, heard, said, stronger, topic, board, marks, sources, area, score) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(sessionId, e.kind, e.heard, e.said, e.stronger, write(e.topic), write(e.board), write(e.marks), write(e.sources), e.topic?.area ?? "", e.marks?.total ?? null),
      this.db.prepare("UPDATE sessions SET updated_at = CURRENT_TIMESTAMP, title = CASE WHEN title = '' THEN ?2 ELSE title END WHERE id = ?1").bind(sessionId, (title || e.heard).slice(0, 120)),
    ]);
  }

  /** One of this person's stronger answers, with its translation if there is one. An empty translation is still being made. */
  answer(personId: string, sessionId: string, stronger: string, language: string): Promise<{ id: number; meaning: string | null } | null> {
    return this.db
      .prepare(
        `SELECT e.id, json_extract(e.meaning, ?4) AS meaning FROM exchanges e JOIN sessions s ON s.id = e.session_id
         WHERE s.id = ?1 AND s.person_id = ?2 AND e.stronger = ?3 ORDER BY e.id DESC LIMIT 1`,
      )
      .bind(sessionId, personId, stronger, `$."${language}"`)
      .first();
  }
  /** True for one caller only, so two taps never pay twice. */
  async claimMeaning(id: number, language: string): Promise<boolean> {
    return Boolean(await this.db.prepare("UPDATE exchanges SET meaning = json_set(meaning, ?2, '') WHERE id = ?1 AND json_extract(meaning, ?2) IS NULL RETURNING id").bind(id, `$."${language}"`).first());
  }
  /** Saves the translation, or clears the claim so it can be tried again. */
  async saveMeaning(id: number, language: string, text: string | null): Promise<void> {
    const path = `$."${language}"`;
    await (text ? this.db.prepare("UPDATE exchanges SET meaning = json_set(meaning, ?2, ?3) WHERE id = ?1").bind(id, path, text) : this.db.prepare("UPDATE exchanges SET meaning = json_remove(meaning, ?2) WHERE id = ?1").bind(id, path)).run();
  }

  /** Replaces a picture that could not be shown. */
  async replaceBoard(sessionId: string, board: Board): Promise<void> {
    await this.db.prepare("UPDATE exchanges SET board = ? WHERE id = (SELECT MAX(id) FROM exchanges WHERE session_id = ? AND board IS NOT NULL)").bind(write(board), sessionId).run();
  }

  async deleteSession(personId: string, id: string): Promise<void> {
    await this.db.batch([
      this.db.prepare("DELETE FROM missed WHERE session_id = ? AND person_id = ?").bind(id, personId),
      this.db.prepare("DELETE FROM exchanges WHERE session_id = (SELECT id FROM sessions WHERE id = ? AND person_id = ?)").bind(id, personId),
      this.db.prepare("DELETE FROM sessions WHERE id = ? AND person_id = ?").bind(id, personId),
    ]);
  }

  async progress(personId: string): Promise<Progress> {
    const mine = "FROM exchanges e JOIN sessions s ON s.id = e.session_id WHERE s.person_id = ? AND e.score IS NOT NULL";
    const [areas, recent] = await Promise.all([
      this.db.prepare(`SELECT e.area, COUNT(*) AS answers, AVG(e.score) AS average ${mine} GROUP BY e.area ORDER BY average`).bind(personId).all<{ area: string; answers: number; average: number }>(),
      this.db.prepare(`SELECT e.topic, e.score, e.created_at AS at ${mine} ORDER BY e.id DESC LIMIT 12`).bind(personId).all<{ topic: string | null; score: number; at: string }>(),
    ]);
    const answers = areas.results.reduce((sum, a) => sum + a.answers, 0);
    const round = (n: number) => Math.round(n * 10) / 10;
    return {
      answers,
      average: answers ? round(areas.results.reduce((sum, a) => sum + a.average * a.answers, 0) / answers) : null,
      areas: areas.results.map((a) => ({ ...a, area: a.area || "Your own questions", average: round(a.average) })),
      recent: recent.results.map((r) => ({ question: read<Topic>(r.topic)?.question ?? "", score: r.score, at: r.at })),
    };
  }

  // What answers left out

  async missedOn(personId: string, question: string): Promise<Missed | null> {
    return missedFrom(await this.db.prepare(`${MISSED} AND question = ?`).bind(personId, question).first<MissedRow>());
  }
  /** Null when it does not exist or belongs to someone else. */
  async missed(personId: string, id: string): Promise<Missed | null> {
    return missedFrom(await this.db.prepare(`${MISSED} AND id = ?`).bind(personId, id).first<MissedRow>());
  }
  async keepMissed(personId: string, sessionId: string, m: Omit<Missed, "id">): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO missed (id, person_id, session_id, question, topic, board, explanation, parts, tries, due_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT (person_id, question) DO UPDATE SET session_id = ?3, topic = ?5, board = ?6, explanation = ?7, parts = ?8, tries = ?9, due_at = ?10`,
      )
      .bind(crypto.randomUUID(), personId, sessionId, m.topic.question, write(m.topic), write(m.board), m.explanation, write(m.parts), m.tries, m.dueAt)
      .run();
  }
  async dropMissed(personId: string, question: string): Promise<void> {
    await this.db.prepare("DELETE FROM missed WHERE person_id = ? AND question = ?").bind(personId, question).run();
  }
  /** Soonest first. */
  async comebacks(personId: string): Promise<Comeback[]> {
    const { results } = await this.db
      .prepare("SELECT id, question, parts, due_at AS dueAt FROM missed WHERE person_id = ? ORDER BY due_at, rowid LIMIT 50")
      .bind(personId)
      .all<{ id: string; question: string; parts: string; dueAt: number }>();
    return results.map((r) => ({ ...r, parts: (JSON.parse(r.parts) as Part[]).map((p) => p.label) }));
  }

  /** Every question this person has already been asked in an interview. */
  async asked(personId: string): Promise<Topic[]> {
    const { results } = await this.db
      .prepare("SELECT e.topic FROM exchanges e JOIN sessions s ON s.id = e.session_id WHERE s.person_id = ? AND e.kind = 'question' ORDER BY e.id DESC LIMIT 100")
      .bind(personId)
      .all<{ topic: string | null }>();
    return results.flatMap((r) => read<Topic>(r.topic) ?? []);
  }

  // Files

  async files(personId: string): Promise<FileRow[]> {
    const { results } = await this.db.prepare(FILES).bind(personId).all<FileRow>();
    return results;
  }
  async addFile(personId: string, file: { id: string; name: string; kind: string; jobId: string | null }): Promise<void> {
    await this.db.prepare("INSERT INTO files (id, person_id, name, kind, status, job_id) VALUES (?, ?, ?, ?, 'reading', ?)").bind(file.id, personId, file.name, file.kind, file.jobId).run();
  }
  /** Marks a file as being indexed. False when another request got there first. */
  async claimFile(id: string): Promise<boolean> {
    return Boolean(await this.db.prepare("UPDATE files SET job_id = NULL WHERE id = ? AND job_id IS NOT NULL RETURNING id").bind(id).first());
  }
  async finishFile(id: string, personId: string, passages: { text: string; embedding: number[] }[], pages: number, summary: string): Promise<void> {
    const add = this.db.prepare("INSERT INTO passages (file_id, person_id, n, text, vector) VALUES (?, ?, ?, ?, ?)");
    await this.db.batch([
      ...passages.map((p, n) => add.bind(id, personId, n, p.text, pack(p.embedding))),
      this.db.prepare("UPDATE files SET status = 'ready', pages = ?, summary = ? WHERE id = ?").bind(pages, summary, id),
    ]);
  }
  async failFile(id: string): Promise<void> {
    await this.db.prepare("UPDATE files SET status = 'failed', job_id = NULL WHERE id = ?").bind(id).run();
  }
  async deleteFile(personId: string, id: string): Promise<void> {
    await this.db.batch([
      this.db.prepare("DELETE FROM passages WHERE file_id = ? AND person_id = ?").bind(id, personId),
      this.db.prepare("DELETE FROM files WHERE id = ? AND person_id = ?").bind(id, personId),
    ]);
  }
  /** The passages in someone's own files that are nearest to what they asked. */
  async search(personId: string, embedding: number[], most: number): Promise<Passage[]> {
    const { results } = await this.db
      .prepare("SELECT f.name AS file, p.text, p.vector FROM passages p JOIN files f ON f.id = p.file_id WHERE p.person_id = ?")
      .bind(personId)
      .all<{ file: string; text: string; vector: string }>();
    return results
      .map(({ file, text, vector }) => ({ file, text, score: likeness(unpack(vector), embedding) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, most);
  }

  // Lecture clips

  async clips(personId: string): Promise<ClipRow[]> {
    const { results } = await this.db
      .prepare("SELECT id, name, language, seconds, status, job_id AS jobId, words, made_at AS madeAt FROM clips WHERE person_id = ? AND status != 'deleted' ORDER BY made_at DESC, rowid DESC")
      .bind(personId)
      .all<ClipRow>();
    return results;
  }
  /** Seconds dubbed for this person ever and for everyone today, and what has been spent. */
  async dubbed(personId: string, now: number): Promise<{ mine: number; today: number; rupees: number }> {
    const row = await this.db
      .prepare(
        `SELECT (SELECT COALESCE(SUM(seconds), 0) FROM clips WHERE person_id = ?1 AND status != 'failed') AS mine,
           (SELECT COALESCE(SUM(seconds), 0) FROM clips WHERE made_at >= ?2) AS today, (SELECT rupees FROM spending WHERE id = 1) AS rupees`,
      )
      .bind(personId, dayStart(now))
      .first<{ mine: number; today: number; rupees: number }>();
    return row!;
  }
  /** False when this person, or everyone together today, has had enough. A clip that failed is not held against the person. */
  async bookClip(clip: { id: string; personId: string; name: string; language: string; seconds: number }, now: number, each: number, everyone: number): Promise<boolean> {
    return Boolean(
      await this.db
        .prepare(
          `INSERT INTO clips (id, person_id, name, language, seconds, status, made_at) SELECT ?1, ?2, ?3, ?4, ?5, 'dubbing', ?6
           WHERE (SELECT COALESCE(SUM(seconds), 0) FROM clips WHERE person_id = ?2 AND status != 'failed') + ?5 <= ?7
             AND (SELECT COALESCE(SUM(seconds), 0) FROM clips WHERE made_at >= ?9) + ?5 <= ?8 RETURNING id`,
        )
        .bind(clip.id, clip.personId, clip.name, clip.language, clip.seconds, now, each, everyone, dayStart(now))
        .first(),
    );
  }
  async startClip(id: string, jobId: string): Promise<void> {
    await this.db.prepare("UPDATE clips SET job_id = ? WHERE id = ? AND status = 'dubbing'").bind(jobId, id).run();
  }
  /** For a clip that never started. */
  async dropClip(id: string): Promise<void> {
    await this.db.prepare("DELETE FROM clips WHERE id = ?").bind(id).run();
  }
  async failClip(id: string): Promise<void> {
    await this.db.prepare("UPDATE clips SET status = 'failed', job_id = NULL WHERE id = ? AND status IN ('dubbing', 'saving')").bind(id).run();
  }
  /** One request saves a clip. If it dies halfway, another may try after a minute. */
  async claimClip(id: string, now: number): Promise<boolean> {
    return Boolean(
      await this.db.prepare("UPDATE clips SET status = 'saving', claimed_at = ?2 WHERE id = ?1 AND (status = 'dubbing' OR (status = 'saving' AND claimed_at < ?2 - 60000)) RETURNING id").bind(id, now).first(),
    );
  }
  async unclaimClip(id: string): Promise<void> {
    await this.db.prepare("UPDATE clips SET status = 'dubbing' WHERE id = ? AND status = 'saving'").bind(id).run();
  }
  /** False when it was deleted in the meantime. */
  async finishClip(id: string, words: string): Promise<boolean> {
    return Boolean(await this.db.prepare("UPDATE clips SET status = 'ready', job_id = NULL, words = ? WHERE id = ? AND status = 'saving' RETURNING id").bind(words, id).first());
  }
  async deleteClip(personId: string, id: string): Promise<void> {
    // A failed clip did not count against the person, and still must not.
    await this.db.prepare("UPDATE clips SET person_id = CASE WHEN status = 'failed' THEN '' ELSE person_id END, status = 'deleted', name = '', words = '', job_id = NULL WHERE id = ? AND person_id = ?").bind(id, personId).run();
  }

  // The planned week

  async plan(personId: string): Promise<PlanRow | null> {
    const row = await this.db
      .prepare("SELECT status, made_at AS madeAt, conversation, turn, plan FROM plans WHERE person_id = ?")
      .bind(personId)
      .first<Omit<PlanRow, "week"> & { plan: string | null }>();
    return row && { status: row.status, madeAt: row.madeAt, conversation: row.conversation, turn: row.turn, week: read<Week>(row.plan) };
  }
  /** False when one was made less than `every` ago. A failed one may be tried again after a minute. */
  async bookPlan(personId: string, now: number, every: number): Promise<boolean> {
    return Boolean(
      await this.db
        .prepare(
          `INSERT INTO plans (person_id, status, made_at) VALUES (?1, 'planning', ?2)
           ON CONFLICT (person_id) DO UPDATE SET status = 'planning', made_at = ?2, conversation = NULL, turn = NULL
           WHERE made_at <= ?2 - ?3 OR (status = 'failed' AND made_at <= ?2 - 60000) RETURNING person_id`,
        )
        .bind(personId, now, every)
        .first(),
    );
  }
  async startPlan(personId: string, conversation: string, turn: string): Promise<void> {
    await this.db.prepare("UPDATE plans SET conversation = ?2, turn = ?3 WHERE person_id = ?1").bind(personId, conversation, turn).run();
  }
  /** True for one caller only. Without a week it has failed, and the last good one stays. */
  async finishPlan(personId: string, madeAt: number, week: Week | null): Promise<boolean> {
    return Boolean(
      await this.db
        .prepare("UPDATE plans SET status = CASE WHEN ?3 IS NULL THEN 'failed' ELSE 'ready' END, plan = COALESCE(?3, plan) WHERE person_id = ?1 AND made_at = ?2 AND status = 'planning' RETURNING person_id")
        .bind(personId, madeAt, write(week))
        .first(),
    );
  }

  // Invite codes

  async tooManyWrongCodes(minute: number): Promise<boolean> {
    const row = await this.db.prepare("SELECT count FROM wrong_codes WHERE minute = ?").bind(minute).first<{ count: number }>();
    return (row?.count ?? 0) >= 20;
  }
  async wrongCode(minute: number): Promise<void> {
    await this.db.prepare("INSERT INTO wrong_codes (minute, count) VALUES (?, 1) ON CONFLICT (minute) DO UPDATE SET count = count + 1").bind(minute).run();
  }
}
