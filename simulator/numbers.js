// numbers.js: every simulated number of the paper, where it stands, and how it is recomputed.
// Written with the help of the AI tool Claude (Anthropic), 2026-12-25.
"use strict";
if (typeof module !== "undefined") Object.assign(globalThis, require("./engine.js"), require("./experiments.js"));

const absSorted = a => a.map(Math.abs).sort((x, y) => x - y);
const median = a => { const s = absSorted(a), n = s.length; return n % 2 ? s[n >> 1] : (s[n/2 - 1] + s[n/2])/2; };
const med = k => R => median(R.map(r => r[k])), largest = k => R => Math.max(...R.map(r => Math.abs(r[k]))), one = k => R => R[0][k];
const ratio = (a, b) => R => median(R.map(r => r[a]))/median(R.map(r => r[b])), below = k => R => 100*R.filter(r => Math.abs(r[k]) < 1).length/R.length;

// Rules. exact: rounding only. max: must stay below. rough: the paper gives only the size.
// stat: random rings; the difference must be smaller than three standard deviations of the two medians together. tol: relative standard deviation of the printed median (200 rings).
const exact = tol => ({ type: "exact", tol }), stat = (tol = 0.1) => ({ type: "stat", tol }), max = lim => ({ type: "max", lim }), rough = f => ({ type: "rough", f });
// [calculation, place in the paper, text, printed value, number, unit, how, rule]
// The ids keep their meaning when rows are added (n74) or removed (n70, n71), because the reader's ticks are saved with them.
const rowId = (all, i) => all[i][2].startsWith("Constant separation") ? "n74" : "n" + (1 + all.slice(0, i).filter(r => !r[2].startsWith("Constant separation")).length + (all[i][0] === "average" ? 2 : 0));
const ROWS = [
  ["ring", "Table I", "Ring circumference", "800 m", 800, "m", one("C"), exact(0.5)],
  ["ring", "Table I", "Revolution time", "4.46 μs", 4.46, "μs", one("T"), exact(0.005)],
  ["ring", "Table I", "Length of a deflector", "12.5 m", 12.5, "m", one("Lb"), exact(0.05)],
  ["ring", "Table I", "Beam momentum", "0.7007 GeV/c", 0.7007, "GeV/c", one("pc"), exact(5e-5)],
  ["ring", "Sec. I B", "Electric field of the deflectors", "4.4 MV/m", 4.4, "MV/m", one("E0"), exact(0.05)],
  ["ring", "Table I", "Horizontal betatron tune", "2.75", 2.75, "", one("Qx"), exact(0.005)],
  ["ring", "Table I", "Vertical betatron tune", "2.30", 2.3, "", one("Qy"), exact(0.005)],
  ["ring", "Table I", "Largest horizontal beta function", "64 m", 64, "m", one("bx"), exact(0.5)],
  ["ring", "Table I", "Largest vertical beta function", "76 m", 76, "m", one("by"), exact(0.5)],
  ["ring", "Eq. (7)", "Distance between neighboring quadrupoles", "16.7 m", 16.7, "m", one("l"), exact(0.05)],
  ["ring", "Eq. (7)", "Integrated focusing strength of a quadrupole", "0.036 /m", 0.036, "/m", one("K"), exact(5e-4)],
  ["ring", "Below Eq. (7)", "In the horizontal plane, 2s becomes", "1.96 s", 1.96, "", one("two"), exact(0.005)],

  ["benchmark", "Sec. II B", "Perfect ring without EDM: false EDM", "0", 0, "nrad/s", largest("zero"), max(1e-6)],
  ["benchmark", "Sec. II B", "Genuine EDM of 10⁻²⁹ e·cm, CW beam", "0.990 nrad/s", 0.99, "nrad/s", one("edmCW"), exact(6e-4)],
  ["benchmark", "Sec. II B", "The same for the CCW beam (opposite sign)", "−0.990 nrad/s", -0.99, "nrad/s", one("edmCCW"), exact(6e-4)],
  ["benchmark", "Sec. I A", "Only horizontal misalignment: false EDM", "0", 0, "nrad/s", largest("onlyX"), max(0.01)],
  ["benchmark", "Sec. I A", "Only vertical misalignment: false EDM", "0", 0, "nrad/s", largest("onlyY"), max(0.01)],
  ["benchmark", "Sec. II B", "Power of the growth with the misalignment, 2.5 to 10 μm", "2 (quadratic)", 2, "", med("power"), exact(0.005)],
  ["benchmark", "Sec. II B", "Change when the number of integration steps is doubled", "below 10⁻⁴ nrad/s", 0, "nrad/s", largest("step"), max(1e-4)],
  ["benchmark", "Sec. IV B", "Common shift of all quadrupoles by 10 μm, after the correction", "practically no effect", 0, "nrad/s", largest("common"), max(0.01)],

  ["misaligned", "Sec. I A, Table III", "False EDM of 10 μm rms misalignments", "60 nrad/s", 60, "nrad/s", med("D"), stat()],
  ["misaligned", "Sec. I A", "Unfavorable cases (largest of all rings)", "a few hundred times the target", 300, "nrad/s", largest("D"), rough(2)],
  ["misaligned", "Table III", "Whole misalignment: horizontal orbit", "54 μm", 54, "μm", med("wx"), stat(0.05)],
  ["misaligned", "Table III", "Whole misalignment: vertical orbit", "58 μm", 58, "μm", med("wy"), stat(0.05)],
  ["misaligned", "Table III", "Only symmetric part: horizontal orbit", "13 μm", 13, "μm", med("sx"), stat(0.05)],
  ["misaligned", "Table III", "Only symmetric part: vertical orbit", "12 μm", 12, "μm", med("sy"), stat(0.05)],
  ["misaligned", "Table III", "Only symmetric part: false EDM", "12 nrad/s", 12, "nrad/s", med("Ds"), stat()],
  ["misaligned", "Table III", "Only antisymmetric part: horizontal orbit", "50 μm", 50, "μm", med("ax"), stat(0.05)],
  ["misaligned", "Table III", "Only antisymmetric part: vertical orbit", "54 μm", 54, "μm", med("ay"), stat(0.05)],
  ["misaligned", "Table III", "Only antisymmetric part: false EDM", "14 nrad/s", 14, "nrad/s", med("Da"), stat()],
  ["misaligned", "Sec. III C", "After the correction with one beam", "48 nrad/s", 48, "nrad/s", med("one"), stat()],
  ["misaligned", "Sec. IV B, Fig. 4", "After the correction with two beams (largest of all rings)", "0 (below 0.001)", 0, "nrad/s", largest("two"), max(0.001)],
  ["misaligned", "Sec. IV B, VI", "Distance of the beams from the magnetic centers after the correction", "0.04 μm", 0.04, "μm", med("dist"), stat(0.05)],
  ["misaligned", "Sec. IV B", "Genuine EDM added to a corrected ring", "unchanged (0.990)", 0.99, "nrad/s", med("edm"), exact(1e-3)],

  ["correlated", "Sec. II A", "Difference of neighboring quadrupoles", "5 μm", 5, "μm", med("near"), stat(0.05)],
  ["correlated", "Fig. 4", "False EDM of correlated misalignments", "32 nrad/s", 32, "nrad/s", med("D"), stat()],
  ["correlated", "Sec. IV B", "Separation smaller than for independent misalignments by", "3.5 times", 3.5, "times", ratio("sepInd", "sep"), stat()],
  ["correlated", "Fig. 4", "After the correction with one beam (it increases)", "110 nrad/s", 110, "nrad/s", med("one"), stat()],
  ["correlated", "Fig. 4", "After the correction with two beams (largest of all rings)", "0 (below 0.001)", 0, "nrad/s", largest("two"), max(0.001)],

  ["parts", "Sec. I D", "Antisymmetric over symmetric separation, horizontal", "five times", 5, "times", ratio("ax", "sx"), stat()],
  ["parts", "Sec. I D", "Antisymmetric over symmetric separation, vertical", "seven times", 7, "times", ratio("ay", "sy"), stat()],
  ["parts", "Sec. IV A", "Symmetric misalignment that separates the beams by 10 μm", "4 μm", 4, "μm", med("need"), stat(0.06)],
  ["parts", "Sec. IV A", "False EDM of that misalignment", "4 nrad/s", 4, "nrad/s", med("D10"), stat(0.12)],
  ["bend", "Fig. 3(d)", "Antisymmetric: true distance from the centers", "14 μm", 14, "μm", med("true_a"), stat(0.06)],
  ["bend", "Fig. 3(d)", "Symmetric: true distance from the centers", "15 μm", 15, "μm", med("true_s"), stat(0.06)],
  ["bend", "Fig. 3(d), Eq. (7)", "Error of Eq. (7), antisymmetric", "equally well (a few %)", 0, "%", med("err_a"), max(5)],
  ["bend", "Fig. 3(d), Eq. (7)", "Error of Eq. (7), symmetric", "equally well (a few %)", 0, "%", med("err_s"), max(5)],
  ["svd", "Sec. III A, Fig. 2", "Share of the symmetric component in the weaker half of the patterns", "mostly symmetric", 0.8, "", one("meanLow"), rough(1.25)],

  ["correctors", "Sec. IV B", "With magnetic correctors in the deflectors: remaining false EDM", "5 nrad/s", 5, "nrad/s", med("mag"), stat(0.14)],
  ["correctors", "Sec. IV B", "Separation that remains with them", "zero", 0, "μm", med("magSep"), max(0.05)],
  ["correctors", "Sec. IV B", "Constant separation that remains with electrostatic correctors", "about 17 μm", 17, "μm", med("elSep"), stat(0.12)],
  ["correctors", "Sec. IV B", "With electrostatic correctors: remaining false EDM", "1.1 nrad/s", 1.1, "nrad/s", med("el"), stat()],

  ["deflectors", "Sec. IV C, Table IV", "Displacement of both beams by the deflector errors", "about 2 mm", 2, "mm", med("path0"), stat(0.05)],
  ["deflectors", "Fig. 4", "False EDM with deflector errors, no correction", "64 000 nrad/s", 64000, "nrad/s", med("D"), stat()],
  ["deflectors", "Fig. 4", "After the correction with one beam", "1.3 × 10⁶ nrad/s", 1.3e6, "nrad/s", med("one"), stat()],
  ["deflectors", "Sec. III C", "One-beam correction increases the false EDM by a factor of", "20", 20, "times", ratio("one", "D"), stat()],
  ["deflectors", "Fig. 4", "After the difference is corrected", "2.6 nrad/s", 2.6, "nrad/s", med("D1"), stat()],
  ["deflectors", "Fig. 4", "After the difference and the sum are corrected", "0.3 nrad/s", 0.31, "nrad/s", med("D2"), stat()],
  ["deflectors", "Sec. IV C", "Rings below the target after both corrections", "about 95%", 95, "%", below("D2"), stat(0.015)],
  ["deflectors", "Sec. V", "The same in the average of the two polarities (largest)", "cancels", 0, "nrad/s", largest("pol"), max(0.01)],
  ["deflectors", "Table IV", "Beam displacement, difference corrected", "2.6 mm", 2.6, "mm", med("path1"), stat(0.05)],
  ["deflectors", "Table IV", "Beam displacement, difference and sum corrected", "0.07 mm", 0.07, "mm", med("path2"), stat(0.05)],
  ["deflectors", "Table IV", "Field of the dipole coils, difference corrected", "0.56 mT", 0.56, "mT", med("wind1"), stat(0.05)],
  ["deflectors", "Table IV", "Field of the dipole coils, difference and sum corrected", "0.015 mT", 0.015, "mT", med("wind2"), stat(0.05)],
  ["deflectors", "Table IV", "False EDM in a run, difference corrected", "36 nrad/s", 36, "nrad/s", med("run1"), stat()],
  ["deflectors", "Table IV", "False EDM in a run, difference and sum corrected", "4.2 nrad/s", 4.2, "nrad/s", med("run2"), stat()],
  ["day", "Sec. V", "Average over one day of runs", "0.6 nrad/s rms", 0.6, "nrad/s", med("day"), stat(0.1)],

  ["stray", "Sec. V", "1 nT in all directions: false EDM after both corrections, average of the polarities", "12 nrad/s", 12, "nrad/s", med("D2"), stat()],
  ["stray", "Sec. V", "Decrease of the false EDM by the second correction", "a factor of 40", 40, "times", ratio("D1", "D2"), stat(0.12)],
  ["stray", "Sec. V", "Shift of the magnetic centers that the method finds", "0.1 μm", 0.1, "μm", med("shift"), stat(0.05)],
  ["average", "Sec. II A", "Average deflector roll: spin rotation of one beam", "within a fraction of a second", 45, "rad/s", med("rollS"), rough(1.1)],
  ["average", "Sec. II A", "Average field error: relative change of the momentum", "only the beam energy", 5e-6, "", med("epsP"), rough(1.1)]
].map(([exp, where, text, paper, value, unit, how, rule], i, all) => ({ id: rowId(all, i), exp, where, text, paper, value, unit, how, rule }));

// value, 95% range (bootstrap over the rings) and verdict
function evaluate(row, R) {
  const value = row.how(R), out = { value, rings: R.length }, t = row.rule, v = row.value;
  if (t.type === "exact") out.ok = Math.abs(value - v) <= t.tol;
  else if (t.type === "max") out.ok = Math.abs(value) <= t.lim;
  else if (t.type === "rough") out.ok = value > v/t.f && value < v*t.f;
  else {
    const rnd = makeRandom(77, R.length), n = R.length, b = []; const u = () => { const x = rnd(); return Math.floor(Math.abs(x)*1e6) % n; };
    if (n < 8) { out.few = true; return out; }
    for (let k = 0; k < 400; k++) b.push(row.how(Array.from({ length: n }, () => R[u()])));
    b.sort((x, y) => x - y); out.lo = b[10]; out.hi = b[389];
    // a percentage of n rings scatters like sqrt(p(1-p)/n), also when all n rings happen to pass
    const own = row.unit === "%" ? Math.sqrt((100 - v)/v/n) : (out.hi - out.lo)/3.92/Math.abs(value); out.ok = Math.abs(Math.log(value/v)) <= 3*Math.hypot(own, t.tol);
  }
  return out;
}

// ---------------------------------------------------------------- checks by hand: a formula from a textbook against the tracking
const HBAR = 1.054571817e-34, QE = 1.602176634e-19;
const zeros = p => new Array(2*p.nc).fill(0);
const plain = (p, h = {}) => new Machine(geometry(p), h, 0, null);
const HAND = [
  { id: "h1", title: "Electric field that keeps the beam on the circle", formula: "E₀ = γβ² mc² / (eR)", unit: "MV/m",
    text: "The electric force supplies the centripetal force. On the tracking side, the field is varied until the closed orbit at the magic momentum passes through the middle of the deflectors.",
    hand: p => GAM0*BET0*BET0*MC2/p.R0/1e6, sim: p => { const x = e => { const H = makeRing({ ...geometry(p), eps: zeros(p).fill(e) }); return closedOrbit(H, 1, 0, newtonMatrix(H, 1)).q[0]; }, a = x(-1e-6), b = x(1e-6); return GAM0*BET0*BET0*MC2/p.R0/1e6*(1 - 1e-6*(a + b)/(b - a)); } },
  { id: "h2", title: "Precession rate of a genuine EDM", formula: "f = (2d E₀/ħ) · 2πR/C,  d = η eħ/(4mc)", unit: "nrad/s",
    text: "The spin turns about the electric field only inside the deflectors, which cover the fraction 2πR/C of the ring. With η = 1.88 × 10⁻¹⁵, d is 0.99 × 10⁻²⁹ e·cm.",
    hand: p => { const E0 = GAM0*BET0*BET0*MC2/p.R0, d = ETA_EDM*QE*HBAR*C_LIGHT/(4*MC2*QE), part = 2*Math.PI*p.R0/circumference(makeRing(geometry(p))); return 2*d*E0/HBAR*part*1e9; }, sim: p => plain(p).measure([zeros(p), zeros(p)], 1, ETA_EDM).cw.f },
  { id: "h3", title: "Vertical tune of the FODO ring", formula: "sin(μ/2) = ℓK/2,  Q = N μ/2π", unit: "", near: 0.02,
    text: "Thin-lens formula for a cell with two quadrupoles at a distance ℓ. The deflectors do not focus vertically. The quadrupoles are 0.4 m long, so the formula is good to about 1%.",
    hand: p => p.nc*2*Math.asin(spacing(p)*p.g*p.Lq/(U0*BMC)/2)/(2*Math.PI), sim: p => optics(makeRing(geometry(p)), 1).Q.y },
  { id: "h4", title: "Closed orbit of one misaligned quadrupole", formula: "y = Kδ β/(2 tan πQ)", unit: "μm", near: 0.03,
    text: "Quadrupole 0 is moved up by 10 μm. The kick is Kδ = gLδ/(Bρ), and the standard closed-orbit formula gives the vertical orbit at the same quadrupole. β and Q come from the tracking of a single particle.",
    hand: p => { const o = optics(makeRing(geometry(p)), 1), k = o.type.findIndex(t => t === "QF"), b = o.beta.y[k + 2], K = p.g*p.Lq/(U0*BMC); return K*10*b/(2*Math.tan(Math.PI*o.Q.y)); }, sim: p => { const y = zeros(p); y[0] = 1e-5; return plain(p).measure([zeros(p), y]).y[1][1][0]*1e6; } },
  { id: "h5", title: "Bend of the separation at a quadrupole, Eq. (7)", formula: "s(j−1) − 2s(j) + s(j+1) = 2ℓK d(j)", unit: "μm", near: 0.03,
    text: "The same ring with only quadrupole 0 moved up by 10 μm. The left side is read from the three neighboring BPMs; the right side uses the distance of the beams from the magnetic center.",
    hand: p => { const y = zeros(p); y[0] = 1e-5; const m = plain(p).measure([zeros(p), y]); return Math.abs(2*spacing(p)*p.g*p.Lq/(U0*BMC)*((m.y[1][1][0] + m.y[-1][1][0])/2 - 1e-5))*1e6; }, sim: p => { const y = zeros(p), n = 2*p.nc; y[0] = 1e-5; const m = plain(p).measure([zeros(p), y]), s = sub(m.y[1][1], m.y[-1][1]); return Math.abs(s[n - 1] - 2*s[0] + s[1])*1e6; } },
  { id: "h6", title: "Separation where no quadrupole is misaligned", formula: "s(j−1) − 2s(j) + s(j+1) = 2ℓK · (path at j)", unit: "μm", near: 0.03,
    text: "At quadrupole 10, which is not moved, the same relation must hold with the distance measured from its own center at zero.",
    hand: p => { const y = zeros(p); y[0] = 1e-5; const m = plain(p).measure([zeros(p), y]); return Math.abs(2*spacing(p)*p.g*p.Lq/(U0*BMC)*(m.y[1][1][10] + m.y[-1][1][10])/2)*1e6; }, sim: p => { const y = zeros(p); y[0] = 1e-5; const m = plain(p).measure([zeros(p), y]), s = sub(m.y[1][1], m.y[-1][1]); return Math.abs(s[9] - 2*s[10] + s[11])*1e6; } },
  { id: "h7", title: "Average roll of the deflectors", formula: "f = aγ φ · 2π/T", unit: "rad/s", near: 0.01,
    text: "All deflectors are rolled by φ = 14 μrad. The vertical electric force is balanced by the magnetic field of the quadrupoles, and in this field the spin turns aγ times more than the momentum would.",
    hand: p => A_P*GAM0*14e-6*2*Math.PI/(circumference(makeRing(geometry(p)))/BET0/C_LIGHT), sim: p => Math.abs(plain(p, { roll: zeros(p).fill(14e-6) }).measure([zeros(p), zeros(p)]).cw.f)*1e-9 },
  { id: "h8", title: "Twice the misalignment", formula: "D ∝ σ²  →  D(20 μm)/D(10 μm) = 4", unit: "",
    text: "The false EDM is the product of a horizontal and a vertical misalignment, so it grows quadratically.",
    hand: () => 4, sim: p => { const { q, M } = drawRing({ ...p, gradErr: 0, quadRoll: 0, pattern: "independent", misalign: 10 }, 11); return M.D(q.map(d => d.map(x => 2*x)))/M.D(q); } },
  { id: "h9", title: "Only one plane misaligned", formula: "D = 0", unit: "nrad/s", zero: 0.01,
    text: "A geometric phase needs rotations about two different axes. With only horizontal misalignments of 10 μm rms there is no false EDM.",
    hand: () => 0, sim: p => { const { q, M } = drawRing({ ...p, gradErr: 0, quadRoll: 0, pattern: "independent", misalign: 10 }, 11); return M.D([q[0], zeros(p)]); } },
  { id: "h10", title: "Reversed quadrupole polarity", formula: "D(−g)/D(+g) = −1", unit: "",
    text: "With reversed gradients the CW beam sees the ring of the CCW beam, so the false EDM changes its sign. A genuine EDM does not.",
    hand: () => -1, sim: p => { const { q, M } = drawRing({ ...p, gradErr: 0, quadRoll: 0, pattern: "independent", misalign: 10 }, 11); return M.D(q, -1)/M.D(q); } },
  { id: "h11", title: "Ground motion between neighboring quadrupoles", formula: "√(A T ℓ)", unit: "μm", near: 0.05,
    text: "Sec. V: 0.4 μm in a run of about 1000 s. The tracking side is the rms difference of neighbors in 400 simulated runs without correction.",
    hand: p => Math.sqrt(p.atl*1000*spacing(p)), sim: p => { const r = makeRandom(5, 5), a = []; for (let k = 0; k < 400; k++) { let z = new Array(2*p.nc).fill(0); for (let t = 0; t < 1000; t += 50) z = add(z, groundStep(p, 50, r)); z.forEach((x, j) => a.push(x - z.at(j - 1))); } return rms(a)*1e6; } },
  { id: "h12", title: "Time to reach the BPM noise of 14 nm", formula: "t = (0.1 μm/√Hz ÷ 14 nm)²", unit: "s", handOnly: true,
    text: "Sec. II A: one minute of averaging. Pure arithmetic; there is nothing to track.", hand: () => (100/14)**2 }
];
// Only the geometry of the ring is taken from the playground; all random errors are off.
// Eq. (7) step by step, vertical plane, ideal deflectors: every quadrupole of one ring
function bendTable(own, seed, pattern) {
  const p = { ...DEFAULTS, ...geometry(own), pattern, gradErr: 0, quadRoll: 0, bpmNoise: 0 }, { q, M } = drawRing(p, seed), n = 2*p.nc, v = [new Array(n).fill(0), q[1]], m = M.measure(v), u = 1e6;
  const cw = m.y[1][1].map(x => x*u), ccw = m.y[-1][1].map(x => x*u), s = sub(cw, ccw), k = 2*spacing(p)*p.g*p.Lq/(U0*BMC);
  return cw.map((_, j) => { const before = s[(j + n - 1) % n], after = s[(j + 1) % n], bend = before - 2*s[j] + after, f = j % 2 ? k : -k; return { j, cw: cw[j], ccw: ccw[j], center: q[1][j]*u, before, s: s[j], after, bend, f, found: bend/f, true: (cw[j] + ccw[j])/2 - q[1][j]*u }; });   // vertical plane: the QF defocuses the CCW beam, K < 0
}
const handResult = (h, own) => { const p = { ...DEFAULTS, ...geometry(own) }, a = h.hand(p); if (h.handOnly) return { hand: a }; const b = h.sim(p), tol = h.near ?? 0.003; return { hand: a, sim: b, ok: h.zero ? Math.abs(b) < h.zero : Math.abs(b - a) <= tol*Math.abs(a) }; };

if (typeof module !== "undefined") module.exports = { ROWS, evaluate, HAND, handResult, median };
