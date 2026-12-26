// all_rings.js: the 200 rings of the paper. This program against the results of the C++ and Python code in results/*.csv.
// Use: node all_rings.js [number of rings]      Uses all cores but one. Ends with an error if a value differs by more than 0.01 (nrad/s, um, mm, mT), or in the 7th digit.
// Written with the help of the AI tool Claude (Anthropic).
"use strict";
const { Worker, isMainThread, parentPort } = require("worker_threads"), fs = require("fs"), path = require("path"), X = require("../experiments.js");
Object.assign(globalThis, require("../engine.js"), X);

// name of the column in the csv file -> value of this program, for one seed
function calculate(seed) {
  const o = {}, um = 1e6, difference = (M, q, polarity = 1) => M.D(M.correctDifference(q, polarity, 5), polarity), rmsBoth = (a, b) => rms2(...[0, 1].map(i => sub(a[i], b[i])));
  const m = EXPERIMENTS.misaligned.run(DEFAULTS, seed);
  o.misaligned = { D_whole: m.D, D_symmetric: m.Ds, D_antisymmetric: m.Da, orbit_x_whole_um: m.wx, orbit_y_whole_um: m.wy, D_difference: m.two, D_one_beam: m.one, distance_um: m.dist, edm: m.edm };
  const c = EXPERIMENTS.correlated.run({ ...DEFAULTS, pattern: "correlated" }, seed); o.correlated = { D: c.D, D_difference: c.two, D_one_beam: c.one, separation_um: c.sep };
  const all = { ...DEFAULTS, deflField: 1, deflRoll: 0.1 };
  { const { q, M } = drawRing(all, seed), f = M.measure(q), d = o.deflectors = { f_CW: f.cw.f, f_CCW: f.ccw.f, D: f.D };
    M.correctDifference(q); d.D_one_beam = M.D(M.correctOneBeam(q)); M.sn = 0; d.D_difference = difference(M, q); d.D_difference_reversed_polarity = difference(M, q, -1);
    M.correctSum(q, 1e-4); d.D_sum = difference(M, q); d.D_sum_reversed_polarity = difference(M, q, -1); const v = M.correctDifference(q, 1, 5); d.path_sum_mm = rms2(...M.commonPath(v))*1e3; d.coils_sum_mT = rmsBoth(v, q)*DEFAULTS.g*1e3; }
  { const { q, M } = drawRing({ ...all, Bx: 1, By: 1, Bs: 1 }, seed), both = () => (difference(M, q) + difference(M, q, -1))/2; M.sn = 0; const D_difference = both(); M.correctSum(q, 1e-4); o.stray = { D_difference, D_sum: both() }; }
  return o;
}

if (!isMainThread) parentPort.on("message", seed => parentPort.postMessage([seed, calculate(seed)]));
else {
  const read = f => { const [h, ...r] = fs.readFileSync(path.join(__dirname, "..", "..", "results", f + ".csv"), "utf8").trim().split("\n").map(l => l.trim().split(",")); return r.map(x => Object.fromEntries(h.map((k, i) => [k, +x[i]]))); };
  const n = Math.min(200, +process.argv[2] || 200), T = Object.fromEntries(["misaligned", "correlated", "deflectors", "stray"].map(f => [f, read(f)])), worst = {}, start = Date.now(); let next = 0, left = n, bad = 0;
  for (let k = 0; k < Math.min(n, Math.max(1, require("os").cpus().length - 1)); k++) {
    const w = new Worker(__filename), go = () => next < n ? w.postMessage(next++) : w.terminate(); go();
    w.on("message", ([seed, o]) => {
      for (const f in o) for (const c in o[f]) { const a = o[f][c], b = T[f][seed][c], d = Math.abs(a - b), id = `${f}.csv, ${c}`; worst[id] = Math.max(worst[id] ?? 0, d); if (!(d < 0.01 + 1e-7*Math.abs(b))) { bad++; console.log(`seed ${seed}, ${id}: ${a}, stored ${b}`); } }
      go(); if (--left === 0) { for (const id in worst) console.log(id.padEnd(50), "largest difference", worst[id].toExponential(1)); console.log(`${n} rings, ${Object.keys(worst).length} values each, ${Math.round((Date.now() - start)/1000)} s: ${bad ? bad + " VALUES DIFFER" : "all values agree"}`); process.exitCode = bad ? 1 : 0; }
    });
  }
}
