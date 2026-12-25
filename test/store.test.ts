import { expect, test } from "vitest";
import { FREE_SECONDS } from "../shared/lesson";
import { Store } from "../worker/store";
import { database } from "./fakes";

const opening = () => ({ id: crypto.randomUUID(), mode: "study" as const, language: "hi-IN" });
async function start(budget = 100) {
  const db = database();
  const store = new Store(db, budget);
  const id = await store.signIn("someone");
  const count = async (table: string) => (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
  const rupees = async () => (await db.prepare("SELECT rupees FROM spending").first<{ rupees: number }>())!.rupees;
  return { store, id, count, rupees };
}

test("a first turn sets time and money aside and opens its session together", async () => {
  const { store, id, rupees } = await start();
  const session = opening();
  const hold = await store.hold(id, 120, 4, session);
  expect(hold).toEqual({ personId: id, seconds: 120, rupees: 4 });
  expect(await rupees()).toBe(4);
  const begun = await store.forLesson(id, session.id);
  expect(begun.session?.language).toBe("hi-IN");
  expect(begun.person?.secondsLeft).toBe(FREE_SECONDS - 120);
  expect(await store.settle(hold as Exclude<typeof hold, string>, 30, 1.5)).toBe(FREE_SECONDS - 30);
  expect(await rupees()).toBe(1.5);
});
test("without minutes nothing is set aside and no session opens", async () => {
  const { store, id, count, rupees } = await start();
  await store.hold(id, FREE_SECONDS, 1);
  expect(await store.hold(id, 120, 4, opening())).toBe("minutes_used_up");
  expect(await rupees()).toBe(1);
  expect(await count("sessions")).toBe(0);
});
test("without money nobody loses minutes", async () => {
  const { store, id, count, rupees } = await start(3);
  expect(await store.hold(id, 120, 4, opening())).toBe("busy");
  expect(await rupees()).toBe(0);
  expect((await store.person(id))!.secondsLeft).toBe(FREE_SECONDS);
  expect(await count("sessions")).toBe(0);
});
test("nobody can continue someone else's session", async () => {
  const { store, id } = await start();
  const session = opening();
  await store.hold(id, 10, 1, session);
  const other = await store.signIn("someone else");
  expect((await store.forLesson(other, session.id)).session).toBeNull();
  expect((await store.forLesson(other, session.id)).exchanges).toEqual([]);
});
