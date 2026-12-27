// What the tutor can point at on a diagram written in Mermaid. The server reads the labels from the source, and the page finds
// the same labels in the finished picture, so neither needs to know how Mermaid lays one out.
import type { Target } from "./follow";

/** A label as it is compared: without spaces, line breaks or capitals, because a picture wraps its lines where it likes. */
export const plain = (text: string) => text.replace(/<br\s*\/?>/gi, "").replace(/\s+/g, "").toLowerCase();

/** Names each label by its words and by how many times they have come up before. */
export function counter() {
  const seen = new Map<string, number>();
  return (label: string) => {
    const words = plain(label);
    const before = seen.get(words) ?? 0;
    seen.set(words, before + 1);
    return `${words}#${before}`;
  };
}

/** "PolicyCheck" is said as two words. */
const spoken = (label: string) => label.replace(/<br\s*\/?>/gi, " ").replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").replaceAll("_", " ").replace(/\s+/g, " ").trim();

export function labelsOf(code: string): Target[] {
  const lines = code.split("\n").filter((line) => line.trim() && !line.trim().startsWith("%%"));
  const kind = lines.shift()?.trim() ?? "";
  const found = kind.startsWith("sequenceDiagram") ? messages(lines) : kind.startsWith("stateDiagram") ? states(lines) : kind.startsWith("mindmap") ? branches(lines) : [];
  const name = counter();
  const targets = new Map<string, Target>();
  for (const { label, where = "", area = false, person } of found) {
    const id = name(label);
    if (!/\p{L}{2}/u.test(label)) continue;
    const about = `${spoken(label)}${where && ` (${where})`}`;
    const same = targets.get(about);
    if (same) same.ids.push(id);
    else targets.set(about, { ids: [id], label: spoken(label), about, area, ...(person && { person }) });
  }
  return [...targets.values()];
}

interface Label {
  label: string;
  /** What it joins, or what it is under. */
  where?: string;
  area?: boolean;
  person?: boolean;
}

function messages(lines: string[]): Label[] {
  const people = new Map<string, string>();
  const said: { label: string; from: string; to: string; when: string }[] = [];
  const notes: Label[] = [];
  /** The branches a message is in, such as "the token has expired". */
  const inside: string[] = [];
  const person = (id: string) => {
    if (!people.has(id)) people.set(id, id);
    return id;
  };
  for (const line of lines.map((l) => l.trim())) {
    const [, id, alias] = line.match(/^(?:create\s+)?(?:participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/) ?? [];
    if (id) {
      people.set(id, alias ?? id);
      continue;
    }
    const [, note] = line.match(/^note\s+(?:over|left of|right of)\s+[^:]+:\s*(.+)$/i) ?? [];
    if (note) {
      notes.push({ label: note, where: "a note" });
      continue;
    }
    const [, opens, when] = line.match(/^(alt|opt|loop|par|critical|break|rect|else|and|option)\b\s*(.*)$/) ?? [];
    if (opens) {
      if (["else", "and", "option"].includes(opens)) inside.pop();
      inside.push(opens === "rect" ? "" : when!);
      continue;
    }
    if (line === "end") {
      inside.pop();
      continue;
    }
    const [, from, to, words] = line.match(/^(.+?)\s*(?:<<)?--?(?:>>|>|x|\))\s*[+-]?\s*([^:]+?)\s*:\s*(.+)$/) ?? [];
    if (!from || !to || !words) continue;
    said.push({ label: words, from: person(from), to: person(to), when: inside.filter(Boolean).at(-1) ?? "" });
  }
  const named = (id: string) => spoken(people.get(id) ?? id);
  return [
    ...[...people.values()].map((label) => ({ label, person: true })),
    ...notes,
    ...said.map(({ label, from, to, when }) => ({ label, where: `${from === to ? `${named(from)} by itself` : `from ${named(from)} to ${named(to)}`}${when && `, when: ${when}`}` })),
  ];
}

function states(lines: string[]): Label[] {
  const names = new Map<string, string>();
  const steps: { from: string; to: string; label: string }[] = [];
  const state = (id: string) => {
    if (id !== "[*]" && !names.has(id)) names.set(id, id);
    return id;
  };
  for (const line of lines.map((l) => l.trim())) {
    const [, title, id] = line.match(/^state\s+"(.+)"\s+as\s+(\S+)/) ?? [];
    if (id) {
      names.set(id, title!);
      continue;
    }
    const [, from, to, label] = line.match(/^(\S+)\s*-->\s*(\S+?)\s*(?::\s*(.+))?$/) ?? [];
    if (!from || !to) continue;
    steps.push({ from: state(from), to: state(to), label: label ?? "" });
  }
  const named = (id: string) => (id === "[*]" ? "" : spoken(names.get(id) ?? id));
  return [
    ...steps.filter((s) => s.label).map(({ from, to, label }) => ({ label, where: [named(from) && `from ${named(from)}`, named(to) && `to ${named(to)}`].filter(Boolean).join(" ") })),
    ...[...names.values()].map((label) => ({ label })),
  ];
}

function branches(lines: string[]): Label[] {
  const above: { depth: number; label: string }[] = [];
  return lines.flatMap((line) => {
    const depth = line.search(/\S/);
    const text = line.trim();
    if (text.startsWith("::")) return [];
    const label = (text.match(/^[^\s([{)]*(?:\(\(|\(|\[|\{\{|\)\)|\))(.+?)(?:\)\)|\)|\]|\}\}|\(\(|\()$/)?.[1] ?? text).replace(/^"|"$/g, "");
    while (above.length && above.at(-1)!.depth >= depth) above.pop();
    const parent = above.at(-1);
    const isRoot = !parent;
    const where = isRoot ? "the whole subject" : above.length > 1 ? `under "${spoken(parent.label)}"` : "a whole branch";
    above.push({ depth, label });
    // The middle and the main branches are pointed at by themselves.
    return [{ label, where, area: above.length <= 2 }];
  });
}
