// Draws a new diagram for a question nobody has drawn yet, in the same hand as the ready-made ones. Runs on Sarvam's Token Factory.
import type { Drawing } from "../shared/drawing";
import type { Board } from "../shared/lesson";
import { readSketch } from "../shared/sketch";

const INSTRUCTIONS = `You draw the whiteboard for a tutor who teaches any subject. Given a question and the tutor's answer, draw the diagram an expert in that subject would draw while answering it: specific, correct, and worth more than the words alone.

You draw on a board 900 wide. The title takes the top, so everything sits between y 84 and y 600. x and y are always the top left corner. One part per line:

title How a kettle switches itself off
caption One sentence on what to look at.
region 24 84 852 130 data | WATER: heating up
box element 48 120 140 62 data | Heating element | turns power into heat
pill person 48 290 140 40 human | Person
cylinder tank 545 114 130 76 data | Water tank
hexagon fuse 300 290 150 60 amber | Safety fuse
diamond boiling 500 280 130 90 amber | Boiling yet?
arrow element -> tank data | heat
arrow boiling -> element fail dashed | no: keep going
strip levels 48 420 400 28 compute | 20 C | 50 C | 80 C | 100 C
panel care 640 300 236 200 amber | Looking after it | descale it monthly | never run it dry
cells 48 420 22 model | 1 0 0 | 0.5 1 0 | 0.2 0.4 1
text 690 140 start data | 1.7 litres at most

The kettle only shows how each part is written. Take none of its words, places or sizes.

What the parts mean:
- box: a component, with a short name and one or two details. pill: a start, an end or a small step. cylinder: stored data. hexagon: a check that can block. diamond: a decision, with an arrow out for each answer. region: a stage or a side that holds other parts; make it big enough to hold them with 24 to spare, and its label sits in its top left corner, so start the parts 34 below its top.
- strip: a row of tokens, layers or blocks. panel: a side list of rules, examples or trade-offs, 28 tall for each row plus 40. cells: a small grid of shaded squares from 0 to 1, only for real pairs such as attention weights, with a text beside it that says what the rows and columns are. Leave it out otherwise. text: a short note in free space.
- Colours are roles: model (an LLM, an engine or whatever does the main work), data (what is stored or flows: data, blood, money, energy), compute (a step), amber (a check, a condition or a cost), output (a result), human (a person or their request), fail (a failure), slate (neutral), pink (measuring or a side note).

What makes it good:
- Draw how the thing really works inside, with the real names of its parts. An example value says what it is an example of, inside the part it belongs to ("e.g. leave policy, page 4"); never leave one on its own in free space. Never a plain row of boxes that only repeats the steps.
- Choose the picture that suits the idea: two regions side by side for a comparison; a loop with its exit for a cycle or an agent; a strip and cells for tokens and attention; stages in regions for a system; a decision ladder for a choice; a panel for rules or a worked example.
- Show the main point, the one in the caption, as a part or an arrow. When something made in one region matters in another, draw the arrow between them.
- An arrow means that one thing leads to, feeds or acts on the next. Things that happen side by side stand side by side; never chain them because the answer lists them in that order.
- Use 6 to 14 shapes and at least two or three different kinds. Add the one detail an expert would add, such as the failure path, the exception or the number to watch.
- Leave at least 40 between shapes that have an arrow between them, 70 if the arrow has a label. Labels on arrows are one to three words. Details are at most five words each.
- Arrows are written by name; their path is worked out for you. They join anything with a name: shapes, strips and panels, never a region or a text.
- Everything in English, and nothing you are not sure of. Never assume a currency. Temperatures are in Celsius unless the question says otherwise.

Reply with the lines only.`;

const MAX_TOKENS = 1500;
const MODEL = "deepseekv4.1-flash-1214";

export interface Usage {
  prompt_tokens: number;
  completion_tokens: number;
}
export interface DrawOptions {
  key: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
  /** Called with the tokens each call used. */
  count?: (usage: Usage) => void;
}
export interface Subject {
  question: string;
  /** The tutor's answer or the written one, so the picture matches the voice. */
  notes?: string;
  /** Good drawings of nearby subjects, in the sketch language. */
  examples?: string[];
}
type Message = { role: "system" | "user" | "assistant"; content: string };

export async function ask(messages: Message[], temperature: number, options: DrawOptions): Promise<string> {
  const send = () => (options.fetch ?? fetch)("https://api.sarvam.ai/v2/chat/completions", {
    method: "POST",
    headers: { "api-subscription-key": options.key, "content-type": "application/json" },
    signal: AbortSignal.any([AbortSignal.timeout(PATIENCE), ...(options.signal ? [options.signal] : [])]),
    body: JSON.stringify({ model: MODEL, messages, reasoning_effort: "none", temperature, max_tokens: MAX_TOKENS }),
  });
  let res = await send();
  if (res.status === 429 || res.status >= 500) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    res = await send();
  }
  if (!res.ok) throw new Error(`Sarvam answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = (await res.json()) as { choices: { message: { content: string | null } }[]; usage: Usage };
  options.count?.(body.usage);
  return body.choices[0]?.message.content ?? "";
}
const about = ({ question, notes }: Subject) => `Question: ${question}${notes ? `\n\nThe answer, which the drawing must match:\n${notes}` : ""}`;

/** Above this, a sketch has slips worth a second round. */
const UNTIDY = 12;

/** Once one good sketch is in, the other has this long to be better. */
const GRACE = 700;
/** With nothing good back after this long, a spare try joins in. */
const STUCK = 5500;
/** Sketches take two to six seconds. One this late is not coming. */
const PATIENCE = 20_000;
type Try = { reply: string } & ReturnType<typeof readSketch>;

/** Sketches the subject twice at once. One slow or failed request does not hold up a good one. */
async function tryTwice(opening: Message[], options: DrawOptions): Promise<Try[]> {
  const tries: Try[] = [];
  let failure: unknown;
  let spare: ReturnType<typeof setTimeout> | null = null;
  await new Promise<void>((resolve) => {
    let open = 0;
    const start = (temperature: number) => {
      open++;
      void ask(opening, temperature, options)
        .then((reply) => {
          const one = { reply, ...readSketch(reply) };
          tries.push(one);
          if (one.drawing && one.mess < UNTIDY) setTimeout(resolve, GRACE);
        })
        .catch((error: unknown) => (failure = error))
        .finally(() => --open || resolve());
    };
    start(0.3);
    start(0.7);
    spare = setTimeout(() => !tries.some((t) => t.drawing && t.mess < UNTIDY) && start(0.5), STUCK);
  });
  clearTimeout(spare);
  if (!tries.length) throw failure;
  return tries.sort((a, b) => a.mess - b.mess);
}

/** Keeps the tidier of two sketches. If neither is good enough, one is sent back to be fixed. */
export async function sketch(subject: Subject, options: DrawOptions): Promise<Drawing | null> {
  const shown = (subject.examples ?? []).map((e, i) => `Example ${i + 1}, on a nearby subject. Match its quality, not its layout:\n${e}\n\n`).join("");
  const opening: Message[] = [
    { role: "system", content: INSTRUCTIONS },
    { role: "user", content: `${shown}Now draw this.\n${about(subject)}` },
  ];
  const tries = await tryTwice(opening, options);
  const best = tries[0]!;
  const named = (drawing: Drawing | null) => drawing && { ...drawing, title: drawing.title || subject.question.slice(0, 90) };
  if (best.drawing && (best.mess < UNTIDY || !best.problems.length)) return named(best.drawing);
  console.warn("Sketch sent back:", best.problems.slice(0, 4).join(" / "));
  const fixed = await ask(
    [...opening, { role: "assistant", content: best.reply }, { role: "user", content: `That does not work yet:\n- ${best.problems.slice(0, 12).join("\n- ")}\nSend all the lines again with these fixed.` }],
    0.4,
    options,
  ).then(readSketch, () => null);
  return named(fixed?.drawing && fixed.mess < best.mess ? fixed.drawing : best.drawing);
}

/** Pictures with a layout of their own, written as Mermaid. */
export type MermaidKind = "sequence" | "states" | "overview" | "named";
const MERMAID: Record<MermaidKind, string> = {
  sequence: "a sequenceDiagram. Three or four participants with short names, five to eight messages, and at most two alt, loop or Note blocks, where the behaviour really branches or repeats.",
  states: "a stateDiagram-v2. Five to eight states with readable names (state \"Waiting for tool\" as Waiting), a label on every transition, and the failure path.",
  overview: "a mindmap. One root, three to six branches, two to four leaves on each. Leaves are specific: names, numbers or trade-offs, not categories.",
  named: "the kind of diagram the learner asked for by name: classDiagram, erDiagram, timeline, gantt, quadrantChart, sequenceDiagram, stateDiagram-v2 or mindmap. Never a flowchart. Keep it to what fits one screen: at most five tables or classes with at most four lines each.",
};
const STARTS = /^(sequenceDiagram|stateDiagram-v2|mindmap|classDiagram|erDiagram|timeline|gantt|quadrantChart)\b/;

export async function mermaid(kind: MermaidKind, subject: Subject, options: DrawOptions): Promise<Extract<Board, { kind: "mermaid" }> | null> {
  const messages: Message[] = [
    {
      role: "system",
      content: `You draw for a tutor who teaches any subject. Draw the answer as ${MERMAID[kind]}\n\nReply with the title on the first line, one sentence on how to read it on the second, then the Mermaid source from the third line on. Plain text, no code fence. Labels are in English and a few words long, with no semicolons, quotes or brackets inside them. No styling, colours, classDef, links or init lines. Draw how the thing really works, with the real names of its parts, and leave out what you are not sure of.`,
    },
    { role: "user", content: about(subject) },
  ];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const reply = await ask(messages, 0.3, options);
    const [title = "", caption = "", ...rest] = reply.replace(/^```\w*$/gm, "").trim().split("\n");
    const code = rest.join("\n").trim();
    const problem = await faultIn(code);
    const clean = (text: string) => text.replace(/^(?:title|caption|#+)\s*:?\s*/i, "").trim();
    if (!problem) return { kind: "mermaid", title: clean(title).slice(0, 100), caption: clean(caption).slice(0, 240), code };
    messages.push({ role: "assistant", content: reply }, { role: "user", content: `That does not work: ${problem.slice(0, 600)}\nSend the title, the sentence and all the source again with this fixed.` });
  }
  return null;
}

/** What is wrong with a piece of Mermaid, or null when it can be drawn. */
async function faultIn(code: string): Promise<string | null> {
  if (!STARTS.test(code)) return "The third line must start the Mermaid source, with the kind of diagram asked for.";
  if (/%%\{|\bclick\b|https?:/i.test(code)) return "Links, clicks and init lines are not allowed.";
  const { default: checker } = await import("mermaid");
  return checker.parse(code).then(
    () => null,
    (error: Error) => error.message,
  );
}

/** Curves and comparisons, written as Vega-Lite. A slider lets the learner turn the knob the idea is about. */
export async function chart(subject: Subject, options: DrawOptions): Promise<Extract<Board, { kind: "chart" }> | null> {
  const messages: Message[] = [
      {
        role: "system",
        content: `You draw charts for a tutor who teaches any subject. Reply with one line of compact JSON: {"title": string, "caption": string, "spec": Vega-Lite v6 spec}.
- No $schema, width, height, config, url or colours in the spec. Title both axes.
- For a curve, make the points: "data": {"sequence": {"start": 0, "stop": 10, "step": 0.1, "as": "x"}} and "transform": [{"calculate": "exp(-datum.x / 5)", "as": "y"}]. In an expression a field is always written datum.name, and a slider by its name alone. Expressions are Vega's: exp, log, pow, sqrt, abs, min, max, + - * / and a ? b : c. For several curves, calculate each, then fold them: {"fold": ["small", "large"], "as": ["curve", "y"]}. Use one mark, or layer, never both. Pick simple formulas whose shape shows the idea plainly.
- For a comparison, use "data": {"values": [...]} with at most 40 rows.
- When the idea is how something responds to a setting (temperature, learning rate, a threshold), add one slider: "params": [{"name": "T", "value": 1, "bind": {"input": "range", "min": 0.1, "max": 3, "step": 0.1, "name": "Temperature "}}] and use it in calculate.
- caption: one sentence on what to look at. If the numbers are made up to show a shape, the caption says "Illustrative numbers."`,
      },
      { role: "user", content: about(subject) },
  ];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const reply = await ask(messages, 0.3, options);
    let problem: string;
    try {
      const { title, caption, spec } = JSON.parse(reply.replace(/^```\w*$/gm, "").trim()) as { title: string; caption: string; spec: Record<string, unknown> };
      const { problemWith } = await import("./plot");
      const found = await problemWith(spec);
      if (!found) return { kind: "chart", title: String(title).slice(0, 100), caption: String(caption ?? "").slice(0, 240), spec };
      problem = found;
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
    messages.push({ role: "assistant", content: reply }, { role: "user", content: `That does not plot: ${problem.slice(0, 400)}\nSend the whole JSON again with this fixed.` });
  }
  return null;
}
