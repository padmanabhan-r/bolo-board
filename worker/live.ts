// Live interviews: a Sarvam voice agent that asks, listens and follows up. The browser talks to Sarvam directly, over an
// address that works once. This side keeps the key, limits the calls, counts what they cost and writes the feedback.
import { MAX_CALL_SECONDS, type CallLine, type Exchange } from "../shared/lesson";
import { SarvamError, type Sarvam } from "./sarvam";

const RUNTIME = "https://apps.sarvam.ai/api/app-runtime";
const RUPEES_PER_MINUTE = 3.5;
/** Five minutes of talk, plus the feedback. */
export const CALL_HOLD = { seconds: MAX_CALL_SECONDS, rupees: 18 };
/** Sarvam's limit for our account. */
export const CALLS_AT_ONCE = 4;
/** Calls are counted, not minutes, so a page that lies about when a call ended gains nothing. */
export const CALLS_A_DAY = { each: 2, everyone: 8 };

export interface Agent {
  key: string;
  org: string;
  workspace: string;
  app: string;
}
export function agentFrom({ SARVAM_VOICE_AGENTS_API_KEY: key, VOICE_AGENT }: { SARVAM_VOICE_AGENTS_API_KEY?: string; VOICE_AGENT?: string }): Agent | null {
  const [org, workspace, app] = (VOICE_AGENT ?? "").split("/");
  return key && org && workspace && app ? { key, org, workspace, app } : null;
}

/** An address the browser can open one call with. */
export async function callAddress({ key, org, workspace, app }: Agent): Promise<{ url: string; reference_id: string }> {
  const path = [org, workspace, app].map(encodeURIComponent);
  const res = await fetch(`${RUNTIME}/orgs/${path[0]}/workspaces/${path[1]}/apps/${path[2]}/url?interaction_type=call`, { headers: { "X-API-Key": key } });
  if (!res.ok) throw new SarvamError(res.status, await res.text());
  const { url, reference_id } = (await res.json()) as { url?: string; reference_id?: string };
  if (!url || !reference_id) throw new Error("The voice agent has no address. Does it have a committed version?");
  return { url, reference_id };
}

/** Sarvam charges for every minute that is started. */
export const callRupees = (seconds: number) => Math.ceil(seconds / 60) * RUPEES_PER_MINUTE;

const MOST_LINES = 120;
/** What was said, from the page. Anything that is not a line of talk is dropped. */
export function linesFrom(value: unknown): CallLine[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((l): l is CallLine => (l?.who === "you" || l?.who === "interviewer") && typeof l.text === "string" && l.text.trim() !== "")
    .slice(0, MOST_LINES)
    .map(({ who, text }) => ({ who, text: text.replace(/\s+/g, " ").trim().slice(0, 1200) }));
}

/** Feedback on the whole conversation, and one answer done better. Null when the learner hardly spoke. */
export async function review(lines: CallLine[], goal: string, sarvam: Sarvam): Promise<Exchange | null> {
  const spoken = lines.filter((l) => l.who === "you").map((l) => l.text).join(" ");
  if (spoken.split(/\s+/).length < 12) return null;
  // A question they never got to answer is left out, or the coach imagines an answer to it.
  const answered = lines.slice(0, lines.findLastIndex((l) => l.who === "you") + 1);
  const talk = answered.map((l) => `${l.who === "you" ? "Learner" : "Interviewer"}: ${l.text}`).join("\n").slice(0, 9000);
  const interview = `The interview, written down by a machine that may mishear a word:\n${talk}`;
  const about = `${goal ? `What they are preparing for: ${goal}\n\n` : ""}${interview}`;
  // The talk is kept even if the coach cannot be reached.
  const lost = (error: unknown) => {
    console.error("Interview feedback failed:", error instanceof Error ? error.message : error);
    return "";
  };
  const [said, stronger] = await Promise.all([
    sarvam.writeAll(
      [
        {
          role: "system",
          content:
            "You coach someone who just finished a practice interview. Tell them what they did well, with the moment it happened, then the one thing to change first and how. Four short sentences in plain English, spoken to them directly. Praise only what the learner really said. No lists, headings, symbols, marks or greeting.",
        },
        { role: "user", content: about },
      ],
      260,
    ).catch(lost),
    sarvam.writeAll(
      [
        {
          role: "system",
          content:
            "Pick the answer in this interview that the learner could improve most and say it better, as them. Keep to the facts they gave: what they built, chose, did and saw. Never add a test, number, result, tool or event they did not mention, even a likely one. Improve it with a direct first sentence, a sensible order, exact words and clearer reasoning. Plain spoken English. The first sentence answers the question. At most 95 words. No headings, lists or quotation marks. Reply with the answer only.",
        },
        { role: "user", content: interview },
      ],
      320,
    ).catch(lost),
  ]);
  return { kind: "call", heard: JSON.stringify(lines), said, stronger, topic: null, board: null, marks: null, sources: [] };
}
