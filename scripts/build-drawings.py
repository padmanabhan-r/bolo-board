"""Turns the diagrams of the public question set into data the board can draw one stroke at a time.

  git clone https://github.com/padmanabhan-r/AI-Engineer-Interview-Questions
  python3 scripts/build-drawings.py <path to that clone>

Each diagram there is a small script that calls a drawing kit. This runs every script with a kit that writes the calls
down instead of making an SVG, and saves them in data/drawings.json, keyed by question.
"""
import json
import re
import runpy
import sys
import types
from pathlib import Path

root = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(root / "scripts"))
import svg as original  # noqa: E402

drawings = {}
r = lambda v: round(float(v), 1)


class Recorder(original.Svg):
    def __init__(self, w, h, title, subtitle=""):
        super().__init__(w, h, title, subtitle)
        self.items = []

    def shape(self, kind, x, y, w, h, role, label, lines=(), size=13, **more):
        item = {"kind": kind, "id": f"s{len(self.items)}", "x": r(x), "y": r(y), "w": r(w), "h": r(h), "role": role, "label": str(label), "size": size}
        if lines:
            item["lines"] = [str(line) for line in lines]
        self.items.append({**item, **{k: v for k, v in more.items() if v}})

    def box(self, x, y, w, h, title, lines=(), role="compute", size=14, detail=11.5, mono_detail=False):
        self.shape("box", x, y, w, h, role, title, lines, size, detail=detail if detail != 11.5 else None, mono=mono_detail)

    def pill(self, cx, cy, w, h, label, role="slate", size=13, weight=600, mono=False):
        self.shape("pill", cx - w / 2, cy - h / 2, w, h, role, label, size=size, mono=mono)

    def cylinder(self, cx, cy, w, h, label, role="data", size=13):
        self.shape("cylinder", cx - w / 2, cy - h / 2, w, h, role, label, size=size)

    def hexagon(self, cx, cy, w, h, label, role="amber", size=13):
        self.shape("hexagon", cx - w / 2, cy - h / 2, w, h, role, label, size=size)

    def diamond(self, cx, cy, w, h, label, role="amber", size=12.5):
        self.shape("diamond", cx - w / 2, cy - h / 2, w, h, role, label, size=size)

    def region(self, x, y, w, h, label="", role="model", dashed=True, label_pos="tl"):
        self.items.append({"kind": "region", "x": r(x), "y": r(y), "w": r(w), "h": r(h), "role": role, "label": label, "dashed": dashed, "at": label_pos})

    def text(self, x, y, s, size=13, weight=400, fill=original.INK, anchor="middle", mono=False, italic=False, opacity=1):
        item = {"kind": "text", "x": r(x), "y": r(y), "text": str(s), "size": size, "weight": weight, "fill": fill, "anchor": anchor}
        self.items.append({**item, **({"mono": True} if mono else {}), **({"italic": True} if italic else {})})

    def arrow(self, pts, role="slate", width=2, dashed=False, label="", label_at=0.5, label_dy=-10, head=True, curve=False):
        curve = curve and len(pts) == 4
        item = {"kind": "arrow", "points": [[r(x), r(y)] for x, y in pts], "role": role, "head": head}
        if width != 2:
            item["width"] = width
        if dashed:
            item["dashed"] = True
        if curve:
            item["curve"] = True
        if label:
            (ax, ay), (bx, by) = pts[0], pts[-1]
            item["label"] = label
            item["labelAt"] = [r(ax + (bx - ax) * label_at), r(ay + (by - ay) * label_at + label_dy)]
        self.items.append(item)

    def grid(self, x, y, n, cell, filled, role="model"):
        rows = [[1 if filled(i, j) else 0 for j in range(n)] for i in range(n)]
        self.items.append({"kind": "cells", "x": r(x), "y": r(y), "cell": cell, "rows": rows, "role": role})

    def add(self, s):
        self.items.append({"kind": "raw", "svg": s})

    def save(self, path):
        questions = re.match(r"(\d\d)_q(\d\d)", Path(self.script).stem)
        topic, number = questions.groups()
        height = self.h
        drawings[f"{topic}-q{number}"] = {"title": self.title, "caption": self.subtitle, "width": self.w, "height": height, "items": self.items}


kit = types.ModuleType("svg")
kit.__dict__.update({k: v for k, v in vars(original).items() if not k.startswith("__")})
kit.Svg = Recorder
sys.modules["svg"] = kit
for script in sorted((root / "diagrams").glob("*.py")):
    Recorder.script = str(script)
    runpy.run_path(str(script))
Path("data/drawings.json").write_text(json.dumps(drawings, ensure_ascii=False, separators=(",", ":")))
print(f"{len(drawings)} drawings written to data/drawings.json")
