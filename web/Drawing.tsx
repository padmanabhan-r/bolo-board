// Draws a drawing in ink, all of it in under a second, and then points at the parts the tutor is talking about.
// Colours come from the page's own custom properties, so every diagram belongs to the page around it.
import { useMemo, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { captionOf, isShape, slantOf, type Arrow, type Drawing as DrawingData, type Item, type Panel, type Region, type Shape, type Words } from "../shared/drawing";
import { TOP, enlarge, panelRows, wordsOf } from "../shared/enlarge";
import { nameOf } from "../shared/follow";
import { boxed, outline, trail } from "./pen";
import { belongsTo, popsOf } from "./pointing";

const line = (role: string) => `var(--${role}-line)`;
const fill = (role: string) => `var(--${role}-fill)`;
const ink = (role: string) => `var(--${role}-ink)`;

// The ready-made diagrams name their colours. Each one is a role in disguise.
const NAMED: Record<string, string> = {
  "#6D4AE0": line("model"), "#F1ECFF": fill("model"), "#3B2596": ink("model"),
  "#0E8C7E": line("data"), "#E3F6F2": fill("data"), "#0A5A51": ink("data"),
  "#2F6FE4": line("compute"), "#E7F0FF": fill("compute"), "#1B418C": ink("compute"),
  "#C98A06": line("amber"), "#FFF4D6": fill("amber"), "#7A5300": ink("amber"),
  "#3E8E2F": line("output"), "#E8F5E1": fill("output"), "#275C1C": ink("output"),
  "#1F3864": line("human"), "#E8EEF8": fill("human"),
  "#D0443A": line("fail"), "#FDE8E6": fill("fail"), "#8E2A23": ink("fail"),
  "#667085": line("slate"), "#F2F4F7": fill("slate"), "#344054": ink("slate"),
  "#D6408F": line("pink"), "#FDE9F3": fill("pink"), "#8A1F58": ink("pink"),
  "#FFFFFF": "var(--board)", "#151A23": "var(--ink)", "#D0D5DD": "var(--hair)", "#E4E7EC": "var(--hair)", "#98A2B3": line("slate"),
};
const recolour = (svg: string) =>
  svg.replace(/#[0-9A-Fa-f]{6}(?=["';])/g, (hex) => NAMED[hex.toUpperCase()] ?? hex).replace(/url\(#m([0-9A-Fa-f]{6})\)/g, (_, hex: string) => `url(#head-${roleOf(`#${hex}`)})`);
const roleOf = (hex: string) => NAMED[hex.toUpperCase()]?.match(/--(\w+)-/)?.[1] ?? "slate";
const colour = (name = "slate") => (name.startsWith("#") ? (NAMED[name.toUpperCase()] ?? name) : ink(name));

export interface DrawingProps {
  drawing: DrawingData;
  /** The parts being talked about, and the parts an English answer covered. */
  live?: string[];
  covered?: string[] | null;
  /** The parts this answer added. They turn from a sketch to ink one after another. */
  fresh?: string[];
  /** Ink it stroke by stroke instead of all at once. */
  inking?: boolean;
  onPick?: (shape: Shape) => void;
}
type State = "covered" | "missed" | null;

export function Drawing({ drawing: original, live = [], covered, fresh, inking, onPick }: DrawingProps) {
  const drawing = useMemo(() => (original.full ? original : enlarge(original)), [original]);
  const stateOf = (id: string | undefined): State => (!covered || !id ? null : covered.includes(id) ? "covered" : "missed");

  // A part comes forward together with anything that belongs to it.
  const pops = useMemo(() => popsOf(drawing), [drawing]);
  const titled = (item: Item, i: number) => belongsTo(item) || nameOf(item, i);
  const isLive = (item: Item, i: number) => live.includes(titled(item, i));
  const areas = drawing.items.filter((item, i): item is Region => item.kind === "region" && isLive(item, i));
  // Marks fade what an answer left out, so nothing else fades on a marked drawing.
  const aiming = !covered && drawing.items.some(isLive);
  const beneath = new Set(live.flatMap((name) => pops.get(name)?.covers ?? []));
  const isAside = (item: Item) => aiming && item.kind !== "region" && !areas.some((area) => isIn(area, item));

  /** What every layer of an item shares: when it is inked, whether it is being pointed at, and how it comes forward. */
  const layer = (item: Item, i: number, kind: string) => {
    const pop = pops.get(titled(item, i));
    // Only the words on an arrow make way for a part. The arrow itself still leads there.
    const state = isLive(item, i) ? "live" : beneath.has(i) && kind !== "way" ? "beneath" : isAside(item) && "aside";
    return { className: [kind === "way" ? "stroke" : kind, item.kind, pop && "grows", state].filter(Boolean).join(" "), style: { "--n": i, ...(pop && { "--pop": pop.scale, transformOrigin: `${pop.x}px ${pop.y}px` }) } as CSSProperties };
  };
  // Areas and backdrops go first, then rings and arrows, then the parts: a part that comes forward covers the ends of its own arrows.
  const lastPart = drawing.items.findLastIndex(isShape);
  const lastArrow = drawing.items.findLastIndex((item) => item.kind === "arrow");
  const isBehind = (item: Item, i: number) => item.kind === "region" || (item.kind === "raw" && !item.with && i > lastPart && i < lastArrow);
  const behind = drawing.items.map((item, i) => isBehind(item, i) && (
    <g key={i} {...layer(item, i, "stroke")}>
      {item.kind === "region" && <path className="ring" d={ringOf(item)} />}
      {!isShape(item) && draw(item)}
    </g>
  ));
  const rings = drawing.items.map((item, i) => {
    const ring = item.kind !== "region" && ringOf(item);
    return ring && <g key={i} {...layer(item, i, "halo")}><path className="ring" d={ring} /></g>;
  });
  const arrows = drawing.items.map((item, i) => item.kind === "arrow" && <g key={i} {...layer(item, i, "way")}><Line arrow={item} index={i} live={live.includes(nameOf(item, i))} /></g>);
  const parts = drawing.items.map((item, i) => !isBehind(item, i) && (
    <g key={i} {...layer(item, i, "stroke")}>
      {isShape(item) ? <Part shape={item} live={live.includes(item.id)} state={stateOf(item.id)} added={fresh?.indexOf(item.id)} onPick={onPick} /> : draw(item)}
    </g>
  ));

  return (
    <svg className={`drawing${inking ? " inking" : ""}${drawing.moved ? " tall" : ""}`} style={{ "--all": drawing.items.length } as CSSProperties} viewBox={`0 ${TOP} ${drawing.width} ${drawing.height - TOP}`} role="group" aria-label={drawing.title}>
      <defs>
        {["model", "data", "compute", "amber", "output", "human", "fail", "slate", "pink"].map((role) => (
          <Head key={role} name={role} colour={line(role)} />
        ))}
        <Head name="now" colour="var(--red)" />
        <Head name="pen" colour="var(--ink)" />
      </defs>
      {behind}
      {rings}
      {arrows}
      {parts}
    </svg>
  );
}

const Head = ({ name, colour }: { name: string; colour: string }) => (
  <marker id={`head-${name}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="15" markerHeight="15" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
    <path d="M0.5,0.5 L10,5 L0.5,9.5 L2.4,5 z" fill={colour} />
  </marker>
);

/** Whether an item sits inside an area. A finished piece of SVG does not say where it is, so it counts as inside. */
function isIn(area: Region, item: Item): boolean {
  if (item.kind === "raw") return true;
  const [x, y] = item.kind === "arrow" ? item.points[item.points.length >> 1]! : "w" in item ? [item.x + item.w / 2, item.y + item.h / 2] : [item.x, item.y];
  return x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h;
}

/** The marker ring round whatever is being pointed at. */
function ringOf(item: Item): string | undefined {
  if (item.kind === "cylinder") {
    const { x, y, w } = item;
    return `${bodyOf(item)} M${x},${y + 9} a${w / 2},9 0 1 1 ${w},0 a${w / 2},9 0 1 1 ${-w},0`;
  }
  if (isShape(item)) return bodyOf(item);
  return item.kind === "region" || item.kind === "panel" || item.kind === "strip" ? outline(boxed(item.x, item.y, item.w, item.h), 12, "ring") : undefined;
}

function draw(item: Exclude<Item, Shape>): ReactNode {
  switch (item.kind) {
    case "region":
      return <Area {...item} />;
    case "arrow":
      return <Tag {...item} />;
    case "text":
      return <Label {...item} />;
    case "cells":
      return item.rows.flatMap((row, r) =>
        row.map((v, c) => (
          <rect key={`${r}-${c}`} x={item.x + c * item.cell} y={item.y + r * item.cell} width={item.cell - 2} height={item.cell - 2} rx="3" fill={v > 0 ? line(item.role) : fill("slate")} fillOpacity={v > 0 ? 0.15 + 0.7 * Math.min(1, v) : 1} stroke={v > 0 ? "var(--ink)" : "var(--hair)"} />
        )),
      );
    case "strip": {
      const w = item.w / item.cells.length;
      const size = 11.5 * (item.scale ?? 1);
      return item.cells.map((cell, n) => (
        <g key={n}>
          <path className="body" d={outline(boxed(item.x + n * w, item.y, w - 4, item.h), 6, `${cell}${n}`)} fill={fill(item.role)} />
          <text x={item.x + n * w + w / 2 - 2} y={item.y + item.h / 2 + size * 0.35} textAnchor="middle" fontSize={size} fontWeight="600" fill={ink(item.role)}>
            {cell}
          </text>
        </g>
      ));
    }
    case "panel":
      return <List {...item} />;
    case "raw":
      return <g dangerouslySetInnerHTML={{ __html: recolour(item.svg) }} />;
  }
}

/** The outline of a part. A cylinder's lid is drawn on top. */
function bodyOf({ kind, id, x, y, w, h }: Shape): string {
  if (kind === "cylinder") return `M${x},${y + 9} V${y + h - 9} A${w / 2},9 0 0 0 ${x + w},${y + h - 9} V${y + 9}`;
  if (kind === "hexagon") {
    const s = slantOf(h);
    return outline([[x + s, y], [x + w - s, y], [x + w, y + h / 2], [x + w - s, y + h], [x + s, y + h], [x, y + h / 2]], 5, id);
  }
  if (kind === "diamond") return outline([[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]], 6, id);
  return outline(boxed(x, y, w, h), kind === "pill" ? h / 2 : 11, id);
}

function Part({ shape, live, state, added = -1, onPick }: { shape: Shape; live: boolean; state: State; added?: number; onPick?: (shape: Shape) => void }) {
  const { kind, x, y, w, h, role, label, mono } = shape;
  const cx = x + w / 2;
  const all = wordsOf(shape);
  const height = all.reduce((sum, t) => sum + t.size * 1.28, 0);
  let at = y + h / 2 - height / 2 + (kind === "cylinder" ? 5 : 0);
  const button = onPick && {
    role: "button",
    tabIndex: 0,
    "aria-label": `Ask about ${label}`,
    onClick: () => onPick(shape),
    onKeyDown: (e: KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(shape)),
  };
  return (
    <g className={["part", live && "live", state, added >= 0 && "added"].filter(Boolean).join(" ")} style={added >= 0 ? ({ "--a": added } as CSSProperties) : undefined} {...button}>
      <path className="body" d={bodyOf(shape)} fill={fill(role)} />
      {kind === "cylinder" && <ellipse className="body" cx={cx} cy={y + 9} rx={w / 2} ry="9" fill={fill(role)} />}
      <text textAnchor="middle" fill={ink(role)} className={mono ? "mono" : undefined}>
        {all.map((t, i) => {
          at += t.size * 1.28;
          return (
            <tspan key={i} x={cx} y={at - t.size * 0.38} fontSize={t.size} fontWeight={t.bold ? 700 : 450}>
              {t.text}
            </tspan>
          );
        })}
      </text>
      {state === "covered" && (
        <g className="tick" transform={`translate(${x + w - (kind === "diamond" ? w * 0.24 : 3)} ${y + (kind === "diamond" ? h * 0.24 : 3)})`}>
          <circle r="11" />
          <path d="M-5,0.5 L-1.5,4.2 L5,-3.6" />
        </g>
      )}
    </g>
  );
}

function Area(region: Region) {
  const { x, y, w, h, role, label, dashed } = region;
  const cap = captionOf(region);
  return (
    <>
      <path className="body" d={outline(boxed(x, y, w, h), 14, label)} fill={fill(role)} fillOpacity="0.5" strokeDasharray={dashed ? "8 6" : undefined} />
      {label && (
        <>
          <path className="body cap" d={outline(boxed(cap.x, cap.y, cap.w, cap.h), 3, `${label} cap`)} />
          <text x={cap.x + cap.w / 2} y={cap.y + cap.h / 2 + cap.size * 0.35} textAnchor="middle" fontSize={cap.size} fontWeight="700" fill="var(--ink)">
            {label}
          </text>
        </>
      )}
    </>
  );
}

function List({ x, y, w, h, role, label, rows, scale = 1 }: Panel) {
  let at = y + 30 + 4 * scale;
  return (
    <>
      <path className="body" d={outline(boxed(x, y, w, h), 12, label)} fill={fill(role)} />
      <text x={x + 14} y={y + 22 * scale} fontSize={12.5 * scale} fontWeight="700" fill={ink(role)}>
        {label}
      </text>
      {panelRows(rows, w, scale).lines.map((lines, i) => {
        const top = at;
        const tall = lines.length * 15 * scale + 9;
        at += tall + 4;
        return (
          <g key={i}>
            <rect x={x + 10} y={top} width={w - 20} height={tall} rx="7" fill="var(--board)" stroke={line(role)} strokeOpacity="0.6" />
            {lines.map((l, n) => (
              <text key={n} x={x + 20} y={top + 4.5 + (n * 15 + 11.5) * scale} fontSize={11.5 * scale} fill={ink(role)}>
                {l}
              </text>
            ))}
          </g>
        );
      })}
    </>
  );
}

function wayOf({ points, curve }: Arrow, index: number): string {
  const [a, b, c, d] = points;
  return curve ? `M${a} C${b} ${c} ${d}` : trail(points, 12, `${index}${a}`);
}
function Line({ arrow, live, index }: { arrow: Arrow; live: boolean; index: number }) {
  const { head = true, dashed, width = 2 } = arrow;
  return (
    <path className="path" d={wayOf(arrow, index)} pathLength={dashed ? undefined : 1} fill="none" strokeWidth={Math.max(2.4, width)} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashed ? "7 6" : undefined} markerEnd={head ? `url(#head-${live ? "now" : "pen"})` : undefined} />
  );
}

/** The words on an arrow. They stay on top of everything. */
function Tag({ role, label, labelAt, labelAnchor = "middle", scale = 1 }: Arrow) {
  const size = 11.5 * scale;
  return (
    label && labelAt && (
      <text className="tag" textAnchor={labelAnchor} fontSize={size} fontWeight="600" fill={ink(role)}>
        {label.split("\n").map((l, i) => (
          <tspan key={i} x={labelAt[0]} y={labelAt[1] + size * (0.35 + i * 1.28)}>
            {l}
          </tspan>
        ))}
      </text>
    )
  );
}

function Label({ x, y, text, size, weight, fill: name, anchor = "middle", mono, italic }: Words) {
  const lines = text.split("\n");
  return (
    <text className={mono ? "mono" : undefined} textAnchor={anchor} fontSize={size} fontWeight={weight} fontStyle={italic ? "italic" : undefined} fill={colour(name)}>
      {lines.map((l, i) => (
        <tspan key={i} x={x} y={y - (lines.length - 1) * size * 0.62 + i * size * 1.25 + size * 0.35}>
          {l}
        </tspan>
      ))}
    </text>
  );
}
