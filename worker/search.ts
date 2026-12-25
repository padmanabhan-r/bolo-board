// Looks a subject up in Wikipedia, so an answer outside the written set rests on something that can be checked.
import type { Sarvam } from "./sarvam";

export interface Page {
  title: string;
  text: string;
}
const PAGES = 3;
const LONGEST = 3500;
/** The lesson goes on without a page after this long. */
const PATIENCE = 2500;

/** What to look up. Wikipedia's English pages know the most, so a question in any language becomes a few English words. */
async function wordsFor(question: string, sarvam: Sarvam): Promise<string> {
  const words = await sarvam.writeAll(
    [
      { role: "system", content: "Give the title of the English Wikipedia article that best answers the question. Two to six words, in English. Add the country or field when the title could mean something else. Never include the name or details of a private person. Reply with the title only." },
      { role: "user", content: question },
    ],
    30,
  );
  return words.replace(/["\n]/g, " ").trim().slice(0, 100);
}

export async function lookUp(question: string, sarvam: Sarvam): Promise<Page[]> {
  try {
    const words = await wordsFor(question, sarvam);
    if (!words) return [];
    const query = new URLSearchParams({ action: "query", format: "json", formatversion: "2", generator: "search", gsrsearch: words, gsrlimit: String(PAGES), prop: "extracts", exintro: "1", explaintext: "1", exlimit: String(PAGES), redirects: "1" });
    const res = await sarvam.request(`https://en.wikipedia.org/w/api.php?${query}`, { headers: { "user-agent": "BoloBoard/1.0 (voice tutor)" }, signal: AbortSignal.timeout(PATIENCE) });
    if (!res.ok) throw new Error(`Wikipedia answered ${res.status}`);
    const { query: found } = (await res.json()) as { query?: { pages: { index: number; title: string; extract?: string }[] } };
    return (found?.pages ?? [])
      .toSorted((a, b) => a.index - b.index)
      .flatMap(({ title, extract }) => (extract && !title.includes("(disambiguation)") ? [{ title, text: extract.slice(0, LONGEST) }] : []));
  } catch (error) {
    console.error("Looking it up failed:", error instanceof Error ? error.message : error);
    return [];
  }
}
