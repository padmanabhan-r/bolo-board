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
