// Short, careful facts for a subject outside the written set. The voice, the drawing and the marks all work from them, so
// they agree with each other, and a date or a score is said only when it is certain.
import { ask } from "./draw";
import type { Sarvam } from "./sarvam";

const CAREFUL = "Be right before you are complete. Give a name, date, score or number only when you are certain of it. Leave out the ones you are not certain of, without mentioning them.";
/** The lesson goes on without facts after this long. */
const PATIENCE = 3500;

const optionsOf = (sarvam: Sarvam) => ({ key: sarvam.key, fetch: sarvam.request, signal: sarvam.signal, count: sarvam.countDrawing.bind(sarvam) });

export async function factsFor(question: string, sarvam: Sarvam): Promise<string> {
  const written = ask(
    [
      { role: "system", content: `You write the notes a teacher speaks from. In English, in six to nine short sentences: the direct answer, how it works step by step with the names of the parts, why it is so, and one everyday example or common mistake. ${CAREFUL} If the question rests on something untrue, say what is true. Plain sentences only.` },
      { role: "user", content: question },
    ],
    0.2,
    optionsOf(sarvam),
  ).catch((error) => {
    console.error("Facts failed:", error instanceof Error ? error.message : error);
    return "";
  });
  let timer: ReturnType<typeof setTimeout> | null = null;
  const late = new Promise<string>((resolve) => (timer = setTimeout(() => resolve(""), PATIENCE)));
  const facts = await Promise.race([written, late]);
  clearTimeout(timer);
  return facts.trim();
}

/** One question an examiner would ask, with nothing untrue taken for granted in it. */
export const examQuestion = (system: string, about: string, sarvam: Sarvam) =>
  ask([{ role: "system", content: `${system} The question must not take anything untrue for granted.` }, { role: "user", content: about }], 0.8, optionsOf(sarvam));
