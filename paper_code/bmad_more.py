"""bmad_more.py: the three other comparisons with Bmad that the paper mentions in Sec. II B and IV B. For the false EDM after the corrections see bmad_check.py.

Use (inside the conda environment that contains bmad):   python bmad_more.py [tunes] [rates] [correction]        without a name: all three
tunes:       betatron tunes of the ideal ring
rates:       vertical spin precession of each beam, for misalignments of 300 um rms, and for deflector errors of 1e-4 (0.1 mrad)
correction:  the difference of the two orbits is corrected with orbits that come from Bmad only; our code gives only the response matrices of the ideal ring
Written with the help of the AI tool Claude (Anthropic)."""
import sys
from bmad_check import *


def tao_output(text, command):
    tao = shutil.which("tao") or sys.exit("tao (Bmad) was not found; activate the conda environment that contains it"); top = os.path.dirname(os.path.dirname(tao))
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "ring.bmad"); open(p, "w").write(text); env = dict(os.environ, CONDA_PREFIX=top, TAO_DIR=top + "/share/doc/tao/", OMP_NUM_THREADS="1")
        return subprocess.run([tao, "-noinit", "-noplot", "-nostartup", "-lat", p, "-command", command + "; quit"], env=env, cwd=d, capture_output=True, text=True, timeout=300).stdout


def closed_ring(text): return "\n".join(l for l in text.replace("geometry]=open", "geometry]=closed").split("\n") if not l.startswith("particle_start"))


def tunes():
    M = Machine(0.0, 0, size=0.0, grad=0.0, qroll=0.0, noise=0.0); q = next(l for l in tao_output(closed_ring(lattice(M, M.q, -1)[0]), "show universe").splitlines() if "! Tune" in l).split()
    J = Ring().jacobian(-1); ours = [n + s*np.arccos((J[i, i] + J[i+2, i+2])/2)/(2*np.pi) for i, (n, s) in enumerate(((3, -1), (2, 1)))]
    print(f"tunes: Bmad {float(q[1]):.6f}, {float(q[3]):.6f} | our code {ours[0]:.6f}, {ours[1]:.6f} | difference {float(q[1]) - ours[0]:.1e}, {float(q[3]) - ours[1]:.1e}")


def rates():
    for name, sd, size in (("misalignments of 300 um rms", 0.0, 3e-4), ("deflector errors of 1e-4, misalignments of 10 um rms", 1e-4, 1e-5)):
        print(f"rates, {name}: f [nrad/s] of Bmad and of our code, relative difference"); worst = 0
        for s in range(3):
            M = Machine(sd, s, size=size, noise=0.0); L_ = [lattice(M, M.q, b) for b in (1, -1)]
            with ThreadPoolExecutor(2) as p: f = [r["f"] for r in p.map(lambda a: track_closed(M, a[0][0], a[1]), zip(L_, (1, -1)))]
            e = [a/b[1] - 1 for a, b in zip(f, L_)]; worst = max(worst, *map(abs, e)); print(f"  seed {s}: CW {f[0]:.0f}, {L_[0][1]:.0f} ({e[0]:.1e}) | CCW {f[1]:.0f}, {L_[1][1]:.0f} ({e[1]:.1e})")
        print(f"  largest relative difference {worst:.1e}")


def bmad_orbit(M, v, beam, text):
    """closed orbit that Bmad finds itself, at the momentum of frozen spin, in the middle of each quadrupole (average of entrance and exit), 48 x 2 [m]"""
    s = -1 if beam > 0 else 1; text = track_closed(M, text, beam)["text"]; t = tao_output(text, "pipe lat_list -track_only 1@0>>*|model ele.name,orbit.vec.1,orbit.vec.3")
    L_ = [(a.strip(), float(x), float(y)) for a, x, y in (l.split(";") for l in t.splitlines() if l.count(";") == 2 and "E" in l)]; R = np.full((NQ, 2), np.nan)
    for (_, x0, y0), (n, x1, y1) in zip(L_, L_[1:]):
        if re.fullmatch(r"Q\d+", n): R[int(n[1:])] = (x0 + x1)/2, s*(y0 + y1)/2
    if np.isnan(R).any(): sys.exit("the orbit could not be read from the output of Bmad")
    return R


def correction():
    print("correction with the orbits of Bmad (all errors of Table II)")
    for s in range(3):
        M = Machine(1e-4, s); v = M.q; r = np.random.default_rng([98, s]); sep = []
        for n in range(4):
            files = [lattice(M, v, b)[0] for b in (1, -1)]
            with ThreadPoolExecutor(2) as p: y = dict(zip((1, -1), p.map(lambda a: bmad_orbit(M, v, *a), zip((1, -1), files))))
            d = y[1] - y[-1] + r.normal(0, M.noise*np.sqrt(2), (NQ, 2)); sep.append(rms(y[1] - y[-1])*1e6)          # the BPM offsets cancel in the difference
            if n < 3: v = v - np.column_stack([solve_difference(i, d[:, i]) for i in (0, 1)])
        print(f"  seed {s}: separation {' -> '.join(f'{x:.3g}' for x in sep)} um | distance of the beams from the magnetic centers {rms((y[1] + y[-1])/2 - v)*1e6:.3f} um rms (the same correction in our code: {M.distance(M.correct_difference(M.q)):.3f})")


if __name__ == "__main__":
    for n in [a for a in sys.argv[1:] if a in ("tunes", "rates", "correction")] or ("tunes", "rates", "correction"): globals()[n]()
