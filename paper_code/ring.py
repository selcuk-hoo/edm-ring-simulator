"""ring.py: the ring with its random errors, and the orbit corrections of the paper.

Order of the arrays: quadrupole 2k is the QF and 2k+1 the QD of cell k; deflector 2k comes before the QF, 2k+1 after it.
Plane 0 is horizontal, plane 1 vertical. Beam +1 is CW, -1 is CCW. Lengths in m, angles in rad, spin rates in nrad/s.
Written with the help of the AI tool Claude (Anthropic)."""
import ctypes, os, subprocess, tempfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); LIB = os.path.join(HERE, "libtracking.so"); CPP = os.path.join(HERE, "tracking.cpp")
if not os.path.exists(LIB) or os.path.getmtime(LIB) < os.path.getmtime(CPP):
    t = tempfile.mktemp(dir=HERE); subprocess.check_call(["c++", "-O2", "-shared", "-fPIC", "-o", t, CPP]); os.replace(t, LIB)
L = ctypes.CDLL(LIB); ptr = lambda a: a.ctypes.data_as(ctypes.POINTER(ctypes.c_double))

G, MC2, C = 1.792847356, 938.272046e6, 299792458.0                    # anomalous magnetic moment, rest energy [eV], speed of light
u0 = 1/np.sqrt(G); g0 = np.hypot(1, u0); b0 = u0/g0                    # magic momentum p/(mc), gamma, beta
R0, LQ, LD, NC, NQ, GRAD = 95.49, 0.4, 1.88, 24, 48, 0.21              # deflector radius, quadrupole and drift length, cells, quadrupoles, gradient [T/m]
CIRC = 2*np.pi*R0 + 4*NC*LD + 2*NC*LQ; T0 = CIRC/(b0*C); BMC = MC2/C; SPACING = CIRC/NQ
ETA = 1.88e-15                                                         # EDM of about 1e-29 e cm
rms = lambda v: float(np.sqrt(np.mean(np.square(v)))); demean = lambda v: v - v.mean()


class Ring:
    """one ring with given errors; tracks one particle on the closed orbit"""
    def __init__(s, dx=None, dz=None, dG=None, eps=None, roll=None, g=GRAD, na=24, nq=8, eta=0.0, br=None, bz=None, bs=None, qr=None):
        f = lambda a: np.zeros(NQ) if a is None else np.array(a, float)
        s.dx, s.dz, s.dG, s.eps, s.roll, s.qr = map(f, (dx, dz, dG, eps, roll, qr)); s.b = [f(b)/BMC for b in (br, bz, bs)]
        s.par = np.array([R0, LQ, LD, g/BMC, g0, b0, u0, eta, 0.0, 0.0, 0.0]); s.ip = (ctypes.c_int*4)(NC, 1, na, nq)
    def turn(s, v, delta, beam, rec=None):
        st = np.array([*v, np.hypot(1, u0*(1 + delta)), 0.0, float(beam), 0.0, 0.0]); L.set_b(ptr(s.b[0]), ptr(s.b[1])); L.set_bs(ptr(s.b[2])); L.set_qr(ptr(s.qr))
        L.one_turn(ptr(s.par), s.ip, ptr(s.dx), ptr(s.dz), ptr(s.dG), ptr(s.eps), ptr(s.roll), beam, 0, ptr(st), None if rec is None else ptr(rec)); return st
    def jacobian(s, beam, h=1e-6):
        return np.column_stack([(s.turn(e, 0.0, beam)[:4] - s.turn(-e, 0.0, beam)[:4])/(2*h) for e in np.eye(4)*h])
    def closed_orbit(s, delta, beam, J, it=8, tol=1e-19):
        A = np.linalg.inv(np.eye(4) - J); v = np.zeros(4)
        for _ in range(it):
            r = s.turn(v, delta, beam)[:4] - v; v = v + A @ r
            if np.max(np.abs(r)) < tol: break
        return v
    def rates(s, delta, beam, J):
        """vertical and horizontal spin precession on the closed orbit [rad/s]"""
        st = s.turn(s.closed_orbit(delta, beam, J), delta, beam); T = st[8]/C; return st[7]/T, st[5]*beam/T
    def frozen(s, beam, J, n=6):
        """momentum at which the spin does not turn horizontally; returns the vertical rate [nrad/s] and the momentum deviation"""
        d0, d1 = 0.0, 1e-7; w0 = s.rates(d0, beam, J)[1]; f1, w1 = s.rates(d1, beam, J)
        for _ in range(n):
            if w1 == w0: break
            d0, w0, d1 = d1, w1, d1 - w1*(d1 - d0)/(w1 - w0); f1, w1 = s.rates(d1, beam, J)
            if abs(w1) < 1e-9: break
        return f1*1e9, d1


_c = {}
def orbit(H, beam, J):
    """closed orbit in the quadrupoles (48 x 2) at the momentum of frozen spin"""
    if "slope" not in _c: _c["slope"] = {b: (Ring().rates(1e-7, b, Ring().jacobian(b))[1] - Ring().rates(0.0, b, Ring().jacobian(b))[1])/1e-7 for b in (1, -1)}
    d = 0.0
    for _ in range(3): d -= H.rates(d, beam, J)[1]/_c["slope"][beam]
    R = np.zeros((NQ, 3)); H.turn(H.closed_orbit(d, beam, J), d, beam, R); return R[:, :2]


def response():
    """R[plane][beam]: change of the orbit when one magnetic center moves by 1 um in the ideal ring. The ring repeats every cell, so two quadrupoles are tracked."""
    if "R" not in _c:
        R = {}
        for b in (1, -1):
            J = Ring().jacobian(b); y0 = orbit(Ring(), b, J)
            for i in (0, 1):
                A = np.zeros((NQ, NQ))
                for j in (0, 1):
                    v = np.zeros(NQ); v[j] = 1e-6; x = (orbit(Ring(**{("dx", "dz")[i]: v}), b, J) - y0)[:, i]/1e-6
                    for k in range(NC): A[:, j + 2*k] = np.roll(x, 2*k)
                R[i, b] = A
        _c["R"] = R
    return _c["R"]
def solve_difference(i, s):
    """the 48 center shifts that explain the separation s in plane i, Eq. (8), by least squares. Only the common shift of all quadrupoles, which causes no separation, is left out."""
    if ("diff", i) not in _c: A = response()[i, 1] - response()[i, -1]; n = np.linalg.norm(A, axis=0); _c["diff", i] = np.linalg.pinv(A/n, rcond=1e-6)/n[:, None]
    return _c["diff", i] @ s


def correlated(r, size):
    """misalignment that builds up from neighbor to neighbor: the relative error grows with the square root of the distance; closed ring, no average"""
    w = r.normal(0, 1, NQ); v = np.cumsum(w - w.mean()); v -= v.mean(); return v*size/rms(v)


class Machine:
    """one seed: a ring with random errors (Table II), the BPM readings and the corrections. sd: rms of the relative deflector field error and of the deflector roll"""
    def __init__(s, sd, seed, size=1e-5, grad=2e-3, qroll=2e-4, offset=1e-4, noise=14e-9, pattern="independent", br=None, bz=None, bs=None):
        r = np.random.default_rng([90, seed]); s.r = np.random.default_rng([91, seed])
        s.q = np.column_stack([correlated(r, size) for _ in "xy"]) if pattern == "correlated" else r.normal(0, 1, (NQ, 2))*size
        s.dG = r.normal(0, 1, NQ)*grad; s.qr = r.normal(0, 1, NQ)*qroll; s.eps, s.roll = demean(r.normal(0, 1, NQ))*sd, demean(r.normal(0, 1, NQ))*sd
        s.offset = r.normal(0, 1, (NQ, 2))*offset; s.noise = noise; s.br, s.bz, s.bs = br, bz, bs; s.refresh()
    def ring(s, v, pol=1, eta=0.0, **k): return Ring(v[:, 0], v[:, 1], dG=s.dG, eps=s.eps, roll=s.roll, g=GRAD*pol, br=s.br, bz=s.bz, bs=s.bs, qr=s.qr, eta=eta, **k)
    def refresh(s): s.J = {(p, b): s.ring(s.q*0, p).jacobian(b) for p in (1, -1) for b in (1, -1)}
    def D(s, v, pol=1, eta=0.0, **k):
        """false EDM, D = (f_CW - f_CCW)/2 [nrad/s], when the magnetic centers are at v"""
        H = s.ring(v, pol, eta, **k); f = [H.frozen(b, s.J[pol, b])[0] for b in (1, -1)]; return (f[0] - f[1])/2
    def orbits(s, v, pol=1): H = s.ring(v, pol); return {b: orbit(H, b, s.J[pol, b]) for b in (1, -1)}
    def path(s, v): y = s.orbits(v); return (y[1] + y[-1])/2
    def distance(s, v): return rms(s.path(v) - v)*1e6                  # from the middle of the beams to the magnetic centers [um]
    def separation(s, v, pol=1):
        """difference of the BPM readings of the two beams; the offsets cancel"""
        y = s.orbits(v, pol); n = {b: s.r.normal(0, 1, (NQ, 2))*s.noise for b in y}; return (y[1] + n[1] + s.offset) - (y[-1] + n[-1] + s.offset)
    def correct_difference(s, v, pol=1, steps=3):
        for _ in range(steps): y = s.separation(v, pol); v = v - pol*np.column_stack([solve_difference(i, y[:, i]) for i in (0, 1)])
        return v
    def correct_one_beam(s, v, cut=0.03, steps=3):
        """standard correction: minimize the BPM reading of the CCW beam; singular values below cut are left out"""
        for _ in range(steps): y = s.orbits(v)[-1] + s.offset + s.r.normal(0, 1, (NQ, 2))*s.noise; v = v - np.column_stack([np.linalg.pinv(response()[i, -1], rcond=cut) @ y[:, i] for i in (0, 1)])
        return v
    def correct_sum(s, sd, offset=1e-4, rounds=3):
        """bring the common path back with the field (horizontal) and the roll (vertical) of the deflectors; the difference is corrected in between"""
        S = sum_response(); v = s.correct_difference(s.q, 1, 5)
        for _ in range(rounds):
            for i in (0, 1):
                U, w, Vt = S[i]; m = s.path(v)[:, i] + s.offset[:, i]; d = demean(-Vt.T @ ((w*sd**2/((w*sd)**2 + offset**2))*(U.T @ m)))
                if i == 0: s.eps = s.eps + d
                else: s.roll = s.roll + d
            s.refresh(); v = s.correct_difference(v, 1, 4)


def sum_response():
    """deflector error -> common path, while the quadrupole centers follow the beams; as singular value decomposition"""
    if "sum" not in _c:
        o = []
        for i in (0, 1):
            A = np.zeros((NQ, NQ))
            for j in (0, 1):
                M = Machine(0.0, 0, grad=0.0, qroll=0.0, noise=0.0); M.q = M.q*0; e = np.zeros(NQ); e[j] = 1e-6; e = demean(e)
                if i == 0: M.eps = e
                else: M.roll = e
                M.refresh(); x = M.path(M.correct_difference(M.q, 1, 4))[:, i]
                for k in range(NC): A[:, j + 2*k] = np.roll(x, 2*k)/1e-6
            o.append(np.linalg.svd(A))
        _c["sum"] = o
    return _c["sum"]


def pool(fn, jobs, workers=None):
    with ProcessPoolExecutor(workers or os.cpu_count()) as p: return list(p.map(fn, jobs, chunksize=max(1, len(jobs)//60)))
