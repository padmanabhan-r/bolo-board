import { expect, test } from "vitest";
import worker from "../worker/index";

const get = (path: string) => worker.fetch(new Request(`https://bolo.test${path}`));

test("the health check answers", async () => {
  const res = await get("/api/health");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

test("an unknown address is a 404, not a page", async () => {
  expect((await get("/api/nothing")).status).toBe(404);
});
