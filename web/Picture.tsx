// Pictures that need a library of their own: Mermaid diagrams, charts and formulas. Each library loads on first use.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { counter } from "../shared/diagram";
import type { Box } from "../shared/enlarge";
import type { Board } from "../shared/lesson";
import { useNarrow } from "./narrow";
import { popOf } from "./pointing";

const FONT = '"Anek Latin Variable", sans-serif';
const INK = "#1b1f4b";
/** How far a Mermaid diagram may shrink. A phone is held closer. */
const SMALLEST = 0.95;
const SMALLEST_NARROW = 0.86;
/** On a phone a diagram reads from top to bottom. */
const downwards = (code: string) => code.replace(/^(\s*(?:flowchart|graph|direction)\s+)(?:LR|RL)\b/gm, "$1TB");
/** On a phone the people in a sequence stand closer together, and what they send is broken over lines. */
const CLOSE = { width: 84, height: 48, actorMargin: 14, boxMargin: 6, diagramMarginX: 4, diagramMarginY: 4, messageMargin: 30, noteMargin: 8, wrap: true, wrapPadding: 4 };
/** The branches of a mind map: pale fills and dark words, like the parts of a sketch. */
const BRANCHES = [["#F1ECFF", "#3B2596"], ["#E7F0FF", "#1B418C"], ["#E3F6F2", "#0A5A51"], ["#FFF4D6", "#7A5300"], ["#E8F5E1", "#275C1C"], ["#FDE8E6", "#8E2A23"], ["#FDE9F3", "#8A1F58"], ["#F2F4F7", "#344054"]] as const;
let count = 0;

const NOTHING: string[] = [];
/** The pieces of a sequence diagram, a state diagram and a mind map that carry a label, in the order they were written. */
const LABELLED = "g.actor-top, [class^='note-'], g.message, g.edgeLabel, g.node, g.mindmap-node";
/** Words on a line between two parts. A line cannot come forward, so these are ringed whichever way the board points. */
const ON_A_LINE = ".message, .edgeLabel";
/** Finds every label in a finished diagram. Each gets a ring, out of sight until the tutor points there, and learns how far it can come forward. */
function readied(box: HTMLElement): Map<string, SVGGraphicsElement> {
  const name = counter();
  const svg = box.querySelector("svg");
  const view = svg?.viewBox.baseVal;
  if (!svg || !view) return new Map();
  const parts = [...box.querySelectorAll<SVGGraphicsElement>(LABELLED)].filter((part) => part.textContent?.trim()).map((part) => ({ part, own: part.getBBox(), box: placeOf(part, svg) }));
  for (const { part, own, box } of parts) {
    const ring = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    const around = { x: own.x - RING, y: own.y - RING, width: own.width + 2 * RING, height: own.height + 2 * RING, rx: 12 };
    for (const [key, value] of Object.entries(around)) ring.setAttribute(key, String(value));
    ring.setAttribute("class", "ring");
    part.prepend(ring);
    if (part.matches(ON_A_LINE)) continue;
    const pop = popOf(box, { x: view.x, y: view.y, w: view.width, h: view.height }, parts.flatMap((other) => (other.part === part ? [] : [other.box])));
    // The point it grows from is given in the units of the group it is in.
    const from = new DOMPoint(pop.x, pop.y).matrixTransform(within(part.parentNode as SVGGraphicsElement, svg).inverse());
    part.classList.add("grows");
    part.style.setProperty("--pop", String(pop.scale));
    part.style.transformOrigin = `${from.x}px ${from.y}px`;
  }
  return new Map(parts.map(({ part }) => [name(part.textContent!), part]));
}
/** From the units of an element to those of the whole picture. */
const within = (part: SVGGraphicsElement, svg: SVGSVGElement) => svg.getScreenCTM()!.inverse().multiply(part.getScreenCTM()!);
function placeOf(part: SVGGraphicsElement, svg: SVGSVGElement): Box {
  const { x, y, width, height } = part.getBBox();
  const to = within(part, svg);
  const from = new DOMPoint(x, y).matrixTransform(to);
  const end = new DOMPoint(x + width, y + height).matrixTransform(to);
  return { x: from.x, y: from.y, w: end.x - from.x, h: end.y - from.y };
}
const RING = 5;

/** Draws Mermaid source. Asks for something else when the source does not work. */
export function Mermaid({ code, title, live = NOTHING, onDrawn, onBroken }: { code: string; title: string; live?: string[]; onDrawn: () => void; onBroken: () => void }) {
  const [svg, setSvg] = useState("");
  const broken = useRef(onBroken);
  broken.current = onBroken;
  const drawn = useRef(onDrawn);
  drawn.current = onDrawn;
  const narrow = useNarrow();
  useEffect(() => {
    let gone = false;
    void (async () => {
      const { default: mermaid } = await import("mermaid");
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        fontFamily: FONT,
        flowchart: { curve: "basis" },
        sequence: { mirrorActors: false, actorFontFamily: FONT, noteFontFamily: FONT, messageFontFamily: FONT, ...(narrow && CLOSE) },
        themeVariables: {
          fontSize: "15px",
          background: "#ffffff",
          textColor: INK,
          lineColor: INK,
          primaryColor: "#E7F0FF",
          primaryBorderColor: INK,
          primaryTextColor: "#1B418C",
          secondaryColor: "#FFF4D6",
          secondaryBorderColor: INK,
          secondaryTextColor: "#7A5300",
          tertiaryColor: "#E3F6F2",
          tertiaryBorderColor: INK,
          tertiaryTextColor: "#0A5A51",
          actorBkg: "#E7F0FF",
          actorBorder: INK,
          actorTextColor: "#1B418C",
          signalColor: INK,
          signalTextColor: INK,
          noteBkgColor: "#FFF4D6",
          noteBorderColor: INK,
          noteTextColor: "#7A5300",
          labelBoxBkgColor: "#E3F6F2",
          labelBoxBorderColor: INK,
          labelTextColor: "#0A5A51",
          loopTextColor: "#0A5A51",
          activationBkgColor: "#F1ECFF",
          activationBorderColor: INK,
          git0: "#FFC62E",
          gitBranchLabel0: INK,
          ...Object.fromEntries(BRANCHES.flatMap(([fill, text], i) => [[`cScale${i}`, fill], [`cScaleLabel${i}`, text], [`cScalePeer${i}`, INK], [`cScaleInv${i}`, INK]])),
        },
      });
      await document.fonts.load(`15px ${FONT}`);
      const { svg: made } = await mermaid.render(`mermaid-${++count}`, narrow ? downwards(code) : code);
      if (gone) return;
      setSvg(made);
      drawn.current();
    })().catch(() => {
      if (!gone) broken.current();
    });
    return () => void (gone = true);
  }, [code, narrow]);
  const box = useRef<HTMLDivElement>(null);
  const parts = useRef(new Map<string, SVGGraphicsElement>());
  useLayoutEffect(() => void (parts.current = box.current ? readied(box.current) : new Map()), [svg]);
  useLayoutEffect(() => {
    for (const [id, part] of parts.current) part.classList.toggle("live", live.includes(id));
    // The rest only fades when there is something to look at instead.
    box.current?.classList.toggle("aiming", live.some((id) => parts.current.has(id)));
  }, [svg, live]);
  // A long diagram scrolls before its words get too small to read.
  const [, , wide, high] = svg.match(/viewBox="([^"]+)"/)?.[1]?.split(/[\s,]+/).map(Number) ?? [];
  const smallest = narrow ? SMALLEST_NARROW : SMALLEST;
  const least = { "--wide": `${(wide ?? 0) * smallest}px`, "--high": `${(high ?? 0) * smallest}px` } as CSSProperties;
  return svg ? <div className="mermaid" ref={box} style={least} role="img" aria-label={title} dangerouslySetInnerHTML={{ __html: svg }} /> : <Sketching />;
}

/** Plots a chart, with its slider when it has one. */
export function Chart({ spec, title, onDrawn, onBroken }: { spec: Record<string, unknown>; title: string; onDrawn: () => void; onBroken: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const knobs = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const broken = useRef(onBroken);
  broken.current = onBroken;
  const drawn = useRef(onDrawn);
  drawn.current = onDrawn;
  useEffect(() => {
    let gone = false;
    let close = () => {};
    void (async () => {
      const [{ default: embed }, { expressionInterpreter }, { loader }] = await Promise.all([import("vega-embed"), import("vega-interpreter"), import("vega")]);
      if (gone || !box.current) return;
      // A chart carries its own numbers, so it never needs to load anything.
      const shut = loader();
      shut.load = () => Promise.reject(new Error("Charts cannot load files."));
      const whole = "hconcat" in spec || "vconcat" in spec || "facet" in spec;
      const result = await embed(box.current, { ...(whole ? {} : { width: "container", height: "container" }), autosize: { type: "fit", contains: "padding" }, ...spec } as never, {
        actions: false,
        bind: knobs.current!,
        renderer: "svg",
        ast: true,
        expr: expressionInterpreter,
        loader: shut,
        tooltip: { theme: "bolo" },
        config: {
          background: "transparent",
          font: FONT,
          view: { stroke: null },
          axis: { tickCount: 6, labelOverlap: true, labelSeparation: 10, labelFontSize: 14, titleFontSize: 15, titleFontWeight: 600, labelColor: "#4a5078", titleColor: INK, gridColor: "#e6e8f0", domainColor: "#9aa0bd", tickColor: "#9aa0bd", titlePadding: 10 },
          axisX: { labelAngle: 0 },
          legend: { labelFontSize: 14, titleFontSize: 14, labelColor: INK, titleColor: INK, symbolStrokeWidth: 3 },
          line: { strokeWidth: 3, color: "#2F6FE4" },
          area: { color: "#2F6FE4", fillOpacity: 0.25 },
          bar: { color: "#2F6FE4", cornerRadiusEnd: 4 },
          point: { size: 90, color: "#2F6FE4", filled: true },
          text: { fontSize: 14, color: INK },
          range: { category: ["#2F6FE4", "#B27600", "#0E8C7E", "#6D4AE0", "#A8447A"] },
        },
      });
      close = () => result.finalize();
      if (gone) return close();
      setReady(true);
      drawn.current();
    })().catch(() => {
      if (!gone) broken.current();
    });
    return () => {
      gone = true;
      close();
    };
  }, [spec]);
  return (
    <>
      {!ready && <Sketching />}
      <div className={ready ? "plot" : "plot loading"}>
        <div className="chart" ref={box} role="img" aria-label={title} />
        <div className="knobs" ref={knobs} />
      </div>
    </>
  );
}

export function Formula({ tex }: { tex: string }) {
  const [html, setHtml] = useState("");
  useEffect(() => {
    let gone = false;
    void Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([{ default: katex }]) => {
      if (!gone) setHtml(katex.renderToString(tex, { displayMode: true, throwOnError: false, output: "htmlAndMathml" }));
    });
    return () => void (gone = true);
  }, [tex]);
  return <div className="formula" dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Stands in for a picture that is on its way: faint pencil lines being laid out. */
export function Sketching({ words = "Drawing it for you…" }: { words?: string }) {
  return (
    <div className="sketching" role="status">
      <svg viewBox="0 0 900 460" aria-hidden="true">
        <rect x="40" y="60" width="190" height="90" rx="14" />
        <path d="M230 105h110" />
        <rect x="340" y="60" width="210" height="90" rx="14" />
        <path d="M550 105h110" />
        <rect x="660" y="60" width="190" height="90" rx="45" />
        <path d="M445 150v110" />
        <rect x="300" y="260" width="290" height="120" rx="14" />
        <path d="M755 150v170H590" />
      </svg>
      <p>{words}</p>
    </div>
  );
}

export function Picture({ board, live, ...done }: { board: Exclude<Board, { kind: "sketch" }>; live?: string[]; onDrawn: () => void; onBroken: () => void }) {
  return board.kind === "mermaid" ? <Mermaid code={board.code} title={board.title} live={live} {...done} /> : <Chart spec={board.spec} title={board.title} {...done} />;
}
