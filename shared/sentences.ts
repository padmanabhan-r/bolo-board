// Cuts a growing answer into pieces that can be spoken one after another, so the voice starts before the answer ends.
const END = /[.!?।॥](?:["'”’)\]]*)\s/g;
const NOT_AN_END = /(?:^|\s)(?:e\.g|i\.e|vs|etc|Dr|Mr|Ms|No)\.$/i;
/** Shorter pieces than this are joined to the next one: many tiny clips sound choppy. */
const SHORTEST = 40;

/** A finished text, cut the same way. */
export function sentencesOf(text: string): string[] {
  const { ready, rest } = takeSentences(text);
  return [...ready, rest.trim()].filter(Boolean);
}

/** Takes the finished sentences off the front. `rest` is what is still being written. */
export function takeSentences(text: string): { ready: string[]; rest: string } {
  const ready: string[] = [];
  let start = 0;
  for (const match of text.matchAll(END)) {
    const end = match.index + match[0].length;
    const piece = text.slice(start, end).trim();
    if (NOT_AN_END.test(piece) || piece.length < SHORTEST) continue;
    ready.push(piece);
    start = end;
  }
  return { ready, rest: text.slice(start) };
}
