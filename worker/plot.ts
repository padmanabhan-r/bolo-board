// Tries a chart before anyone sees it. Vega runs without a screen, so a typo in a formula is caught and sent back.
import { View, loader, parse } from "vega";
import { expressionInterpreter } from "vega-interpreter";
import { compile, type TopLevelSpec } from "vega-lite";

export async function problemWith(spec: Record<string, unknown>): Promise<string | null> {
  const text = JSON.stringify(spec);
  if (text.length > 20_000) return "The spec is too long.";
  if (/"(?:url|href|image)"\s*:/.test(text)) return "url, href and image are not allowed.";
  if ("mark" in spec && "layer" in spec) return "Use mark or layer, not both.";
  if (!["mark", "layer", "hconcat", "vconcat", "facet"].some((k) => k in spec)) return "The spec has no mark.";
  const shut = loader();
  shut.load = () => Promise.reject(new Error("Charts cannot load files."));
  const quiet = { level: () => quiet, error: () => quiet, warn: () => quiet, info: () => quiet, debug: () => quiet };
  // Vega marks the data it is given, so it gets a copy.
  const { spec: full } = compile({ width: 400, height: 300, ...(JSON.parse(text) as object) } as TopLevelSpec, { logger: quiet as never });
  const view = new View(parse(full, undefined, { ast: true }), { expr: expressionInterpreter, renderer: "none", loader: shut, logger: quiet as never } as never);
  let broken: unknown;
  // Vega reports a bad formula to its logger instead of throwing.
  quiet.error = ((error: unknown) => ((broken = error), quiet)) as never;
  await view.runAsync();
  const drawn = marksIn((view.scenegraph() as unknown as { root: Mark }).root);
  view.finalize();
  if (broken) return broken instanceof Error ? broken.message : String(broken);
  return drawn ? null : "Nothing was drawn. Check that every field in encoding exists in the data.";
}

interface Mark {
  role?: string;
  items?: (Mark & { x?: number; y?: number })[];
}
/** How many points, bars or areas landed on the chart at a real position. */
const marksIn = (mark: Mark): number =>
  (mark.items ?? []).reduce((sum, item) => sum + (mark.role === "mark" && !item.items && Number.isFinite(item.x) && Number.isFinite(item.y) ? 1 : 0) + (item.items ?? []).reduce((n, child) => n + marksIn(child as Mark), 0), 0);
