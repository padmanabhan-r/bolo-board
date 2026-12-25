// Draws a drawing. Colours come from the page's own custom properties, so every diagram belongs to the page around it.
import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import { isShape, roomIn, wrap, type Arrow, type Drawing as DrawingData, type Item, type Panel, type Region, type Shape, type Words } from "../shared/drawing";
import { rowsOf } from "../shared/sketch";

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
  /** The part being talked about, and the parts an English answer covered. */
  live?: string | null;
  covered?: string[] | null;
  /** Draw it stroke by stroke instead of all at once. */
  inking?: boolean;
  onPick?: (shape: Shape) => void;
}

export function Drawing({ drawing, live, covered, inking, onPick }: DrawingProps) {
  return (
    <svg className={`drawing${inking ? " inking" : ""}`} viewBox={`0 66 ${drawing.width} ${drawing.height - 66}`} role="group" aria-label={drawing.title}>
      <defs>
        {["model", "data", "compute", "amber", "output", "human", "fail", "slate", "pink"].map((role) => (
          <marker key={role} id={`head-${role}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill={line(role)} />
          </marker>
        ))}
      </defs>
      {drawing.items.map((item, i) => (
        <g key={i} className={`stroke ${item.kind}`} style={{ "--n": i } as CSSProperties}>
          {isShape(item) ? <Part shape={item} live={item.id === live} state={covered ? (covered.includes(item.id) ? "covered" : "missed") : null} onPick={onPick} /> : draw(item)}
        </g>
      ))}
    </svg>
  );
}

function draw(item: Exclude<Item, Shape>): ReactNode {
  switch (item.kind) {
    case "region":
      return <Area {...item} />;
    case "arrow":
      return <Line {...item} />;
    case "text":
      return <Label {...item} />;
    case "cells":
      return item.rows.flatMap((row, r) =>
        row.map((v, c) => (
          <rect key={`${r}-${c}`} x={item.x + c * item.cell} y={item.y + r * item.cell} width={item.cell - 2} height={item.cell - 2} rx="3" fill={v > 0 ? line(item.role) : fill("slate")} fillOpacity={v > 0 ? 0.15 + 0.7 * Math.min(1, v) : 1} stroke={v > 0 ? line(item.role) : "var(--hair)"} />
        )),
      );
    case "strip": {
      const w = item.w / item.cells.length;
      return item.cells.map((cell, i) => (
        <g key={i}>
          <rect x={item.x + i * w} y={item.y} width={w - 4} height={item.h} rx="6" fill={fill(item.role)} stroke={line(item.role)} strokeWidth="1.4" />
          <text x={item.x + i * w + w / 2 - 2} y={item.y + item.h / 2 + 4} textAnchor="middle" fontSize="11.5" fontWeight="600" fill={ink(item.role)}>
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

function Part({ shape, live, state, onPick }: { shape: Shape; live: boolean; state: "covered" | "missed" | null; onPick?: (shape: Shape) => void }) {
  const { kind, x, y, w, h, role, label, lines = [], size = 13, detail = 11.5, mono } = shape;
  const look = { fill: fill(role), stroke: line(role), strokeWidth: 1.8 };
  const cx = x + w / 2;
  const room = roomIn(shape);
  const title = wrap(label, size, room, true).map((text) => ({ text, size, bold: true }));
  const details = lines.flatMap((l) => wrap(l, detail, room).map((text) => ({ text, size: detail, bold: false })));
  const all = [...title, ...details];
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
    <g className={["part", live && "live", state].filter(Boolean).join(" ")} {...button}>
      {kind === "box" && <rect className="body" x={x} y={y} width={w} height={h} rx="12" {...look} />}
      {kind === "pill" && <rect className="body" x={x} y={y} width={w} height={h} rx={h / 2} {...look} />}
      {kind === "hexagon" && <polygon className="body" points={[[x + h / 2, y], [x + w - h / 2, y], [x + w, y + h / 2], [x + w - h / 2, y + h], [x + h / 2, y + h], [x, y + h / 2]].join(" ")} {...look} />}
      {kind === "diamond" && <polygon className="body" points={[[cx, y], [x + w, y + h / 2], [cx, y + h], [x, y + h / 2]].join(" ")} {...look} />}
      {kind === "cylinder" && (
        <>
          <path className="body" d={`M${x},${y + 9} V${y + h - 9} A${w / 2},9 0 0 0 ${x + w},${y + h - 9} V${y + 9}`} {...look} />
          <ellipse cx={cx} cy={y + 9} rx={w / 2} ry="9" {...look} />
        </>
      )}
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
    </g>
  );
}

function Area({ x, y, w, h, role, label, dashed, at = "tl" }: Region) {
  const right = at.endsWith("r");
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx="16" fill={fill(role)} fillOpacity="0.42" stroke={line(role)} strokeOpacity="0.6" strokeWidth="1.5" strokeDasharray={dashed ? "6 5" : undefined} />
      {label && (
        <text x={right ? x + w - 16 : x + 16} y={at.startsWith("t") ? y + 22 : y + h - 12} textAnchor={right ? "end" : "start"} fontSize="12.5" fontWeight="700" fill={ink(role)}>
          {label}
        </text>
      )}
    </>
  );
}

function List({ x, y, w, h, role, label, rows }: Panel) {
  let at = y + 34;
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx="14" fill={fill(role)} fillOpacity="0.45" stroke={line(role)} strokeOpacity="0.7" strokeWidth="1.5" />
      <text x={x + 14} y={y + 22} fontSize="12.5" fontWeight="700" fill={ink(role)}>
        {label}
      </text>
      {rowsOf(rows, w).map((lines, i) => {
        const top = at;
        const tall = lines.length * 15 + 9;
        at += tall + 4;
        return (
          <g key={i}>
            <rect x={x + 10} y={top} width={w - 20} height={tall} rx="7" fill="var(--board)" stroke={line(role)} strokeOpacity="0.5" />
            {lines.map((l, n) => (
              <text key={n} x={x + 20} y={top + 16 + n * 15} fontSize="11.5" fill={ink(role)}>
                {l}
              </text>
            ))}
          </g>
        );
      })}
    </>
  );
}

function Line({ points, role, head = true, dashed, curve, width = 2, label, labelAt, labelAnchor = "middle" }: Arrow) {
  const [a, b, c, d] = points;
  const path = curve ? `M${a} C${b} ${c} ${d}` : `M${points.join(" L")}`;
  return (
    <>
      <path className="path" d={path} pathLength={dashed ? undefined : 1} fill="none" stroke={line(role)} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashed ? "5 4" : undefined} markerEnd={head ? `url(#head-${role})` : undefined} />
      {label && labelAt && (
        <text className="tag" x={labelAt[0]} y={labelAt[1] + 4} textAnchor={labelAnchor} fontSize="11.5" fontWeight="600" fill={ink(role)}>
          {label}
        </text>
      )}
    </>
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
