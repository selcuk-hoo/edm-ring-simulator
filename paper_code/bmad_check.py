"""bmad_check.py: the same rings tracked with Bmad (Cornell), a code written by others.

Use (inside the conda environment that contains bmad):
    python bmad_check.py [--seeds 0 1 2] [--size 10] [--deflectors 1e-4] [--corrected difference|sum] [--mirror]
--size: rms misalignment [um]; --deflectors: rms relative field error and roll [rad]; --corrected: after correcting the difference, or the difference and the sum.
Bmad is not changed, and by default its results are not corrected. --mirror: removes most of its rounding error, see 1 below.

Bmad's own equations of motion, edges and misalignments are used. Bmad starts on our closed orbit and at our momentum, with the spin along the
beam; then its own closed orbit is found from its own tracking (two Newton steps), because in a ring with deflector errors a mismatch of 1e-13 rad
already changes D by tens of nrad/s.

Two properties of Bmad (version 20261217) have to be known at this level of accuracy:
1. Rounding in the multiplication of the spin rotations adds a fixed offset of some 20-30 nrad/s, with opposite signs for the two beams. The false EDM
   changes its sign when the ring is mirrored vertically, but this offset does not. With --mirror, half the difference between the ring and its mirror
   image is used, which is accurate to about 1-3 nrad/s. A genuine EDM does not change its sign either and cancels in this half difference, so it has to be tested
   with a single ring, with and without the EDM.
2. The rotation of the spin at the edges of the deflectors is calculated with the energy after the edge (apply_element_edge_kick.f90). We use the
   energy in the middle of the edge; when the edge is divided into thin slices, the one-sided value converges to it. This matters only if the beams
   are displaced by millimeters: with the difference corrected but not the sum (--corrected difference), D differs by about 30 nrad/s. The last
   column shows our code with the one-sided energy, which reproduces Bmad.
Written with the help of the AI tool Claude (Anthropic)."""
import argparse, os, re, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from ring import *
PC = MC2*u0                                                             # magic momentum [eV]


def lattice(M, v, beam, mirror=1, eta=0.0, tol="1e-13"):
    """Bmad lattice of machine M with the magnetic centers at v. mirror=-1: everything vertical is reversed. Returns the text and our own f [nrad/s]."""
    H = M.ring(v, 1, eta); J = M.J[1, beam]; f, delta = H.frozen(beam, J); q = H.closed_orbit(delta, beam, J)
    s = (-1 if beam > 0 else 1); m = s*mirror; k1 = GRAD*C/PC; E0 = PC*b0/R0; n = lambda x: f"{x:.17g}"       # CW beam: the vertical axis of Bmad points down
    o = ["parameter[geometry]=open", "parameter[particle]=proton",
         "! Bmad uses a proton mass that differs by 5e-8; momentum and field are scaled so that the beam stays magic.",
         "p_magic = mass_of(proton)/sqrt(anomalous_moment_of(proton))", "beta_magic = p_magic/sqrt(p_magic^2 + mass_of(proton)^2)", f"e_scale = p_magic*beta_magic/{n(PC*b0)}",
         "parameter[p0c] = p_magic", "beginning[beta_a]=30", "beginning[beta_b]=50", f"bmad_com[rel_tol_adaptive_tracking]={tol}", "bmad_com[abs_tol_adaptive_tracking]=1e-16",
         "bmad_com[max_num_runge_kutta_step]=1000000", "bmad_com[rel_tol_tracking]=1e-13", "bmad_com[abs_tol_tracking]=1e-16", "bmad_com[spin_tracking_on]=T",
         f"bmad_com[electric_dipole_moment]={eta}", f"D: drift, l={LD}"]
    start = dict(x=q[0], px=q[2]/u0, y=m*q[1], py=m*q[3]/u0, z=0, pz=delta, spin_x=0, spin_y=0, spin_z=1); o += [f"particle_start[{k}]={n(x)}" for k, x in start.items()]
    track = "tracking_method=runge_kutta, spin_tracking_method=tracking, mat6_calc_method=tracking"
    for i in range(NQ):                                                 # deflector: cylindrical capacitor, rolled about the beam axis
        e = E0*(1 + M.eps[i]); a = m*e*np.sin(M.roll[i])
        o.append(f"B{i}: sbend, l={n(2*np.pi*R0/NQ)}, g={n(1/R0)}, dg={n(-1/R0)}, b0_elec=e_scale*({n(-e*np.cos(M.roll[i]))}), a0_elec=e_scale*({n(-a)}), a1_elec=e_scale*({n(a/R0)}), r0_elec=1, exact_multipoles=vertically_pure, {track}")
        o.append(f"Q{i}: quadrupole, l={LQ}, k1={n(s*(-1 if i % 2 else 1)*k1*(1 + M.dG[i]))}, x_offset={n(v[i, 0])}, y_offset={n(m*v[i, 1])}, tilt={n(m*M.qr[i])}, {track}")
    el = [e for k in range(NC) for e in (f"B{2*k}", "D", f"Q{2*k}", "D", f"B{2*k+1}", "D", f"Q{2*k+1}", "D")]; N = len(el); line = [el[(1 + j) % N] if beam > 0 else el[-j % N] for j in range(N)]
    return "\n".join(o + ["RING: line=(" + ",&\n  ".join(",".join(line[j:j+12]) for j in range(0, N, 12)) + ")", "use, RING"]) + "\n", f


def track(text, beam, mirror=1):
    """one turn with Bmad: f [nrad/s], horizontal spin component and orbit after the turn"""
    tao = shutil.which("tao") or sys.exit("tao (Bmad) was not found; activate the conda environment that contains it"); top = os.path.dirname(os.path.dirname(tao))
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "ring.bmad"); open(p, "w").write(text); env = dict(os.environ, CONDA_PREFIX=top, TAO_DIR=top + "/share/doc/tao/", OMP_NUM_THREADS="1")
        t = subprocess.run([tao, "-noinit", "-noplot", "-nostartup", "-lat", p, "-command", "pipe ele:orbit 1@0>>end|model; quit"], env=env, cwd=d, capture_output=True, text=True, timeout=300).stdout
    get = lambda k: [float(x) for x in re.search(rf"^{k};REAL(?:_ARR)?;F;(.*)$", t, re.M)[1].split(";")]
    s = get("spin"); return dict(f=(-1 if beam > 0 else 1)*mirror*s[1]/get("t")[0]*1e9, spin_x=s[0], end=np.array([get(k)[0] for k in ("x", "y", "px", "py")]))


def track_closed(M, text, beam, mirror=1, steps=2):
    """the same, on the closed orbit that Bmad finds itself: Newton steps with the turn matrix of our code"""
    s = (-1 if beam > 0 else 1)*mirror; U = np.diag([1, s, 1/u0, s/u0]); A = np.linalg.inv(np.eye(4) - U @ M.J[1, beam] @ np.linalg.inv(U)); names = ("x", "y", "px", "py")
    for n in range(steps + 1):
        r = track(text, beam, mirror); q = np.array([float(re.search(rf"particle_start\[{k}\]=(.*)", text)[1]) for k in names]); r["miss"] = np.abs(r["end"] - q).max(); r["text"] = text
        if n < steps:
            for k, x in zip(names, q + A @ (r["end"] - q)): text = re.sub(rf"particle_start\[{k}\]=.*", f"particle_start[{k}]={x:.17g}", text)
    return r


def compare(M, v, mirror=False):
    """D [nrad/s] of our code, of Bmad (with mirror: half the difference between the ring and its mirror image), and of our code with the one-sided energy at the edges"""
    jobs = [(b, m) for m in ((1, -1) if mirror else (1,)) for b in (1, -1)]; L_ = [lattice(M, v, b, m) for b, m in jobs]
    with ThreadPoolExecutor(4) as p: f = [r["f"] for r in p.map(lambda a: track_closed(M, a[0][0], *a[1]), zip(L_, jobs))]
    D = [(f[i] - f[i+1])/2 for i in range(0, len(f), 2)]; H = M.ring(v); H.ip[1] = 2; g = [H.frozen(b, M.J[1, b])[0] for b in (1, -1)]
    return (L_[0][1] - L_[1][1])/2, sum(D)/len(D), (g[0] - g[1])/2


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--seeds", type=int, nargs="+", default=[0, 1, 2]); a.add_argument("--size", type=float, default=10); a.add_argument("--deflectors", type=float, default=0.0); a.add_argument("--corrected", choices=("difference", "sum")); a.add_argument("--mirror", action="store_true"); a = a.parse_args()
    print(f"misalignment {a.size:g} um, deflector errors {a.deflectors:g}, corrected: {a.corrected or 'nothing'}\n seed |   D, our code |       D, Bmad | difference | our code, one-sided energy at the edges  [nrad/s]"); d = []
    for s in a.seeds:
        M = Machine(a.deflectors, s, size=a.size*1e-6, noise=0.0); v = M.q
        if a.corrected == "sum": M.correct_sum(max(a.deflectors, 1e-7))
        if a.corrected: v = M.correct_difference(M.q, 1, 5)
        o, b, e = compare(M, v, a.mirror); d.append(b - o); print(f"{s:5d} | {o:13.3f} | {b:13.3f} | {b - o:10.3f} | {e:13.3f}", flush=True)
    print(f"difference: mean {np.mean(d):.2f}, rms {rms(d):.2f} nrad/s")
