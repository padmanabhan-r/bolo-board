// A planned week: a Sarvam Managed Agent searches the web for what the learner's goal asks of people, then writes seven days of
// study. It gets the goal and the marks by subject, and nothing else about the learner.
import type { Progress, Week, WeekDay } from "../shared/lesson";
import { SarvamError } from "./sarvam";

const BASE = "https://chat.sarvamclaw.sarvam.ai";
/** More than a week has ever cost. */
export const WEEK_HOLD = 3;

export interface Turn {
  conversation: string;
  turn: string;
}
interface Part {
  type: string;
  toolName?: string;
  output?: unknown;
}
interface Reply {
  status: string;
  output?: { parts?: Part[] }[];
  structuredOutput?: unknown;
  usage?: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number };
}

export class Planner {
  constructor(
    readonly key: string,
    readonly agent: string,
  ) {}

  async start(goal: string, areas: Progress["areas"]): Promise<Turn> {
    const weakest = areas.slice(0, 4).map((a) => `${a.area} (${a.average} out of 10)`).join(", ");
    const text = `Goal: ${goal || "Not given. Plan around the weakest subjects."}\nWeakest subjects so far: ${weakest || "None known yet"}`;
    const { id } = await this.#send<{ id: string }>("POST", "/v1/conversations", { agentId: this.agent, title: "Study week" });
    const { responseId } = await this.#send<{ responseId: string }>("POST", "/v1/responses", { id, stream: false, message: { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] } });
    return { conversation: id, turn: responseId };
  }

  /** The week and its price once the agent is done. Null while it is working. */
  async read({ conversation, turn }: Turn): Promise<{ week: Week | null; rupees: number } | null> {
    const path = `/v1/conversations/${conversation}/responses/${turn}`;
    if ((await this.#send<{ status: string }>("GET", `${path}/status`)).status === "in_progress") return null;
    const reply = await this.#send<Reply>("GET", path);
    const { inputTokens = 0, cachedInputTokens = 0, outputTokens = 0 } = reply.usage ?? {};
    const rupees = ((inputTokens - cachedInputTokens) * 14 + cachedInputTokens * 0.25 + outputTokens * 55) / 1e6;
    return { week: reply.status === "completed" ? weekFrom(reply) : null, rupees };
  }

  /** Sarvam keeps nothing once we have read it. */
  async forget({ conversation }: Turn): Promise<void> {
    await this.#send("DELETE", `/v1/conversations/${conversation}`);
  }

  async #send<T = unknown>(method: string, path: string, body?: object): Promise<T> {
    const res = await fetch(BASE + path, {
      method,
      headers: { authorization: `Bearer ${this.key}`, "x-panja-origin": "managed_agents", "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new SarvamError(res.status, await res.text());
    return (res.status === 204 ? null : await res.json()) as T;
  }
}

const words = (value: unknown, most: number) => (typeof value === "string" ? value.trim().slice(0, most) : "");

/** Checks the agent's answer, and drops any link that its own searches did not find. */
export function weekFrom({ structuredOutput, output = [] }: Pick<Reply, "structuredOutput" | "output">): Week | null {
  const parts = output.flatMap((m) => m.parts ?? []);
  const raw = (structuredOutput ?? (parts.find((p) => p.type === "data-output") as { data?: { output?: unknown } } | undefined)?.data?.output) as { summary?: unknown; days?: unknown } | undefined;
  if (!raw || !Array.isArray(raw.days)) return null;
  const found = JSON.stringify(parts.filter((p) => p.type === "dynamic-tool" && p.toolName === "web_search").map((p) => p.output ?? ""));
  const days = raw.days.slice(0, 7).map((d: Record<string, any>): WeekDay => {
    const url = words(d?.read?.url, 400);
    return {
      focus: words(d?.focus, 80).replace(/^day\s*\d+\s*[-–—:.]*\s*/i, ""),
      why: words(d?.why, 240),
      ask: (Array.isArray(d?.ask) ? d.ask : []).map((q: unknown) => words(q, 160)).filter(Boolean).slice(0, 3),
      read: url.startsWith("https://") && found.includes(url) ? { title: words(d.read.title, 140) || url, url } : null,
    };
  });
  return days.length === 7 && days.every((d) => d.focus && d.ask.length) ? { summary: words(raw.summary, 400), days } : null;
}
