import { expect, test } from "vitest";
import { counter, labelsOf } from "../shared/diagram";
import { pointAt } from "../shared/follow";

const LOGIN = `sequenceDiagram
    participant App
    participant G as Google<br/>sign-in
    App->>G: Ask who this is
    Note over G: The person signs in<br/>and agrees
    G-->>App: Code
    alt The code is fresh
        App->>+G: Swap the code
        G-->>-App: Token
    else It has expired
        G--xApp: Error
    end
    App->>App: Remember the person
    G-->>App: Code`;

test("messages, people and notes of a sequence diagram are named, with who talks to whom and when", () => {
  expect(labelsOf(LOGIN).map((t) => t.about)).toEqual([
    "App",
    "Google sign-in",
    "The person signs in and agrees (a note)",
    "Ask who this is (from App to Google sign-in)",
    "Code (from Google sign-in to App)",
    "Swap the code (from App to Google sign-in, when: The code is fresh)",
    "Token (from Google sign-in to App, when: The code is fresh)",
    "Error (from Google sign-in to App, when: It has expired)",
    "Remember the person (App by itself)",
  ]);
});
test("a message sent twice is one thing to point at, in both places", () => {
  expect(labelsOf(LOGIN).find((t) => t.label === "Code")!.ids).toEqual(["code#0", "code#1"]);
});
test("a message is pointed at before the people it goes between, who are pointed at when nothing else fits", () => {
  const targets = labelsOf(LOGIN);
  const point = (likely: Record<string, number>) => pointAt("The app swaps its code.", targets, targets.map((t) => likely[t.label] ?? 0)).map((c) => c.id);
  expect(point({ App: 0.99, "Swap the code": 0.7 })).toEqual(["swapthecode#0"]);
  expect(point({ App: 0.99, "Swap the code": 0.3 })).toEqual(["app#0"]);
});
test("states and the steps between them are named", () => {
  const targets = labelsOf(`stateDiagram-v2
    state "Waiting for a tool" as Waiting
    [*] --> Planning
    Planning --> Waiting: agent picks one
    Waiting --> PolicyCheck
    PolicyCheck --> [*]: all done`);
  expect(targets.map((t) => t.about)).toEqual(["agent picks one (from Planning to Waiting for a tool)", "all done (from Policy Check)", "Waiting for a tool", "Planning", "Policy Check"]);
  // The page looks for the words as they were written.
  expect(targets.at(-1)!.ids).toEqual(["policycheck#0"]);
});
test("a mind map's leaves say which branch they are on, and its branches stand alone", () => {
  const targets = labelsOf(`mindmap
  root((Agent Memory))
    Write path
      User profile
      (Vector index)
    Security
      a[No auto save]`);
  expect(targets.map((t) => [t.about, t.area])).toEqual([
    ["Agent Memory (the whole subject)", true],
    ["Write path (a whole branch)", true],
    ['User profile (under "Write path")', false],
    ['Vector index (under "Write path")', false],
    ["Security (a whole branch)", true],
    ['No auto save (under "Security")', false],
  ]);
});
test("other diagrams have nothing to point at", () => {
  expect(labelsOf("erDiagram\n  USER ||--o{ ORDER : places")).toEqual([]);
  expect(labelsOf("")).toEqual([]);
});
test("a label is found again however the picture wraps it", () => {
  const name = counter();
  expect([name("Training and<br/>prompt"), name("Training andprompt"), name("Training\n and prompt")]).toEqual(["trainingandprompt#0", "trainingandprompt#1", "trainingandprompt#2"]);
});
