// What a drawing on the board is made of. The same parts serve the ready-made diagrams and the ones drawn live, so both
// look alike, can be inked one stroke at a time, and can be tapped.
export const ROLES = ["model", "data", "compute", "amber", "output", "human", "fail", "slate", "pink"] as const;
export type Role = (typeof ROLES)[number];
export const SHAPES = ["box", "pill", "cylinder", "hexagon", "diamond"] as const;
export type ShapeKind = (typeof SHAPES)[number];
export type Point = [number, number];

/** A labelled part. Its shape carries meaning: a cylinder stores, a diamond decides, a hexagon can block. */
export interface Shape {
  kind: ShapeKind;
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  role: Role;
  label: string;
  lines?: string[];
  size?: number;
  detail?: number;
  mono?: boolean;
}
export interface Region {
  kind: "region";
  x: number;
  y: number;
  w: number;
  h: number;
  role: Role;
  label: string;
  dashed?: boolean;
  at?: string;
}
export interface Arrow {
  kind: "arrow";
  points: Point[];
  role: Role;
  head?: boolean;
  dashed?: boolean;
  curve?: boolean;
  width?: number;
  label?: string;
  labelAt?: Point;
  labelAnchor?: "start" | "middle" | "end";
}
export interface Words {
  kind: "text";
  x: number;
  y: number;
  text: string;
  size: number;
  weight?: number;
  fill?: string;
  anchor?: "start" | "middle" | "end";
  mono?: boolean;
  italic?: boolean;
}
export interface Cells {
  kind: "cells";
  x: number;
  y: number;
  cell: number;
  rows: number[][];
  role: Role;
}
/** A row of small cells with words in them: tokens, layers, memory blocks. */
export interface Strip {
  kind: "strip";
  id?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  role: Role;
  cells: string[];
}
/** A side list with a heading: rules, steps, examples, trade-offs. */
export interface Panel {
  kind: "panel";
  id?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  role: Role;
  label: string;
  rows: string[];
}
/** A finished piece of SVG. Only the ready-made diagrams have these; nothing a model writes is ever put on the page as SVG. */
export interface Raw {
  kind: "raw";
  svg: string;
}
export type Item = Shape | Region | Arrow | Words | Cells | Strip | Panel | Raw;

export interface Drawing {
  title: string;
  caption: string;
  width: number;
  height: number;
  items: Item[];
}

export const isShape = (item: Item): item is Shape => (SHAPES as readonly string[]).includes(item.kind);
export const shapesOf = (drawing: Drawing) => drawing.items.filter(isShape);

/** Roughly how wide a line of text is, in the board's type. */
export const widthOf = (text: string, size: number, bold = false) => [...text].length * size * (bold ? 0.56 : 0.51);

/** Breaks a label over at most `most` lines so that it fits `width`. */
export function wrap(label: string, size: number, width: number, bold = false, most = 3): string[] {
  const lines: string[] = [];
  for (const part of label.split("\n")) {
    let line = "";
    for (const word of part.split(/\s+/)) {
      const longer = line ? `${line} ${word}` : word;
      if (line && widthOf(longer, size, bold) > width && lines.length < most - 1) {
        lines.push(line);
        line = word;
      } else line = longer;
    }
    lines.push(line);
  }
  return lines;
}
/** The room for text inside a shape: a diamond has far less than a box. */
export const roomIn = ({ kind, w, h }: Pick<Shape, "kind" | "w" | "h">) =>
  kind === "diamond" ? w * 0.62 : kind === "hexagon" ? w - h * 0.7 : kind === "pill" ? w - h * 0.5 : w - 20;
