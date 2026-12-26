#!/usr/bin/env python3
"""start.py: opens the simulator in the browser and lets its step 4 run Bmad on this computer.

Use, in the conda environment that contains Bmad:   python start.py [--port 8765] [--no-browser]
Without Bmad, just open edm-ring-simulator.html; everything except this one button works without start.py.
The program listens only on this computer. It accepts a ring number and, optionally, one quadrupole to move, and uses paper_code/bmad_check.py. Bmad is not changed, and its results are not corrected.
Written with the help of the AI tool Claude (Anthropic)."""
import argparse, json, os, re, shutil, sys, threading, webbrowser
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
HERE = os.path.dirname(os.path.abspath(__file__)); a = argparse.ArgumentParser(); a.add_argument("--port", type=int, default=8765); a.add_argument("--no-browser", action="store_true"); a.add_argument("--code", default=os.path.join(HERE, "paper_code")); a.add_argument("--page", default=os.path.join(HERE, "edm-ring-simulator.html")); a = a.parse_args()
os.environ.setdefault("OMP_NUM_THREADS", "1"); os.environ.setdefault("OPENBLAS_NUM_THREADS", "1"); sys.path.insert(0, a.code)
from bmad_check import Machine, lattice, track_closed
BUSY = threading.Lock()


def bmad_version():
    """version of Bmad as text, or None if it is not installed"""
    tao = shutil.which("tao")
    if not tao: return None
    top = os.path.dirname(os.path.dirname(tao)); meta = os.path.join(top, "conda-meta"); f = [x for x in (os.listdir(meta) if os.path.isdir(meta) else []) if re.match(r"bmad-\d", x)]
    return f[0].split("-")[1] if f else "(unknown version)"


def both(M, v):
    """false EDM [nrad/s] with the magnetic centers at v: from the C++ code of the paper, and from Bmad on the closed orbit that Bmad finds itself"""
    beams = (1, -1); text = [lattice(M, v, b) for b in beams]
    with ThreadPoolExecutor(2) as p: f = list(p.map(lambda x: track_closed(M, x[0][0], x[1])["f"], zip(text, beams)))
    return dict(code=round(float(text[0][1] - text[1][1])/2, 6), bmad=round(float(f[0] - f[1])/2, 6))
def bmad(ring, quad=-1, up=0.0):
    """all errors of Table II, before the corrections and after both of them. quad is moved up by 'up' um first."""
    M = Machine(1e-4, ring, noise=0.0)
    if quad >= 0: M.q[quad, 1] += up*1e-6
    o = dict(none=both(M, M.q)); M.correct_sum(1e-4); o["corrected"] = both(M, M.correct_difference(M.q, 1, 5)); return o


class Handler(BaseHTTPRequestHandler):
    def reply(self, body, kind="application/json", status=200):
        body = body if isinstance(body, bytes) else json.dumps(body).encode(); self.send_response(status); self.send_header("Content-Type", kind + "; charset=utf-8"); self.send_header("Content-Length", str(len(body))); self.send_header("Cache-Control", "no-store"); self.end_headers(); self.wfile.write(body)
    def local(self): return re.fullmatch(r"(localhost|127\.0\.0\.1)(:\d+)?", self.headers.get("Host", "")) and self.headers.get("Origin", "http://localhost").split("//")[-1].split(":")[0] in ("localhost", "127.0.0.1")
    def do_GET(self):
        if self.path == "/bmad": return self.reply({"bmad": VERSION})
        if self.path.split("?")[0] == "/": return self.reply(open(a.page, "rb").read(), "text/html")
        self.reply({"error": "not found"}, status=404)
    def do_POST(self):
        if self.path != "/bmad" or not self.local(): return self.reply({"error": "not allowed"}, status=403)
        try:
            p = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length", 0)), 10000))); ring, quad, up = int(p["ring"]), int(p.get("quad", -1)), float(p.get("up", 0))
            if not (0 <= ring <= 10**9 and -1 <= quad < 48 and abs(up) <= 1000): raise ValueError("ring number, quadrupole or shift is outside the allowed range")
            with BUSY: r = bmad(ring, quad, up)
            print(f"ring {ring}" + (f", quadrupole {quad} moved up by {up:g} um" if quad >= 0 else "") + f": {r}", flush=True); self.reply(r)
        except Exception as e: self.reply({"error": f"{type(e).__name__}: {e}"}, status=400)
    def log_message(self, *x): pass


if __name__ == "__main__":
    VERSION = bmad_version(); url = f"http://localhost:{a.port}/"
    print(f"{url}\nBmad {VERSION} was found." if VERSION else f"{url}\nBmad was not found. Activate the conda environment that contains it, and start again. The other steps work.", "Press Ctrl+C to stop.", flush=True)
    if not a.no_browser: threading.Timer(0.5, webbrowser.open, [url]).start()
    try: ThreadingHTTPServer(("127.0.0.1", a.port), Handler).serve_forever()
    except KeyboardInterrupt: pass
