"""run_paper.py: calculates the simulated numbers of the paper, seed by seed, and writes them to ../results/*.csv.

Use:  python3 run_paper.py [calculation ...] [--n 200]     without names: all of them (about 20 minutes on 4 cores)
Every calculation prints the medians, next to the numbers that are printed in the paper.
Written with the help of the AI tool Claude (Anthropic)."""
import csv, os, sys
from ring import *
OUT = os.path.join(os.path.dirname(HERE), "results"); SD = 1e-4                                     # Table II: field error 1e-4, roll 0.1 mrad
sym = lambda v: np.repeat((v[0::2] + v[1::2])/2, 2, axis=0)                                          # symmetric part, Eq. (4)


def misaligned(s):
    """Table III, Sec. III C, IV B, Fig. 4 first row: independent misalignments, ideal deflectors"""
    M = Machine(0.0, s); o = {}
    for name, v in (("whole", M.q), ("symmetric", sym(M.q)), ("antisymmetric", M.q - sym(M.q))): y = M.orbits(v)[-1]; o |= {f"orbit_x_{name}_um": rms(y[:, 0])*1e6, f"orbit_y_{name}_um": rms(y[:, 1])*1e6, f"D_{name}": M.D(v)}
    v = M.correct_difference(M.q); return o | dict(D_difference=M.D(v), distance_um=M.distance(v), D_one_beam=M.D(M.correct_one_beam(M.q)), edm=M.D(v, 1, ETA) - M.D(v))
def correlated_rings(s):
    """Fig. 4 second row: correlated misalignments, ideal deflectors"""
    M = Machine(0.0, s, pattern="correlated"); y = M.orbits(M.q); v = M.correct_difference(M.q); return dict(neighbors_um=rms(M.q - np.roll(M.q, 1, 0))*1e6, separation_um=rms(y[1] - y[-1])*1e6, D=M.D(M.q), D_difference=M.D(v), D_one_beam=M.D(M.correct_one_beam(M.q)))
def parts(s):
    """Sec. I D, IV A: purely symmetric and purely antisymmetric misalignments of 10 um rms in each plane, no other errors"""
    M = Machine(0.0, s, grad=0.0, qroll=0.0, offset=0.0, noise=0.0); o = {}
    for name, v in (("symmetric", sym(M.q)), ("antisymmetric", M.q - sym(M.q))):
        v = v*1e-5/np.sqrt(np.mean(v**2, 0)); y = M.orbits(v); a = (y[1] - y[-1])*1e6; o |= {f"separation_x_{name}_um": rms(a[:, 0]), f"separation_y_{name}_um": rms(a[:, 1]), f"D_{name}": M.D(v)}
        if name == "symmetric": o |= dict(size_for_10um=100/rms(a), D_for_10um=o["D_symmetric"]*(10/rms(a))**2)
    return o
def corrector_inverse(kind):
    names = dict(magnetic=("bz", "br"), electrostatic=("eps", "roll"))[kind]; o = []
    for i in (0, 1):
        A = np.zeros((NQ, NQ))
        for j in (0, 1):
            e = np.zeros(NQ); e[j] = 1e-8; H = Ring(**{names[i]: e}); x = (orbit(H, 1, Ring().jacobian(1)) - orbit(H, -1, Ring().jacobian(-1)))[:, i]/1e-8
            for k in range(NC): A[:, j + 2*k] = np.roll(x, 2*k)
        o.append(np.linalg.pinv(A, rcond=1e-6))      # only the pattern that causes no separation is left out
    return o
def correctors(s):
    """Sec. IV B: correctors in the deflectors instead of dipole coils in the quadrupoles, adjusted to minimize the separation"""
    o = {}
    for kind in ("magnetic", "electrostatic"):
        if ("P", kind) not in _P: _P["P", kind] = corrector_inverse(kind)
        M = Machine(0.0, s, br=np.zeros(NQ), bz=np.zeros(NQ)); P = _P["P", kind]
        for _ in range(4):
            y = M.separation(M.q); u = [-P[i] @ y[:, i] for i in (0, 1)]
            if kind == "magnetic": M.bz, M.br = M.bz + u[0], M.br + u[1]
            else: M.eps, M.roll = M.eps + u[0], M.roll + u[1]
        y = M.orbits(M.q); o |= {f"D_{kind}": M.D(M.q), f"separation_{kind}_um": rms(y[1] - y[-1])*1e6, f"distance_{kind}_um": M.distance(M.q)}
    return o
_P = {}
def ground_motion(s, T=1020, dt=5, interval=60, noise=14e-9):
    """misalignment averaged over a run: random walk of the ground (ATL, A = 1e-5 um^2/s/m), corrected every minute with the noisy separation of the last minute.
    D is evaluated with this average. The part of D that is quadratic in the shifts within a run is left out; tracking every 10 s changes the result by at most 0.01 nrad/s."""
    r = np.random.default_rng([81, s]); w = r.normal(0, 1, (T//dt, NQ, 2))*np.sqrt(1e-5*dt*799.66/48)*1e-6; z = np.cumsum(np.cumsum(w - w.mean(1, keepdims=True), 1), 0); z -= z.mean(1, keepdims=True)
    A = [response()[i, 1] - response()[i, -1] for i in (0, 1)]; m = interval//dt; c, mean = np.zeros((NQ, 2)), np.zeros((NQ, 2))
    for q in range(0, T//dt, m): e = z[q:q+m] - c; mean += e.sum(0); a = e.mean(0); c = c + np.column_stack([solve_difference(i, A[i] @ a[:, i] + r.normal(0, noise*np.sqrt(2), NQ)) for i in (0, 1)])
    return mean/(T//dt)
def deflectors(s):
    """Fig. 4 third row, Table IV: all errors of Table II, difference corrected, then difference and sum"""
    M = Machine(SD, s); f = [M.ring(M.q).frozen(b, M.J[1, b])[0] for b in (1, -1)]; o = dict(f_CW=f[0], f_CCW=f[1], D=(f[0] - f[1])/2, path_mm=rms(M.path(M.q))*1e3)
    M.correct_difference(M.q); w = M.correct_one_beam(M.q); o |= dict(D_one_beam=M.D(w)); M.noise = 0.0; z = ground_motion(s)
    for name in ("difference", "sum"):
        if name == "sum": M.correct_sum(SD)
        v = M.correct_difference(M.q, 1, 5); D = M.D(v); m = M.correct_difference(M.q, -1, 5)
        o |= {f"D_{name}": D, f"D_{name}_reversed_polarity": M.D(m, -1), f"D_{name}_run": M.D(v + z) - D, f"path_{name}_mm": rms(M.path(v))*1e3, f"coils_{name}_mT": rms(GRAD*(v - M.q))*1e3}
    return o
def stray(s, B=1e-9):
    """Sec. V: random stray field of 1 nT rms in every deflector, in all three directions; average of the two polarities"""
    br, bz = np.random.default_rng([92, s]).normal(0, B, (2, NQ)); bs = demean(np.random.default_rng([93, s]).normal(0, B, NQ)); M = Machine(SD, s, noise=0.0, br=br, bz=bz, bs=bs); both = lambda: sum(M.D(M.correct_difference(M.q, p, 5), p) for p in (1, -1))/2
    o = dict(D_difference=both()); M.correct_sum(SD); o |= dict(D_sum=both()); a, b = Machine(0.0, s, noise=0.0), Machine(0.0, s, noise=0.0, br=br, bz=bz); d = b.correct_difference(b.q, 1, 5) - a.correct_difference(a.q, 1, 5); return o | dict(center_shift_um=rms(d - d.mean(0))*1e6)
CUTOFFS = (0.003, 0.01, 0.02, 0.03, 0.05, 0.08, 0.12, 0.2, 0.3, 0.5, 0.8)
def cutoff(s):
    """Sec. III C: standard correction of one beam with other cutoffs for the small singular values (elsewhere: 0.03); independent, correlated, and with deflector errors"""
    kinds = dict(independent=Machine(0.0, s), correlated=Machine(0.0, s, pattern="correlated"), deflectors=Machine(SD, s)); return {f"D_{k}_{c}": M.D(M.correct_one_beam(M.q, c)) for k, M in kinds.items() for c in CUTOFFS}
def polarity(s):
    """Sec. V: difference and sum corrected; average of the two polarities when the magnetic centers differ by 10 um rms between them, found again or not"""
    M = Machine(SD, s, noise=0.0); M.correct_sum(SD); move = np.random.default_rng([55, s]).normal(0, 1e-5, (NQ, 2)); v = M.correct_difference(M.q, 1, 5); D = M.D(v); same = M.correct_difference(M.q, -1, 5)
    return dict(D_one_polarity=D, average_same_centers=(D + M.D(same, -1))/2, average_centers_differ=(D + M.D(M.correct_difference(M.q + move, -1, 5), -1))/2, average_not_found_again=(D + M.D(same + move, -1))/2)
def one_day(s, days=4, T=1020, dt=10, interval=60):
    """Sec. V: false EDM of consecutive runs (difference corrected every minute, sum corrected before), and its average over one day (85 runs)"""
    M = Machine(SD, s, noise=0.0, br=np.zeros(NQ), bz=np.zeros(NQ)); M.correct_sum(SD); v = M.correct_difference(M.q, 1, 5); D0 = M.D(v); h = 1e-7; w = np.zeros((NQ, 2))
    for i in (0, 1):
        for j in range(NQ): u = v.copy(); u[j, i] += h; w[j, i] = (M.D(u) - D0)/h
    r = np.random.default_rng([99, s]); N = days*85; m = interval//dt; z, c, runs = np.zeros((NQ, 2)), np.zeros((NQ, 2)), np.zeros(N); a = np.sqrt(1e-5*dt*799.66/48)*1e-6
    A = [response()[i, 1] - response()[i, -1] for i in (0, 1)]; F = [np.column_stack([solve_difference(i, e) for e in np.eye(NQ)]) for i in (0, 1)]
    for k in range(N):
        t = np.zeros((NQ, 2))
        for _ in range(T//interval):
            g = r.normal(0, 1, (m, NQ, 2))*a; g = np.cumsum(g - g.mean(1, keepdims=True), 1); g -= g.mean(1, keepdims=True); zz = z + np.cumsum(g, 0); z = zz[-1]; e = zz.mean(0) - c; t += e
            c = c + np.column_stack([F[i] @ (A[i] @ e[:, i] + r.normal(0, 14e-9*np.sqrt(2), NQ)) for i in (0, 1)])
        runs[k] = np.sum(w*t)/(T//interval)
    return dict(run_rms=rms(runs), day_rms=rms(runs.reshape(days, 85).mean(1)))


med = lambda k: lambda R: np.median(np.abs(R[k])); top = lambda k: lambda R: np.max(np.abs(R[k])); ratio = lambda a, b: lambda R: np.median(np.abs(R[a]))/np.median(np.abs(R[b]))
PAPER = {                                                                                              # what, printed value, how
    "misaligned": (misaligned, 200, [("false EDM [nrad/s]", "60", med("D_whole")), ("largest", "a few hundred", top("D_whole")), ("orbit, whole [um]", "54", med("orbit_x_whole_um")), ("", "58", med("orbit_y_whole_um")), ("orbit, symmetric", "13", med("orbit_x_symmetric_um")), ("", "12", med("orbit_y_symmetric_um")), ("false EDM, symmetric", "12", med("D_symmetric")),
        ("orbit, antisymmetric", "50", med("orbit_x_antisymmetric_um")), ("", "54", med("orbit_y_antisymmetric_um")), ("false EDM, antisymmetric", "14", med("D_antisymmetric")), ("one beam corrected", "48", med("D_one_beam")), ("difference corrected, largest", "< 0.001", top("D_difference")), ("distance from centers [um]", "0.04", med("distance_um")), ("genuine EDM", "0.990", med("edm"))]),
    "correlated": (correlated_rings, 200, [("neighbors [um]", "5", med("neighbors_um")), ("false EDM", "32", med("D")), ("one beam corrected", "110", med("D_one_beam")), ("difference corrected, largest", "< 0.001", top("D_difference"))]),
    "parts": (parts, 200, [("separation ratio, horizontal", "5", ratio("separation_x_antisymmetric_um", "separation_x_symmetric_um")), ("separation ratio, vertical", "7", ratio("separation_y_antisymmetric_um", "separation_y_symmetric_um")), ("symmetric misalignment for 10 um separation [um]", "4", med("size_for_10um")), ("its false EDM", "4", med("D_for_10um"))]),
    "correctors": (correctors, 200, [("magnetic", "5", med("D_magnetic")), ("electrostatic", "1.1", med("D_electrostatic")), ("remaining constant separation [um]", "17", med("separation_electrostatic_um"))]),
    "deflectors": (deflectors, 200, [("false EDM", "64000", med("D")), ("path [mm]", "2", med("path_mm")), ("one beam corrected", "1.3e6", med("D_one_beam")), ("difference corrected", "2.6", med("D_difference")), ("difference and sum corrected", "0.3", med("D_sum")), ("below the target [%]", "95", lambda R: 100*np.mean(np.abs(R["D_sum"]) < 1)),
        ("both polarities, largest", "cancels", lambda R: np.max(np.abs(R["D_sum"] + R["D_sum_reversed_polarity"]))/2), ("path, difference [mm]", "2.6", med("path_difference_mm")), ("path, sum", "0.07", med("path_sum_mm")), ("coils, difference [mT]", "0.56", med("coils_difference_mT")), ("coils, sum", "0.015", med("coils_sum_mT")), ("in a run, difference", "36", med("D_difference_run")), ("in a run, sum", "4.2", med("D_sum_run"))]),
    "stray": (stray, 200, [("difference and sum corrected", "12", med("D_sum")), ("decrease by the sum", "40", ratio("D_difference", "D_sum")), ("shift of the centers [um]", "0.1", med("center_shift_um"))]),
    "cutoff": (cutoff, 200, [(f"{k}: best cutoff", p, (lambda k: lambda R: min(np.median(np.abs(R[f"D_{k}_{c}"])) for c in CUTOFFS))(k)) for k, p in (("independent", "46"), ("correlated", "-"), ("deflectors", "-"))]),
    "polarity": (polarity, 200, [("average, centers differ by 10 um, largest", "cancels", top("average_centers_differ")), ("the same without finding them again", "-", med("average_not_found_again"))]),
    "one_day": (one_day, 100, [("average over one day, rms", "0.6", med("day_rms"))])}

if __name__ == "__main__":
    n0 = int(sys.argv[sys.argv.index("--n") + 1]) if "--n" in sys.argv else None; names = [a for a in sys.argv[1:] if a in PAPER] or list(PAPER); os.makedirs(OUT, exist_ok=True)
    for name in names:
        fn, n, rows = PAPER[name]; n = n0 or n; T = pool(fn, range(n)); R = {k: np.array([t[k] for t in T]) for k in T[0]}
        if n0 is None:
            with open(os.path.join(OUT, name + ".csv"), "w", newline="") as f: w = csv.writer(f); w.writerow(["seed", *R]); w.writerows([[s, *(f"{t[k]:.10g}" for k in R)] for s, t in enumerate(T)])
        print(f"\n{name}: {fn.__doc__}  ({n} seeds)"); [print(f"   {a:52s} paper {b:>14s}   here {c(R):.4g}") for a, b, c in rows]; sys.stdout.flush()
