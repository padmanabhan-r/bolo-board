// Which parts of a stronger answer are new to the learner, so the page can point at what to add and leave their own words alone.

const SMALL = new Set("about after also because been before being could does each from have into just like more most much only other over same should some such than that their them then there these they this those through very were what when where which while will with would your".split(" "));
/** The words that carry meaning, cut short so "recognise", "recognises" and "recognize" count as one. */
const words = (text: string) => (text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((w) => !SMALL.has(w)).map((w) => w.slice(0, 5));

export function added(stronger: string, said: string): { text: string; isNew: boolean }[] {
  const theirs = new Set(words(said));
  // Clause by clause, because a new idea often joins one of their own sentences.
  const clauses = stronger.split(/(?<=[.!?,;]\s+)|(?=\bbecause\b)/);
  const marked: { text: string; isNew: boolean }[] = [];
  for (const text of clauses) {
    const found = words(text);
    const isNew = found.length ? found.filter((w) => theirs.has(w)).length < found.length / 2 : (marked.at(-1)?.isNew ?? false);
    const last = marked.at(-1);
    if (last?.isNew === isNew) last.text += text;
    else marked.push({ text, isNew });
  }
  // When everything is new, marking it all would point at nothing.
  return marked.length === 1 ? [{ text: stronger, isNew: false }] : marked;
}

/** The same runs, cut again where each sentence ends, so one sentence can be lit while it is read aloud. */
export function bySentence(runs: { text: string; isNew: boolean }[], sentences: string[]): { text: string; isNew: boolean }[][] {
  const whole = runs.map((r) => r.text).join("");
  let from = 0;
  return sentences.map((sentence, i) => {
    const next = sentences[i + 1];
    const to = next === undefined ? whole.length : whole.indexOf(next, from + sentence.length);
    let at = 0;
    const cut = runs.flatMap(({ text, isNew }) => {
      const part = text.slice(Math.max(0, from - at), Math.max(0, to - at));
      at += text.length;
      return part ? [{ text: part, isNew }] : [];
    });
    from = to;
    return cut;
  });
}

/** A sentence is highlighted up to its full stop. The space after it is left alone. */
export function withoutLastSpace<T extends { text: string }>(runs: T[]): T[] {
  const last = runs.at(-1);
  return last ? [...runs.slice(0, -1), { ...last, text: last.text.trimEnd() }] : runs;
}
