// compare.js: the engine of the simulator against the code of the paper, on the same four rings (reference.py writes reference.json).
const fs = require("fs"), E = require("../engine.js"), J = JSON.parse(fs.readFileSync(__dirname + "/reference.json")), u = 1e6; let worst = 0;
let e = 0; for (const i of [0, 1]) [1, -1].forEach((b, k) => E.responses({}).R[i][b].forEach((r, a) => r.forEach((v, j) => { e = Math.max(e, Math.abs(v - J.R[i][k][a][j])); }))); console.log("response matrices, largest difference", e.toExponential(1));
const show = (name, a, b) => { worst = Math.max(worst, Math.abs(a - b)); console.log("  " + name.padEnd(42), "simulator", a.toPrecision(10).padStart(16), "| paper code", b.toPrecision(10).padStart(16), "| difference", (a - b).toExponential(1)); };
J.h.forEach(({ g, o }, s) => {
  console.log("ring", s, "deflector error", o.sd); const M = new E.Machine({}, JSON.parse(JSON.stringify(g)), 0, null), r = M.measure(g.q), v = M.correctDifference(g.q, 1, 5);
  show("f, CW beam [nrad/s]", r.cw.f, o.f[0]); show("f, CCW beam", r.ccw.f, o.f[1]); show("D, one beam corrected", M.D(M.correctOneBeam(g.q)), o.one_beam); show("D, difference corrected", M.D(v), o.difference); show("  the same, reversed polarity", M.D(M.correctDifference(g.q, -1, 5), -1), o.reversed); show("genuine EDM", M.D(v, 1, E.ETA_EDM) - M.D(v), o.edm);
  if (o.sd) { M.correctSum(g.q, o.sd); const w = M.correctDifference(g.q, 1, 5); show("D, difference and sum corrected", M.D(w), o.sum); show("  the same, reversed polarity", M.D(M.correctDifference(g.q, -1, 5), -1), o.sum_reversed); show("path after the sum [um]", E.rms2(...M.commonPath(w))*u, o.path_sum*u); }
});
console.log("largest difference", worst.toExponential(1), worst < 0.01 ? "(below 0.01: passed)" : "FAILED"); process.exit(worst < 0.01 ? 0 : 1);
