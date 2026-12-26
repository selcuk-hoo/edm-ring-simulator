#!/usr/bin/env python3
"""build.py: puts the scripts into page.html and writes one file, ../edm-ring-simulator.html, that runs without installation."""
import os
D = os.path.dirname(os.path.abspath(__file__)); rd = lambda f: open(os.path.join(D, f), encoding="utf-8").read()
t = rd("page.html")
for tag, f in (("ENGINE", "engine.js"), ("EXPERIMENTS", "experiments.js"), ("NUMBERS", "numbers.js"), ("BMAD", "bmad.js"), ("GUIDE", "guide.js"), ("DATA", "data.js"), ("UI", "ui.js"), ("GUIDE_UI", "guide_ui.js")):
    s = rd(f); assert "</script" not in s.lower(), f; assert t.count(f"/*{tag}*/") == 1; t = t.replace(f"/*{tag}*/", s.rstrip("\n"))
open(os.path.join(D, "..", "edm-ring-simulator.html"), "w", encoding="utf-8").write(t); print(len(t)//1024, "KB")
