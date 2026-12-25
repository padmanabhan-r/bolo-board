import { expect, test } from "vitest";
import { problemWith } from "../worker/plot";

const curve = (calculate: string) => ({
  data: { sequence: { start: 0, stop: 5, step: 0.5, as: "x" } },
  params: [{ name: "T", value: 1, bind: { input: "range", min: 0.1, max: 3, step: 0.1 } }],
  transform: [{ calculate, as: "y" }],
  mark: "line",
  encoding: { x: { field: "x", type: "quantitative" }, y: { field: "y", type: "quantitative" } },
});

test("a curve with a slider plots", async () => {
  expect(await problemWith(curve("exp(-datum.x / T)"))).toBeNull();
});
test("a field written without datum is caught", async () => {
  expect(await problemWith(curve("exp(-x / T)")).catch((e: Error) => e.message)).toContain("x");
});
test("a chart of a field that does not exist is caught", async () => {
  const spec = curve("datum.x");
  spec.encoding.y.field = "loss";
  expect(await problemWith(spec)).toContain("Nothing was drawn");
});
test("a chart may not load files", async () => {
  expect(await problemWith({ data: { url: "https://example.com/x.csv" }, mark: "bar" })).toContain("not allowed");
});
