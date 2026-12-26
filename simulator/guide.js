// guide.js: the calculations behind the first screen, "Check the paper". The screen itself is in guide_ui.js.
// Written with the help of the AI tool Claude (Anthropic), 2026-12-26.
"use strict";
if (typeof module !== "undefined") Object.assign(globalThis, require("./experiments.js"));

const ALL_ERRORS = { ...DEFAULTS, deflField: 1, deflRoll: 0.1 };                        // Table II of the paper, all errors
const CASES = [DEFAULTS, { ...DEFAULTS, pattern: "correlated" }, ALL_ERRORS];           // the first three rows of Fig. 4
// Each calculation gets only the seed (and, in step 4, one quadrupole that the user moves). It cannot see the stored results.
const TURNS = 225;                                                                      // about 1 ms
const move = (q, p) => { if (p.quad >= 0) q[1][p.quad] += p.up*1e-6; }, micro = a => Array.from(a, x => x*1e6);
// Slope of a straight line through the points (x, y), by least squares
function fitSlope(x, y) { const mx = mean(x), my = mean(y); let a = 0, b = 0; x.forEach((v, i) => { a += (v - mx)*(y[i] - my); b += (v - mx)**2; }); return a/b; }
const GUIDE = {
  // Steps 1 and 2: false EDM of a ring without correction, from one turn. kind 0: errors of the quadrupoles only; kind 2: deflector errors added
  uncorrected({ ring, kind = 0 }) { const { q, M } = drawRing(CASES[kind], ring); return { D: M.D(q) }; },
  // Step 1: the same ring, but the spin is followed for many turns, and its vertical component is recorded after every turn
  spin({ ring, turns = TURNS, kind = 0 }) {
    const { q, M } = drawRing(CASES[kind], ring), H = M.ring(q), out = { x: micro(q[0]), y: micro(q[1]), field: M.h.eps.map(v => v*1e4), roll: M.h.roll.map(v => v*1e4), turn: [], fit: [], t: [], spin: [] };
    for (const dir of [1, -1]) {
      const r = frozenSpin(H, dir, M.newton(1, dir)), [v, gam] = startAt(r.q, r.delta, dir), t = [0], s = [0];
      for (let n = 0; n < turns; n++) { oneTurn(H, dir, gam, v); t.push(v[7]/C_LIGHT*1e3); s.push(v[6]*1e9); }      // [ms], [1e-9]
      out.turn.push(r.f); out.fit.push(fitSlope(t, s)*1e3); out.t = t; out.spin.push(s);                               // [nrad/s]
    }
    return { ...out, D: (out.fit[0] - out.fit[1])/2, one: (out.turn[0] - out.turn[1])/2 };
  },
  // Step 3: the three kinds of errors; without correction, with the standard correction of one beam, after our first and after our second correction.
  // The BPM noise enters as in run_paper.py: with ideal deflectors it is included, with deflector errors only in the one-beam correction (Fig. 4).
  cases({ ring, light }) {
    return CASES.map((p, kind) => {
      const { q, M } = drawRing(p, ring), state = v => { const { y, D } = M.measure(v); return light ? { D } : { D, cw: micro(y[1][1]), ccw: micro(y[-1][1]), centers: micro(v[1]) }; };
      let first = M.correctDifference(q); const s = [state(q), state(M.correctOneBeam(q))]; if (kind === 2) { M.sn = 0; first = M.correctDifference(q, 1, 5); }
      s.push(state(first)); if (kind === 2) { M.correctSum(q, 1e-4); s.push(state(M.correctDifference(q, 1, 5))); } return { D: s.map(x => x.D), states: light ? null : s };
    });
  },
  // Steps 4 and 5: all errors; without correction, after the correction of the orbit difference, and after the correction of difference and sum
  corrections(p) {
    const { q, M } = drawRing(ALL_ERRORS, p.ring), state = v => { const { y, D } = M.measure(v); return { D, cw: micro(y[1][1]), ccw: micro(y[-1][1]), centers: micro(v[1]) }; };
    move(q, p); M.sn = 0; const none = state(q), difference = state(M.correctDifference(q, 1, 5));
    M.correctSum(q, 1e-4); const s = [none, difference, state(M.correctDifference(q, 1, 5))]; return { D: s.map(x => x.D), states: s };
  }
};

// Step 5: mistakes that can be put into the program. Each one changes a single line of the code shown under "How it works".
const MISTAKES = [
  { name: "A wrong constant", what: "The anomalous magnetic moment of the proton is rounded to 1.79.", from: "const A_P = 1.792847356;", to: "const A_P = 1.79;" },
  { name: "A missing effect", what: "The beam does not change its energy when it enters or leaves a deflector.", from: "edge: o.edge ?? 1,", to: "edge: 0," },
  { name: "A wrong field", what: "The deflector field is the same everywhere. In reality it falls with the radius.", from: "E = e0*H.R0/(H.R0 + xp);", to: "E = e0;" },
  { name: "Forgotten deflector errors", what: "The deflectors have a field error, but their roll is ignored.", from: "cosR: roll.map(Math.cos), sinR: roll.map(Math.sin),", to: "cosR: roll.map(() => 1), sinR: roll.map(() => 0)," },
  { name: "A wrong sign", what: "The correction moves the quadrupoles in the wrong direction.", from: "v = [0, 1].map(i => sub(v[i], mul(this.K.diff[i], s[i]).map(x => pol*x)));", to: "v = [0, 1].map(i => add(v[i], mul(this.K.diff[i], s[i]).map(x => pol*x)));" }
];

// Range in which the median of n new rings falls in 99 of 100 tries, if they come from the same distribution as the stored ones.
// Both groups are drawn again and again from the stored values (bootstrap).
function medianRange(stored, n, tries = 3000) {
  const a = stored.map(Math.abs), r = makeRandom(7, n), pick = list => list[Math.floor(r.uniform()*list.length)], middle = list => { const s = [...list].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h])/2; }, m = [];
  for (let t = 0; t < tries; t++) { const old = a.map(() => pick(a)), fresh = Array.from({ length: n }, () => pick(a)); m.push(middle(fresh)/middle(old)); }
  m.sort((x, y) => x - y); const c = middle(a); return [c*m[Math.floor(0.005*tries)], c*m[Math.ceil(0.995*tries) - 1]];
}
if (typeof module !== "undefined") module.exports = { GUIDE, MISTAKES, CASES, medianRange, ALL_ERRORS };
