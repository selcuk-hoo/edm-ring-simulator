// experiments.js: random errors, and one calculation for every simulated number of the paper.
// Written with the help of the AI tool Claude (Anthropic), 2026-12-25.
"use strict";
if (typeof module !== "undefined") Object.assign(globalThis, require("./engine.js"));

// ---------------------------------------------------------------- parameters (units as shown in the interface)
const DEFAULTS = {
  nc: 24, R0: 95.49, Lq: 0.4, Ld: 1.88, g: 0.21, stepsDefl: 24, stepsQuad: 8,
  misalign: 10, pattern: "independent", manual: "", gradErr: 0.2, quadRoll: 0.2,          // um, -, -, %, mrad
  bpmOffset: 100, bpmNoise: 14, beamDiff: 0,                                             // um, nm, nm
  deflField: 0, deflRoll: 0, Bx: 0, By: 0, Bs: 0,                                        // 1e-4, mrad, nT
  edm: 0, polarity: 1, cut: 0.03, steps: 5, rounds: 3,                                   // 1e-29 e cm
  atl: 1e-5, runLength: 1020, interval: 60                                               // um^2/(s m), s, s
};
const geometry = p => ({ nc: p.nc, R0: p.R0, Lq: p.Lq, Ld: p.Ld, g: p.g, stepsDefl: p.stepsDefl, stepsQuad: p.stepsQuad });
const spacing = p => circumference(makeRing(geometry(p)))/(2*p.nc);
// symmetric part: QF and QD of a cell move together; antisymmetric part: in opposite directions
const symmetric = d => d.map((_, j) => (d[j & ~1] + d[j | 1])/2);
const antisymmetric = d => sub(d, symmetric(d));
const scaleTo = (d, r) => { const s = rms(d); return d.map(v => s ? v*r/s : 0); };
function parseManual(text, nq) {                      // lines "quadrupole dx dy" in um
  const q = [new Array(nq).fill(0), new Array(nq).fill(0)];
  for (const line of String(text).split(/[\n;]/)) { const w = line.trim().split(/[\s,]+/).map(Number); if (w.length >= 2 && w[0] >= 0 && w[0] < nq) { q[0][w[0]] = (w[1] || 0)*1e-6; q[1][w[0]] = (w[2] || 0)*1e-6; } }
  return q;
}
// One ring: all random errors of one ring number. The numbers are drawn in the same order as in the Python code of the paper (Machine in ring.py), so equal ring numbers are equal rings.
// Returns the machine and the misalignments q = [horizontal, vertical] in m.
function drawRing(p, seed) {
  const nq = 2*p.nc, from = r => ({ list: s => Array.from({ length: nq }, () => { const x = r(); return s*x; }), pairs: s => { const o = [[], []]; for (let j = 0; j < nq; j++) for (const i of [0, 1]) { const x = r(); o[i].push(s*x); } return o; } });
  const { list, pairs } = from(makeRandom(90, seed)), walk = () => { const w = demean(list(1)); let t = 0; return demean(w.map(x => t += x)); }, m = p.misalign*1e-6; let q;
  if (p.pattern === "correlated") q = [walk(), walk()].map(d => scaleTo(d, m));          // error between two magnets grows with the square root of their distance
  else {
    q = pairs(1);
    if (p.pattern === "symmetric") q = q.map(d => scaleTo(symmetric(d), m));
    else if (p.pattern === "antisymmetric") q = q.map(d => scaleTo(antisymmetric(d), m));
    else if (p.pattern === "manual") q = parseManual(p.manual, nq);
    else q = q.map(d => d.map(x => x*m));
  }
  const h = { dG: list(p.gradErr*1e-2), qr: list(p.quadRoll*1e-3), eps: demean(list(p.deflField*1e-4)), roll: demean(list(p.deflRoll*1e-3)), bpm: pairs(p.bpmOffset*1e-6), beamDiff: from(makeRandom(94, seed)).pairs(p.beamDiff*1e-9) };
  const s = from(makeRandom(92, seed)); h.bx = s.list(p.Bx*1e-9); h.by = s.list(p.By*1e-9); h.bs = demean(from(makeRandom(93, seed)).list(p.Bs*1e-9));
  return { q, M: new Machine(geometry(p), h, p.bpmNoise*1e-9, makeRandom(91, seed)) };
}
const quiet = (M, fn) => { const s = M.sn; M.sn = 0; const v = fn(); M.sn = s; return v; };
const deflSize = p => { const a = p.deflField*1e-4, b = p.deflRoll*1e-3; return [Math.max(a, b/10, 1e-7), Math.max(b, a/10, 1e-7)]; };   // expected size of the field error and of the roll; never zero, because stray fields displace the beams as well
const windings = (M, v, q, g) => rms2(...[0, 1].map(i => sub(v[i], q[i])))*g*1e3;        // [mT]

// ATL law: motion of the quadrupoles in the time dt [s], in m. The relative motion of two quadrupoles grows with the square root of their distance.
function groundStep(p, dt, rnd) { const a = Math.sqrt(p.atl*dt*spacing(p))*1e-6, w = demean(Array.from({ length: 2*p.nc }, () => a*rnd())); let t = 0; return demean(w.map(x => t += x)); }
// Ground motion during a run, corrected every 'interval' with the average reading of the previous interval.
// Returns the remaining misalignment averaged over the run; D is then evaluated with it.
// This leaves out the variation of D within the run that is quadratic in these small shifts: 0.01 nrad/s, against several nrad/s for the linear part.
function groundMotion(p, K, rnd, runs = 1) {
  const nq = 2*p.nc, dt = p.interval/12, n = Math.max(1, Math.round(p.runLength/p.interval)), out = [];
  const A = [0, 1].map(i => K.R[i][1].map((r, q) => r.map((v, j) => v - K.R[i][-1][q][j]))), z = [0, 1].map(() => new Array(nq).fill(0)), c = [0, 1].map(() => new Array(nq).fill(0));
  for (let r = 0; r < runs; r++) {
    const sum = [0, 1].map(() => new Array(nq).fill(0));
    for (let k = 0; k < n; k++) for (const i of [0, 1]) {
      const e = new Array(nq).fill(0);
      for (let s = 0; s < 12; s++) { const step = groundStep(p, dt, rnd); for (let j = 0; j < nq; j++) { z[i][j] += step[j]; e[j] += (z[i][j] - c[i][j])/12; } }
      for (let j = 0; j < nq; j++) sum[i][j] += e[j]/n;
      const read = mul(A[i], e).map(x => x + p.bpmNoise*1e-9*Math.SQRT2*rnd()); mul(K.diff[i], read).forEach((x, j) => { c[i][j] += x; });
    }
    out.push(sum);
  }
  return out;
}
const shifted = (v, d) => v.map((x, i) => add(x, d[i]));

// ---------------------------------------------------------------- calculations: run(p, seed) -> numbers of one ring
const PAPER = { deflField: 1, deflRoll: 0.1 };        // Table II: 1e-4 and 0.1 mrad
const EXPERIMENTS = {
  ring: { title: "The ring", rings: 1, set: {}, run(p) {
    const H = makeRing(geometry(p)), C = circumference(H), o = optics(H, -1), a = 1 + A_P*GAM0;
    const free = makeRing({ ...geometry(p), g: 0 }), cell = [0, 2].map(j => { const q = [0, 0, 0, 0]; q[j] = 1e-6; const [v, g] = startAt(q, 0, 1); oneTurn(free, 1, g, v, null, 4); return v[j]/1e-6; });
    return { C, T: C/BET0/C_LIGHT*1e6, Lb: Math.PI*p.R0/p.nc, pc: U0*MC2*1e-9, E0: BET0*BET0*GAM0*MC2/p.R0*1e-6, Qx: o.Q.x, Qy: o.Q.y, bx: Math.max(...o.beta.x), by: Math.max(...o.beta.y), l: C/(2*p.nc), K: p.g*p.Lq/(U0*BMC), two: cell[0] + cell[1], a };
  } },
  benchmark: { title: "Benchmarks of the code", rings: 4, set: { gradErr: 0, quadRoll: 0, bpmNoise: 0 }, run(p, seed) {
    const { q, M } = drawRing(p, seed), z = q.map(d => d.map(() => 0)), D = q.map(d => d), k = f => q.map(d => d.map(x => x*f)), e = M.measure(z, 1, ETA_EDM), d1 = M.D(k(0.25)), d4 = M.D(q);
    const fine = new Machine({ ...geometry(p), stepsDefl: 2*p.stepsDefl, stepsQuad: 2*p.stepsQuad }, { ...M.h }, 0, null), v = M.correctDifference(q, 1, 5);
    return { zero: M.D(z), edmCW: e.cw.f, edmCCW: e.ccw.f, onlyX: M.D([q[0], z[1]]), onlyY: M.D([z[0], q[1]]), power: Math.log(Math.abs(d4/d1))/Math.log(4), step: fine.D(D) - d4, common: M.D([v[0].map(x => x + 1e-5), v[1].map(x => x + 1e-5)]) - M.D(v), D: d4 };
  } },
  misaligned: { title: "Misaligned quadrupoles, ideal deflectors", rings: 100, set: {}, run(p, seed) {
    const { q, M } = drawRing(p, seed), part = f => { const v = q.map(f), m = M.measure(v); return [rms(m.y[-1][0])*1e6, rms(m.y[-1][1])*1e6, m.D]; }, w = part(x => x), s = part(symmetric), a = part(antisymmetric), v = M.correctDifference(q);
    return { wx: w[0], wy: w[1], D: w[2], sx: s[0], sy: s[1], Ds: s[2], ax: a[0], ay: a[1], Da: a[2], one: M.D(M.correctOneBeam(q, p.cut)), two: M.D(v), dist: M.centerDistance(v)*1e6, edm: M.D(v, 1, ETA_EDM) - M.D(v), sep: separationSize(M, q) };
  } },
  correlated: { title: "Correlated misalignments, ideal deflectors", rings: 100, set: { pattern: "correlated" }, run(p, seed) {
    const { q, M } = drawRing(p, seed), i = drawRing({ ...p, pattern: "independent" }, seed), nb = d => rms(d.map((x, j) => x - d[(j + 1) % d.length]));
    const v = M.correctDifference(q);                                                      // before the one-beam correction, so that the BPM noise is drawn in the same order as in run_paper.py
    return { near: rms([nb(q[0]), nb(q[1])])*1e6, D: M.D(q), one: M.D(M.correctOneBeam(q, p.cut)), two: M.D(v), sep: separationSize(M, q), sepInd: separationSize(i.M, i.q), DInd: i.M.D(i.q) };
  } },
  parts: { title: "Purely symmetric or antisymmetric misalignment", rings: 100, set: { gradErr: 0, quadRoll: 0, bpmNoise: 0, bpmOffset: 0 }, run(p, seed) {
    const { q, M } = drawRing(p, seed), f = part => { const v = q.map(d => scaleTo(part(d), p.misalign*1e-6)), m = M.measure(v), s = [0, 1].map(i => rms(sub(m.y[1][i], m.y[-1][i]))*1e6); return { v, D: m.D, sx: s[0], sy: s[1], sep: rms(s) }; }, s = f(symmetric), a = f(antisymmetric);
    return { ax: a.sx, ay: a.sy, sx: s.sx, sy: s.sy, need: p.misalign*10/s.sep, D10: s.D*(10/s.sep)**2 };
  } },
  bend: { title: "Distance from three neighboring BPMs, Eq. (7)", rings: 50, set: { gradErr: 0, quadRoll: 0, bpmNoise: 0 }, run(p, seed) {
    const { q, M } = drawRing(p, seed), n = 2*p.nc, K = p.g*p.Lq/(U0*BMC), l = spacing(p), out = {};
    for (const [name, part] of [["s", symmetric], ["a", antisymmetric]]) {
      const v = [new Array(n).fill(0), scaleTo(part(q[1]), p.misalign*1e-6)], m = M.measure(v), s = sub(m.y[1][1], m.y[-1][1]), mid = m.y[1][1].map((x, j) => (x + m.y[-1][1][j])/2 - v[1][j]);
      const est = s.map((_, j) => (s[(j + n - 1) % n] - 2*s[j] + s[(j + 1) % n])/(2*l*K*(j % 2 ? 1 : -1)));                        // vertical plane: the QF defocuses the CCW beam
      out["true_" + name] = rms(mid)*1e6; out["err_" + name] = rms(sub(est, mid))/rms(mid)*100;
    }
    return out;
  } },
  svd: { title: "Response matrix of one beam (Fig. 2)", rings: 1, set: {}, run(p) {
    const K = responses(geometry(p)), out = { s: [], share: [] };
    for (const i of [0, 1]) { const d = svd(K.R[i][-1]); out.s.push(d.s.map(x => x/d.s[0])); out.share.push(d.V.map(v => rms(symmetric(Array.from(v)))**2/rms(v)**2)); }
    const n = p.nc; out.least = Math.min(...out.share.flatMap(a => a.slice(-n))); out.meanLow = mean(out.share.flatMap(a => a.slice(-n))); out.meanHigh = mean(out.share.flatMap(a => a.slice(0, n))); return out;
  } },
  correctors: { title: "Separate correctors in the deflectors", rings: 50, set: {}, run(p, seed) {
    const o = {}; for (const [kind, names] of [["mag", ["by", "bx"]], ["el", ["eps", "roll"]]]) {
      const { q, M } = drawRing(p, seed), P = correctorMatrix(p, kind, names);
      for (let n = 0; n < 4; n++) { const s = M.separation(q); for (const i of [0, 1]) M.h[names[i]] = sub(M.h[names[i]], mul(P[i], s[i])); M.refresh(); }
      o[kind] = M.D(q); o[kind + "Sep"] = separationSize(M, q); o[kind + "Dist"] = M.centerDistance(q)*1e6;
    }
    return o;
  } },
  deflectors: { title: "Deflector errors added", rings: 100, set: PAPER, run(p, seed) {
    const { q, M } = drawRing(p, seed), m0 = M.measure(q), D0 = m0.D, y0 = m0.y, noise = M.sn;
    M.correctDifference(q); const v1 = M.correctOneBeam(q, p.cut); M.sn = 0;              // the one-beam correction includes the BPM noise, drawn in the same order as in run_paper.py
    const y1 = M.measure(v1), a = M.correctDifference(q, 1, p.steps), move = groundMotion(p, M.K, makeRandom(seed, 3))[0];
    const o = { D: D0, S: m0.cw.f, path0: rms2(...M.commonPath(q))*1e3, one: y1.D, other: rms2(...y1.y[1])/rms2(...y0[1]) };
    const state = (key, v) => { const D = M.D(v); o["D" + key] = D; o["path" + key] = rms2(...M.commonPath(v))*1e3; o["wind" + key] = windings(M, v, q, p.g); o["run" + key] = M.D(shifted(v, move)) - D; };
    state("1", a); M.correctSum(q, deflSize(p), 1e-4, p.rounds); const b = M.correctDifference(q, 1, p.steps); state("2", b);
    o.pol = (o.D2 + M.D(M.correctDifference(q, -1, p.steps), -1))/2; M.sn = noise; return o;
  } },
  day: { title: "Average over one day of runs", rings: 16, set: PAPER, run(p, seed) {
    const { q, M } = drawRing(p, seed); M.sn = 0; M.correctSum(q, deflSize(p), 1e-4, p.rounds); const v = M.correctDifference(q, 1, p.steps), D0 = M.D(v), h = 1e-7, w = [0, 1].map(i => v[i].map((_, j) => { const u = [v[0].slice(), v[1].slice()]; u[i][j] += h; return (M.D(u) - D0)/h; }));
    const perDay = Math.round(86400/p.runLength), days = 4, r = groundMotion(p, M.K, makeRandom(seed, 4), perDay*days).map(d => [0, 1].reduce((t, i) => t + d[i].reduce((s, x, j) => s + x*w[i][j], 0), 0));
    const day = Array.from({ length: days }, (_, k) => mean(r.slice(k*perDay, (k + 1)*perDay))); return { run: rms(r), day: rms(day), perDay };
  } },
  stray: { title: "Stray magnetic fields of 1 nT in the deflectors", rings: 50, set: { ...PAPER, Bx: 1, By: 1, Bs: 1 }, run(p, seed) {
    const { q, M } = drawRing(p, seed); M.sn = 0; const both = () => (M.D(M.correctDifference(q, 1, p.steps)) + M.D(M.correctDifference(q, -1, p.steps), -1))/2, D1 = both(); M.correctSum(q, deflSize(p), 1e-4, p.rounds); const D2 = both();
    const find = B => { const r = drawRing({ ...p, deflField: 0, deflRoll: 0, Bx: B*p.Bx, By: B*p.By, Bs: B*p.Bs }, seed); r.M.sn = 0; return r.M.correctDifference(r.q, 1, 5); }, a = find(0), b = find(1);
    return { D1, D2, shift: rms2(...[0, 1].map(i => demean(sub(b[i], a[i]))))*1e6 };
  } },
  oscillation: { title: "Particles oscillating around the closed orbit", rings: 12, set: PAPER, run(p, seed) {
    const { q, M } = drawRing(p, seed), out = {}; M.sn = 0;
    for (const pol of [1, -1]) { const v = M.correctDifference(q, pol, p.steps), H = M.ring(v, pol); let t = M.D(v, pol);
      for (const [i, em] of [[0, 0.214e-6], [1, 0.250e-6]]) for (const ph of [0.4, 0.4 + Math.PI]) t += (oscillation(H, 1, M.newton(pol, 1), i, em, ph) - oscillation(H, -1, M.newton(pol, -1), i, em, ph))/4;
      out[pol > 0 ? "plus" : "minus"] = t; }
    out.average = (out.plus + out.minus)/2; return out;
  } },
  average: { title: "Average deflector error of the ring", rings: 4, set: PAPER, run(p, seed) {
    const { q, M } = drawRing(p, seed); M.sn = 0; const x = 1e-4/Math.sqrt(2*p.nc), a = M.measure(M.correctDifference(q, 1, 5)), o = {};
    for (const key of ["roll", "eps"]) { const keep = M.h[key]; M.h[key] = keep.map(v => v + x); M.refresh(); const b = M.measure(M.correctDifference(q, 1, 5)); o[key + "S"] = Math.abs(b.cw.f)*1e-9; o[key + "P"] = Math.abs(b.cw.delta - a.cw.delta); M.h[key] = keep; M.refresh(); }
    return o;
  } }
};
function separationSize(M, v) { const { y } = M.measure(v); return rms2(...[0, 1].map(i => sub(y[1][i], y[-1][i])))*1e6; }
const _corr = new Map();
function correctorMatrix(p, kind, names) {            // separation caused by a corrector in one deflector, inverted
  const key = kind + JSON.stringify(geometry(p)); if (_corr.has(key)) return _corr.get(key);
  const nq = 2*p.nc, h = 1e-8, P = names.map((name, i) => {
    const A = Array.from({ length: nq }, () => new Float64Array(nq));
    for (const j of [0, 1]) { const e = new Array(nq).fill(0); e[j] = h; const M = new Machine(geometry(p), { [name]: e }, 0, null), z = new Array(nq).fill(0), { y } = M.measure([z, z]), s = sub(y[1][i], y[-1][i]); for (let q = 0; q < nq; q++) for (let k = 0; k < p.nc; k++) A[(q + 2*k) % nq][j + 2*k] = s[q]/h; }
    return pseudoInverse(A, 1e-6);   // only the pattern that causes no separation is left out
  }); _corr.set(key, P); return P;
}

// ---------------------------------------------------------------- playground: one ring, corrections one after the other
// The BPM noise is left out of the corrections here, as in Fig. 4 of the paper; it enters the random part of a run (Table IV).
const OPTIONS = { oneBeam: true, difference: true, sum: true, otherPolarity: true, run: true, oscillation: false };
function playground(p, seed, o = OPTIONS, detail = false) {
  const { q, M } = drawRing(p, seed), eta = p.edm*ETA_EDM, pol = p.polarity, stages = []; M.sn = 0;
  const put = (id, v, full = true) => { const m = M.measure(v, pol, eta), mid = [0, 1].map(i => m.y[1][i].map((x, j) => (x + m.y[-1][i][j])/2));
    const s = { id, D: m.D, fCW: m.cw.f, fCCW: m.ccw.f, path: rms2(...mid)*1e6, sep: rms2(...[0, 1].map(i => sub(m.y[1][i], m.y[-1][i])))*1e6, dist: rms2(...[0, 1].map(i => sub(mid[i], v[i])))*1e6, wind: windings(M, v, q, p.g) };
    if (detail) { s.cw = m.y[1].map(d => d.map(x => x*1e6)); s.ccw = m.y[-1].map(d => d.map(x => x*1e6)); s.centers = v.map(d => d.map(x => x*1e6)); } stages.push(s); return s; };
  const extras = (s, v) => {
    if (o.otherPolarity) { const w = M.correctDifference(q, -pol, p.steps); s.Dother = M.D(w, -pol, eta); s.Dmean = (s.D + s.Dother)/2; }
    if (o.run) s.run = M.D(shifted(v, groundMotion(p, M.K, makeRandom(seed, 3))[0]), pol, eta) - s.D;
    if (o.oscillation) { const H = M.ring(v, pol); let t = 0; for (const [i, em] of [[0, 0.214e-6], [1, 0.250e-6]]) for (const ph of [0.4, 0.4 + Math.PI]) t += (oscillation(H, 1, M.newton(pol, 1), i, em, ph) - oscillation(H, -1, M.newton(pol, -1), i, em, ph))/4; s.osc = t; } };
  put("none", q);
  if (o.oneBeam && pol > 0) put("oneBeam", M.correctOneBeam(q, p.cut));
  if (o.difference) { const v = M.correctDifference(q, pol, p.steps); extras(put("difference", v), v); }
  if (o.sum) { M.correctSum(q, deflSize(p), Math.max(p.bpmOffset, 1e-3)*1e-6, p.rounds); const v = M.correctDifference(q, pol, p.steps); extras(put("sum", v), v); }
  return { seed, stages };
}

if (typeof module !== "undefined") module.exports = { DEFAULTS, EXPERIMENTS, PAPER, OPTIONS, geometry, spacing, drawRing, playground, symmetric, antisymmetric, groundStep, groundMotion };
