// ui.js: the page. Calculations run in web workers built from the scripts above.
"use strict";
{
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const sci = x => { const e = Math.floor(Math.log10(Math.abs(x))), m = (x/10**e).toFixed(1); return `${m} × 10${String(e).replace(/./g, c => "⁰¹²³⁴⁵⁶⁷⁸⁹"["0123456789".indexOf(c)] ?? "⁻")}`; };
const small = x => Number.isFinite(x) && Math.abs(x) < 1e-3 ? "< 0.001" : fmt(x);
const fmt = (x, d = 3) => { if (!Number.isFinite(x)) return "–"; const a = Math.abs(x); if (a === 0) return "0"; if (a < 1e-3 || a >= 1e6) return sci(x).replace("-", "−"); const s = a >= 1000 ? Math.round(+x.toPrecision(d)).toString().replace(/\B(?=(\d{3})+$)/g, " ") : String(+x.toPrecision(d)); return s.replace("-", "−"); };

// ---------------------------------------------------------------- state
// the four inputs that are always visible; all others are in the closed part "All parameters"
const MAIN = [["misalign", "Quadrupole misalignment", "μm rms"], ["deflField", "Deflector field error", "10⁻⁴ rms"], ["deflRoll", "Deflector roll", "mrad rms"], ["bpmOffset", "Offset of the BPMs", "μm rms"]];
const FIELDS = [
  ["Quadrupoles", [["pattern", "Pattern of misalignment", null, [["independent", "independent"], ["correlated", "correlated (neighbors)"], ["symmetric", "only symmetric"], ["antisymmetric", "only antisymmetric"], ["manual", "typed in below"]]], ["manual", "", "text"], ["gradErr", "Gradient error", "% rms"], ["quadRoll", "Roll", "mrad rms"], ["g", "Gradient", "T/m"]]],
  ["Beam-position monitors", [["bpmNoise", "Reading noise, each beam", "nm rms"], ["beamDiff", "Reading difference of the beams", "nm rms"]]],
  ["Stray field in the deflectors", [["Bx", "Radial", "nT rms"], ["By", "Vertical", "nT rms"], ["Bs", "Along the beam", "nT rms"]]],
  ["Spin", [["edm", "Genuine EDM", "10⁻²⁹ e·cm"], ["polarity", "Quadrupole polarity", null, [["1", "+ (normal)"], ["-1", "− (reversed)"]]]]],
  ["+Corrections and time", [["steps", "Steps of the difference", ""], ["rounds", "Rounds of the sum", ""], ["cut", "One beam: smallest singular value", "relative"], ["atl", "Ground motion A", "μm²/(s·m)"], ["runLength", "Length of a run", "s"], ["interval", "Correct every", "s"]]],
  ["+Ring and integration", [["nc", "Cells", ""], ["R0", "Deflector radius", "m"], ["Lq", "Quadrupole length", "m"], ["Ld", "Drift length", "m"], ["stepsDefl", "Steps in a deflector", ""], ["stepsQuad", "Steps in a quadrupole", ""]]]
];
const PRESETS = [["Ideal deflectors", {}], ["All errors of Table II", { deflField: 1, deflRoll: 0.1 }], ["Correlated", { pattern: "correlated" }], ["Stray field 1 nT", { deflField: 1, deflRoll: 0.1, Bx: 1, By: 1, Bs: 1 }], ["Perfect ring", { misalign: 0, gradErr: 0, quadRoll: 0, bpmOffset: 0, bpmNoise: 0 }]];
const OPTS = [["otherPolarity", "Other polarity too"], ["run", "Random part in a run"], ["oscillation", "Real beam (slow)"]];
const STAGE = { none: ["None", "var(--ink)"], oneBeam: ["One beam", "var(--one)"], difference: ["Difference", "var(--ccw)"], sum: ["Difference + sum", "var(--sum)"] };
const SCAN = [["misalign", "Quadrupole misalignment (μm)", 1, 30], ["defl", "Deflector errors, field and roll (10⁻⁴)", 0.01, 3], ["gradErr", "Gradient error (%)", 0.1, 3], ["quadRoll", "Quadrupole roll (mrad)", 0.05, 2], ["bpmNoise", "BPM noise (nm)", 3, 1000], ["bpmOffset", "BPM offset (μm)", 1, 1000], ["beamDiff", "Reading difference of the beams (nm)", 1, 300], ["stray", "Stray field, all directions (nT)", 0.1, 10], ["g", "Quadrupole gradient (T/m)", 0.15, 0.3]];
const KEY = "edm-ring-simulator-3";
const S = { tab: "check", p: { ...DEFAULTS, deflField: 1, deflRoll: 0.1 }, o: { ...OPTIONS }, seed: 11, rings: 40, scan: { p: "defl", a: 0.01, b: 3, k: 6, n: 16, y: "D" }, bend: { pattern: "symmetric", seed: 1, j: 10 }, nseed: 1001, nscale: "1", res: {}, done: {}, notes: "", stage: null, plane: 1 };
const merge = d => { if (d && typeof d === "object") for (const k in S) if (d[k] !== undefined && typeof d[k] === typeof S[k] || k === "stage" && d[k]) S[k] = S[k] && typeof S[k] === "object" ? { ...S[k], ...d[k] } : d[k]; };
try { merge(JSON.parse(localStorage.getItem(KEY))); } catch {}
let saveTimer = 0; const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }, 200); };
self.claude?.hot?.snapshot?.(() => S);

// ---------------------------------------------------------------- workers
const answer = d => { try { return { n: d.n, r: d.kind === "exp" ? EXPERIMENTS[d.id].run(d.p, d.seed) : d.kind === "guide" ? GUIDE[d.id](d.p) : d.kind === "hand" ? handResult(HAND.find(h => h.id === d.id), d.p) : playground(d.p, d.seed, d.o, d.detail) }; } catch (x) { return { n: d.n, error: String(x && x.message || x) }; } };
const LOOP = `const answer = ${answer}; onmessage = e => postMessage(answer(e.data));`;
const url = URL.createObjectURL(new Blob([["engine", "experiments", "numbers", "guide"].map(k => $("src-" + k).textContent).join("\n") + LOOP], { type: "text/javascript" }));
const POOL = [], QUEUE = new Set(), size = Math.min(12, Math.max(1, (navigator.hardwareConcurrency || 4) - (navigator.hardwareConcurrency > 4 ? 1 : 0)));
let count = 0; const waiting = new Map();
// Where the browser refuses workers, the same calculations run in the page itself, one at a time.
class InPage { postMessage(d) { setTimeout(() => this.onmessage({ data: answer(d) }), 0); } }
let workersWork = true;
function makeWorker(slot) {
  let w; if (workersWork) try { w = new Worker(url); } catch { workersWork = false; } w ??= new InPage();
  w.onmessage = e => { slot.busy = false; slot.job = null; const f = waiting.get(e.data.n); waiting.delete(e.data.n); f?.(e.data); pump(); };
  w.onerror = () => { workersWork = false; slot.w = makeWorker(slot); if (slot.job) slot.w.postMessage(slot.job); }; return w;
}
function pump() {
  for (const job of QUEUE) {
    if (job.stopped || !job.tasks.length) { QUEUE.delete(job); continue; }
    while (job.tasks.length) {
      let w = POOL.find(x => !x.busy); if (!w) { if (POOL.length >= size) return; if (!workersWork && POOL.length) return; w = { busy: false }; w.w = makeWorker(w); POOL.push(w); }
      const t = job.tasks.shift(), n = ++count; w.busy = true; waiting.set(n, d => job.take(t, d)); w.job = { n, ...t.msg }; w.w.postMessage(w.job);
    }
  }
}
// tasks: [{key, msg}]; each(task, result) after every task
function run(tasks, each) {
  let left = tasks.length, job; const promise = new Promise(ok => { job = { tasks: [...tasks], take(t, d) { if (!job.stopped) each?.(t, d.error ? null : d.r, d.error); if (--left === 0 || job.stopped) ok(!job.stopped); }, stop() { job.stopped = true; ok(false); } }; if (!left) ok(true); });
  QUEUE.add(job); pump(); return { promise, stop: () => job.stop() };
}
const clone = o => JSON.parse(JSON.stringify(o)), secs = t => { const s = (performance.now() - t)/1000; return s < 90 ? `${s.toFixed(s < 10 ? 1 : 0)} s` : `${(s/60).toFixed(1)} min`; };

// ---------------------------------------------------------------- parameters
const inputOf = ([k, label, unit, choices]) => choices ? `<label class="f wide" for="p-${k}"><span>${label}</span><select id="p-${k}">${choices.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>`
  : unit === "text" ? `<div id="manualBox" hidden><label for="p-${k}" class="note">One line per quadrupole: number (0–47), horizontal and vertical shift in μm. Even numbers are QF, odd numbers QD.</label><textarea id="p-${k}" rows="4" placeholder="0 10 0&#10;13 0 10"></textarea></div>`
  : `<label class="f" for="p-${k}"><span>${label}</span><input id="p-${k}" type="number" step="any" min="0"><span>${unit}</span></label>`;
const options = more => ({ ...clone(S.o), oneBeam: true, difference: true, sum: true, ...more });
function drawParams() {
  $("main4").innerHTML = MAIN.map(inputOf).join("");
  $("params").innerHTML = `<div class="presets">${PRESETS.map(([t], i) => `<button type="button" class="b small" data-preset="${i}">${t}</button>`).join("")}</div>` + FIELDS.map(([t, f]) => t[0] === "+" ? `<details><summary>${t.slice(1)}</summary>${f.map(inputOf).join("")}</details>` : `<h3>${t}</h3>${f.map(inputOf).join("")}`).join("");
  fillParams();
  for (const id of ["main4", "params"]) $(id).addEventListener("input", e => { const k = e.target.id.slice(2), v = e.target.value; if (!(k in DEFAULTS)) return; if (k === "pattern" || k === "manual") S.p[k] = v; else { const x = Number(v); if (v === "" || !Number.isFinite(x)) return; S.p[k] = ["nc", "stepsDefl", "stepsQuad", "steps", "rounds"].includes(k) ? Math.max(1, Math.round(x)) : Math.max(0, x); } $("manualBox").hidden = S.p.pattern !== "manual"; save(); });
  $("params").addEventListener("click", e => { const i = e.target.dataset?.preset; if (i === undefined) return; S.p = { ...DEFAULTS, ...PRESETS[i][1] }; fillParams(); save(); runOne(); });
}
function fillParams() { for (const [, f] of [["", MAIN], ...FIELDS]) for (const [k] of f) $("p-" + k).value = S.p[k]; $("manualBox").hidden = S.p.pattern !== "manual"; }

// ---------------------------------------------------------------- charts
const ticks = (a, b, n = 5) => { const raw = (b - a)/n, m = 10**Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map(x => x*m).find(x => x >= raw), out = []; for (let t = Math.ceil(a/st)*st; t <= b + 1e-9*st; t += st) out.push(Math.abs(t) < 1e-9*st ? 0 : t); return out; };
const line = (x, y, X, Y) => x.map((v, i) => `${i ? "L" : "M"}${X(v).toFixed(1)},${Y(y[i]).toFixed(1)}`).join("");
function orbitChart(el, st, plane) {
  const W = Math.max(300, el.clientWidth), H = 300, l = 56, b = 38, t = 12, r = 12, n = st.cw[plane].length, x = st.cw[plane].map((_, j) => j), all = [st.cw, st.ccw, st.centers].flatMap(a => a[plane]);
  let hi = Math.max(...all.map(Math.abs))*1.08 || 1; const X = v => l + (W - l - r)*v/(n - 1), Y = v => t + (H - t - b)*(1 - (v + hi)/(2*hi)), u = hi > 2000 ? 1000 : 1;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Closed orbits of both beams and the magnetic centers at the 48 quadrupoles">${ticks(-hi/u, hi/u).map(v => `<line x1="${l}" x2="${W - r}" y1="${Y(v*u)}" y2="${Y(v*u)}" stroke="var(--line)"/><text x="${l - 8}" y="${Y(v*u) + 4}" text-anchor="end">${String(+v.toPrecision(3)).replace("-", "−")}</text>`).join("")}${ticks(0, n - 1, W < 500 ? 5 : 9).filter(Number.isInteger).map(v => `<text x="${X(v)}" y="${H - 18}" text-anchor="middle">${v}</text>`).join("")}<text x="${(l + W)/2}" y="${H - 2}" text-anchor="middle">quadrupole number</text><text transform="translate(13 ${(H - b)/2}) rotate(-90)" text-anchor="middle">${plane ? "vertical" : "horizontal"} position (${u > 1 ? "mm" : "μm"})</text>
  ${st.centers[plane].map((v, j) => `<line x1="${X(j) - 4}" x2="${X(j) + 4}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ink)" stroke-width="2.5"/>`).join("")}<path d="${line(x, st.cw[plane], X, Y)}" fill="none" stroke="var(--cw)" stroke-width="2"/><path d="${line(x, st.ccw[plane], X, Y)}" fill="none" stroke="var(--ccw)" stroke-width="2" ${rms(sub(st.cw[plane], st.ccw[plane])) < hi/60 ? 'stroke-dasharray="7 7"' : ""}/>
  <line id="hair" y1="${t}" y2="${H - b}" stroke="var(--soft)" visibility="hidden"/><rect x="${l}" y="${t}" width="${W - l - r}" height="${H - t - b}" fill="transparent" id="hit"/></svg><p class="note" id="read" aria-live="off">&nbsp;</p>`;
  const hair = el.querySelector("#hair"), read = el.querySelector("#read"), svg = el.querySelector("svg");
  svg.onpointermove = e => { const j = Math.round((e.clientX - svg.getBoundingClientRect().left - l)/(W - l - r)*(n - 1)); if (j < 0 || j >= n) return; hair.setAttribute("x1", X(j)); hair.setAttribute("x2", X(j)); hair.setAttribute("visibility", "visible"); read.textContent = `${j % 2 ? "QD" : "QF"} ${j}: CW ${fmt(st.cw[plane][j], 4)} μm, CCW ${fmt(st.ccw[plane][j], 4)} μm, magnetic center ${fmt(st.centers[plane][j], 4)} μm`; };
  svg.onpointerleave = () => { hair.setAttribute("visibility", "hidden"); read.innerHTML = "&nbsp;"; };
}
const FLOOR = 1e-4, clampLog = v => Math.log10(Math.max(Math.abs(v), FLOOR));
function stripChart(el, sets) {                     // one dot per ring, logarithmic
  const W = Math.max(300, el.clientWidth), rowH = 62, l = 8, r = 14, H = sets.length*rowH + 44, v = sets.flatMap(s => s.v.map(clampLog)), a = Math.floor(Math.min(...v, -1)), b = Math.ceil(Math.max(...v, 1)), X = q => l + (W - l - r)*(q - a)/(b - a), rnd = makeRandom(3);
  const dec = []; for (let q = a; q <= b; q += Math.ceil((b - a)/(W < 500 ? 5 : 9))) dec.push(q);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="False EDM of every ring after each correction">${dec.map(q => `<line x1="${X(q)}" x2="${X(q)}" y1="0" y2="${H - 40}" stroke="var(--line)"/><text x="${X(q)}" y="${H - 22}" text-anchor="middle">${q === -4 ? "≤ " : ""}${10**q < 1e-2 || q > 4 ? `10<tspan dy="-6" font-size="10">${String(q).replace("-", "−")}</tspan>` : 10**q}</text>`).join("")}<line x1="${X(0)}" x2="${X(0)}" y1="0" y2="${H - 40}" stroke="var(--no)" stroke-width="2"/><text x="${X(0) + 5}" y="11" style="fill:var(--no)">target</text><text x="${W/2}" y="${H - 3}" text-anchor="middle">size of the false EDM (nrad/s)</text>
  ${sets.map((s, i) => { const y = i*rowH + 42, m = median(s.v); return `<text class="t" x="${l}" y="${y - 16}" font-weight="500" paint-order="stroke" stroke="var(--bg)" stroke-width="4">${s.name}</text>` + s.v.map(q => `<circle cx="${X(clampLog(q)).toFixed(1)}" cy="${(y + 3 + Math.max(-9, Math.min(9, 4.5*rnd()))).toFixed(1)}" r="3.2" fill="${s.color}" fill-opacity=".5"><title>${fmt(q)} nrad/s</title></circle>`).join("") + `<line x1="${X(clampLog(m))}" x2="${X(clampLog(m))}" y1="${y - 11}" y2="${y + 17}" stroke="${s.color}" stroke-width="3.5"><title>median ${fmt(m)} nrad/s</title></line>`; }).join("")}</svg>`;
}
function scanChart(el, x, sets, label, what) {
  const W = Math.max(300, el.clientWidth), H = 340, l = 64, b = 46, t = 12, r = 52, v = sets.flatMap(s => s.y.filter(Number.isFinite).map(clampLog)), a = Math.floor(Math.min(...v, 0)), c = Math.ceil(Math.max(...v, 1)), lx = x.map(Math.log10), X = q => l + (W - l - r)*(q - lx[0])/(lx.at(-1) - lx[0] || 1), Y = q => t + (H - t - b)*(c - q)/(c - a);
  const dec = []; for (let q = a; q <= c; q += Math.ceil((c - a)/9)) dec.push(q);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Median size of the false EDM against the scanned parameter">${dec.map(q => `<line x1="${l}" x2="${W - r}" y1="${Y(q)}" y2="${Y(q)}" stroke="var(--line)"/><text x="${l - 8}" y="${Y(q) + 4}" text-anchor="end">10<tspan dy="-6" font-size="10">${String(q).replace("-", "−")}</tspan></text>`).join("")}<line x1="${l}" x2="${W - r}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--no)" stroke-width="2"/><text x="${W - r + 6}" y="${Y(0) + 4}" style="fill:var(--no)">target</text>${x.map((q, i) => W > 560 || i % 2 === 0 || x.length < 6 ? `<text x="${X(lx[i])}" y="${H - 26}" text-anchor="middle">${+q.toPrecision(3)}</text>` : "").join("")}<text x="${(l + W)/2}" y="${H - 5}" text-anchor="middle">${label}</text><text transform="translate(13 ${(H - b)/2}) rotate(-90)" text-anchor="middle">median of ${what} (nrad/s)</text>
  ${sets.map(s => { const k = x.map((_, i) => i).filter(i => Number.isFinite(s.y[i])); return `<path d="${line(k.map(i => lx[i]), k.map(i => clampLog(s.y[i])), X, Y)}" fill="none" stroke="${s.color}" stroke-width="2.5"/>` + k.map(i => `<circle cx="${X(lx[i])}" cy="${Y(clampLog(s.y[i]))}" r="4.5" fill="${s.color}" stroke="var(--bg)" stroke-width="2"><title>${s.name}, ${+x[i].toPrecision(3)}: ${fmt(s.y[i])} nrad/s</title></circle>`).join(""); }).join("")}</svg><div class="legend">${sets.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join("")}</div>`;
}

// ---------------------------------------------------------------- one ring
let ONE = null, oneRun = null;
const stageName = id => `<span class="stage"><span class="dot" style="background:${STAGE[id][1]}"></span>${STAGE[id][0]}</span>`;
async function runOne() {
  oneRun?.stop(); const t = performance.now(), p = clone(S.p), seed = S.seed; $("msg1").textContent = "Calculating …"; $("simple").classList.add("old");
  const job = oneRun = run([{ msg: { kind: "play", p, seed, o: options(), detail: true } }], (_, r, err) => { if (r) { ONE = { ...r, p }; $("msg1").textContent = `Seed ${seed}, ${secs(t)}`; } else { ONE = null; $("msg1").textContent = "The calculation stopped: " + err; } }); if (await job.promise) { $("simple").classList.remove("old"); drawOne(); }
}
// The short result: the table and the picture of step 3, for the errors that the user has chosen
function drawSimple() {
  const el = $("simple"), p = ONE.p, of = id => ONE.stages.find(s => s.id === id), D = ["none", "oneBeam", "difference", "sum"].map(id => of(id)?.D), displaced = [p.deflField, p.deflRoll, p.Bx, p.By].some(x => x > 0);
  el.innerHTML = `<p class="note wide">Seed ${ONE.seed}, calculated now. False EDM in nrad/s; the target is 1.</p>${caseTable([["Your errors", `quadrupoles ${p.misalign} μm; deflectors ${p.deflField} × 10⁻⁴ and ${p.deflRoll} mrad; BPM offset ${p.bpmOffset} μm${[p.pattern === "independent" ? "" : p.pattern === "manual" ? "shifts typed in" : p.pattern + " misalignments", p.Bx || p.By || p.Bs ? "stray fields" : "", p.edm ? "with a genuine EDM" : "", p.polarity < 0 ? "reversed polarity" : ""].filter(Boolean).map(x => "; " + x).join("")}`, D, null]], -1)}<h3 class="gap">Orbits of this ring</h3><div id="simpleOrbits"></div>`;
  stateChart($("simpleOrbits"), ["none", "difference", "sum"].map(of).filter(Boolean).map(s => ({ id: s.id, D: s.D, cw: s.cw[1], ccw: s.ccw[1], centers: s.centers[1] })), displaced);
}
function drawOne() {
  const el = $("one"); if (!ONE) { el.innerHTML = $("simple").innerHTML = ""; return; } const st = ONE.stages, bad = !Number.isFinite(st[0].D); if (!bad) drawSimple();
  if (bad) { el.innerHTML = ""; $("simple").innerHTML = `<p class="warn">There is no stable orbit in this ring, or the calculation did not converge. Check the gradient, the number of cells and the size of the errors.</p>`; return; }
  const cur = st.find(s => s.id === S.stage) ?? st.at(-1), ex = [["Dmean", "Average of both polarities"], ["run", "Random part in a run"], ["osc", "Added in a real beam"]].filter(([k]) => st.some(s => s[k] !== undefined));
  el.innerHTML = `<div class="scroll" style="margin-top:12px"><table><thead><tr><th>Correction</th><th>D<br>(nrad/s)</th>${ex.map(([, n]) => `<th>${n}</th>`).join("")}<th>f<sub>CW</sub><br>(nrad/s)</th><th>f<sub>CCW</sub><br>(nrad/s)</th><th>Path of the beams (μm)</th><th>Sepa&shy;ration (μm)</th><th>To the centers (μm)</th><th>Field of the coils (mT)</th></tr></thead><tbody>${st.map(s => `<tr class="pick ${s === cur ? "on" : ""}" data-stage="${s.id}"><td>${stageName(s.id)}</td><td class="v">${small(s.D)}</td>${ex.map(([k]) => `<td>${s[k] === undefined ? "" : small(s[k])}</td>`).join("")}<td>${fmt(s.fCW, 4)}</td><td>${fmt(s.fCCW, 4)}</td><td>${fmt(s.path)}</td><td>${small(s.sep)}</td><td>${small(s.dist)}</td><td>${fmt(s.wind)}</td></tr>`).join("")}</tbody></table></div><p class="note">Path, separation and distance from the magnetic centers are rms values over the 48 quadrupoles. As in Fig. 4, the BPM noise is not included in D; it enters the random part of a run, together with the ground motion (Table IV).</p>
  <div class="row" style="margin-top:12px"><label for="stage">Show the orbits: <select id="stage">${st.map(s => `<option value="${s.id}" ${s === cur ? "selected" : ""}>${STAGE[s.id][0]}</option>`).join("")}</select></label><label for="plane">Plane <select id="plane"><option value="0" ${S.plane ? "" : "selected"}>horizontal</option><option value="1" ${S.plane ? "selected" : ""}>vertical</option></select></label></div>
  <div class="legend"><span><i style="background:var(--cw)"></i>CW beam</span><span><i style="background:var(--ccw)"></i>CCW beam</span><span><i style="background:var(--ink)"></i>magnetic centers of the quadrupoles</span></div><div id="orbit"></div>
  <details><summary>Track this ring with Bmad, an independent code</summary><p class="note">The file contains the selected ring with all its errors, except stray fields. It starts one turn on the closed orbit found here. If the two codes agree, the orbit closes, the spin does not turn horizontally, and the vertical spin gives the same f. Bmad is free (conda package “bmad”); the command is in the file. Its rounding error is up to about 80 nrad/s, so use a ring with a much larger f.</p><div class="row"><button class="b" type="button" data-bmad="1">Copy the CW file</button><button class="b" type="button" data-bmad="-1">Copy the CCW file</button><button class="b" type="button" data-save="1">Save the CW file</button><button class="b" type="button" data-save="-1">Save the CCW file</button><span class="note" id="msgB" role="status"></span></div></details>`;
  $("stage").onchange = e => { S.stage = e.target.value; save(); drawOne(); }; $("plane").onchange = e => { S.plane = +e.target.value; save(); orbitChart($("orbit"), cur, S.plane); };
  orbitChart($("orbit"), cur, S.plane);
}
const copy = async (text, msg) => { try { await navigator.clipboard.writeText(text); msg.textContent = "Copied."; } catch { const a = document.createElement("textarea"); a.value = text; document.body.append(a); a.select(); msg.textContent = document.execCommand("copy") ? "Copied." : "This browser does not allow copying."; a.remove(); } };
const download = async (name, text, msg) => { let d = null; try { d = await self.claude?.use?.("downloads"); } catch {} try { if (d) await d.save({ filename: name, data: text }); else { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); a.download = name; document.body.append(a); a.click(); a.remove(); } msg.textContent = `${name} saved.`; } catch { msg.textContent = "Saving is not possible here; use Copy."; } };
$("one").addEventListener("click", e => {
  const tr = e.target.closest("tr.pick"); if (tr) { S.stage = tr.dataset.stage; save(); drawOne(); return; }
  const c = e.target.dataset?.bmad, d = e.target.dataset?.save; if (!c && !d) return; const cur = ONE.stages.find(s => s.id === S.stage) ?? ONE.stages.at(-1), dir = +(c || d), p = ONE.p, { M } = drawRing(p, ONE.seed);
  if (cur.id === "sum") { const q = drawRing(p, ONE.seed).q; M.correctSum(q, deflSize(p), Math.max(p.bpmOffset, 1e-3)*1e-6, p.rounds); }
  const { text } = bmadLattice(M, cur.centers.map(a => a.map(x => x*1e-6)), dir, p.polarity, p.edm*ETA_EDM); if (c) copy(text, $("msgB")); else download(`ring_seed${ONE.seed}_${cur.id}_${dir > 0 ? "cw" : "ccw"}.bmad.txt`, text, $("msgB"));
});

// ---------------------------------------------------------------- many rings, scan
let MANY = null, SCANNED = null;
function busy(run, stop, prog, on) { $(run).disabled = on; $(stop).hidden = !on; $(prog).hidden = !on; $(prog).value = 0; }
const kinds = R => Object.keys(STAGE).filter(k => R[0]?.stages.some(s => s.id === k)), valuesOf = (R, id, key = "D") => R.map(r => r.stages.find(s => s.id === id)?.[key]).filter(Number.isFinite);
async function runMany() {
  const n = S.rings, p = clone(S.p), o = options(), t = performance.now(), R = []; busy("runN", "stopN", "progN", true); let done = 0, bad = 0;
  const job = run(Array.from({ length: n }, (_, i) => ({ msg: { kind: "play", p, seed: S.seed + i, o } })), (_, r) => { if (r && Number.isFinite(r.stages[0].D)) R.push(r); else bad++; $("progN").value = ++done/n; $("msgN").textContent = `${done} of ${n}`; if (done === 4 || done % 20 === 0) { MANY = { R: [...R] }; drawMany(); } }); $("stopN").onclick = job.stop;
  await job.promise; busy("runN", "stopN", "progN", false); $("msgN").textContent = `${R.length} rings, ${secs(t)}` + (bad ? `; ${bad} without a stable orbit or without convergence` : ""); if (R.length) { MANY = { R }; drawMany(); }
}
function drawMany() {
  if (!MANY?.R.length) return; const R = MANY.R, k = kinds(R), extra = [["Dmean", "average of both polarities"], ["run", "random part in a run"], ["osc", "added in a real beam"]];
  const rows = k.flatMap(id => [[stageName(id), valuesOf(R, id)], ...extra.map(([q, n]) => [`<span style="padding-left:19px;color:var(--soft)">${n}</span>`, valuesOf(R, id, q)]).filter(r => r[1].length)]);
  $("many").innerHTML = `<div id="strip" style="margin-top:14px"></div><div class="scroll"><table><thead><tr><th>False EDM (nrad/s)</th><th>Median |D|</th><th>95% of the rings below</th><th>Largest</th><th>Below the target</th></tr></thead><tbody>${rows.map(([n, v]) => { const s = absSorted(v); return `<tr><td>${n}</td><td class="v">${small(median(v))}</td><td>${small(s[Math.min(s.length - 1, Math.floor(0.95*s.length))])}</td><td>${small(s.at(-1))}</td><td>${Math.round(100*s.filter(x => x < 1).length/s.length)}%</td></tr>`; }).join("")}</tbody></table></div><div class="row checks"><button class="b small" id="csv" type="button">Copy all rings as CSV</button><span class="note" id="msgC" role="status"></span></div>`;
  stripChart($("strip"), k.map(id => ({ name: STAGE[id][0], color: STAGE[id][1], v: valuesOf(R, id) })));
  $("csv").onclick = () => { const cols = ["D", "Dother", "Dmean", "run", "osc", "fCW", "fCCW", "path", "sep", "dist", "wind"]; copy(["seed,correction," + cols.join(",")].concat(R.slice().sort((a, b) => a.seed - b.seed).flatMap(r => r.stages.map(s => [r.seed, s.id, ...cols.map(c => s[c] ?? "")].join(",")))).join("\n"), $("msgC")); };
}
async function runScan() {
  const { p: key, a, b, k, n } = S.scan; if (!(a > 0 && b > a)) { $("msgS").textContent = "Both ends must be above zero, the second one larger."; return; }
  const x = Array.from({ length: k }, (_, i) => a*(b/a)**(i/(k - 1))), t = performance.now(), y = S.scan.y, o = options({ otherPolarity: false, run: y === "run", oscillation: false }), got = x.map(() => []); busy("runS", "stopS", "progS", true); let done = 0;
  const set = v => key === "defl" ? { deflField: v, deflRoll: v/10 } : key === "stray" ? { Bx: v, By: v, Bs: v } : { [key]: v }, base = clone(S.p);
  const show = () => { const first = got.find(g => g.length); if (!first) return; SCANNED = { x, label: SCAN.find(s => s[0] === key)[1], what: y === "run" ? "random part in a run" : "|D|", sets: kinds(first).filter(id => valuesOf(first, id, y).length).map(id => ({ name: STAGE[id][0], color: STAGE[id][1], y: got.map(g => g.length ? median(valuesOf(g, id, y)) : NaN) })) }; drawScan(); };
  const job = run(x.flatMap((v, i) => Array.from({ length: n }, (_, j) => ({ i, msg: { kind: "play", p: { ...base, ...set(v) }, seed: S.seed + j, o } }))), (task, r) => { if (r && Number.isFinite(r.stages[0].D)) got[task.i].push(r); $("progS").value = ++done/(k*n); if (done % n === 0) show(); }); $("stopS").onclick = job.stop;
  await job.promise; busy("runS", "stopS", "progS", false); show(); $("msgS").textContent = secs(t);
}
function drawScan() { if (!SCANNED) return; const { x, sets, label, what } = SCANNED; $("scan").innerHTML = `<div id="scanC" style="margin-top:14px"></div><div class="scroll"><table><thead><tr><th>${label}</th>${sets.map(s => `<th>${s.name}</th>`).join("")}</tr></thead><tbody>${x.map((v, i) => `<tr><td>${+v.toPrecision(3)}</td>${sets.map(s => `<td>${small(s.y[i])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`; scanChart($("scanC"), x, sets, label, what); }

// ---------------------------------------------------------------- numbers of the paper
const ringsFor = id => { const e = EXPERIMENTS[id]; return e.rings === 1 ? 1 : Math.max(e.rings <= 4 ? 2 : 8, Math.round(e.rings*S.nscale)); };
const shown = (r, v) => (Math.abs(v.value) < 1e-6 && r.rule.type === "max" ? "0" : fmt(v.value, r.rule.type === "exact" ? 4 : 3)) + (r.unit ? " " + r.unit : "");
const verdict = r => !r ? "" : r.few ? "too few rings" : r.ok ? `<span class="ok">agrees</span>` : `<span class="no">differs</span>`;
const LISTED = Object.keys(EXPERIMENTS).filter(id => ROWS.some(r => r.exp === id));
function drawNumbers() {
  $("ntable").innerHTML = LISTED.map(id => { const e = EXPERIMENTS[id], rows = ROWS.filter(r => r.exp === id), n = ringsFor(id); return `<div class="group"><div class="gh"><h3>${e.title}</h3><span class="row"><span class="note" id="g-${id}">${n > 1 ? n + " rings" : ""}</span><button type="button" class="b small" data-exp="${id}">Run</button>${n > 1 ? `<button type="button" class="b small" data-open="${id}">Open in the playground</button>` : ""}</span></div><table><colgroup><col style="width:14%"><col><col style="width:15%"><col style="width:13%"><col style="width:15%"><col style="width:8%"><col style="width:7%"></colgroup><thead><tr><th>In the paper</th><th class="l">Quantity</th><th>Printed</th><th>Calculated here</th><th>95% range</th><th></th><th>Checked</th></tr></thead><tbody>${rows.map(r => { const v = S.res[r.id]; return `<tr><td>${r.where}</td><td class="l">${r.text}</td><td data-l="Printed:">${r.paper}</td><td class="v" data-l="Here:">${v ? shown(r, v) : ""}</td><td data-l="${v?.lo !== undefined ? "Range:" : ""}">${v?.lo !== undefined ? `${fmt(v.lo)} to ${fmt(v.hi)}` : ""}</td><td>${verdict(v)}</td><td><input type="checkbox" id="c-${r.id}" aria-label="Checked: ${esc(r.text)}" ${S.done[r.id] ? "checked" : ""}></td></tr>`; }).join("")}</tbody></table></div>`; }).join(""); score();
}
function score() { const v = ROWS.map(r => S.res[r.id]).filter(Boolean), c = ROWS.filter(r => S.done[r.id]).length, no = v.filter(r => !r.ok && !r.few).length; $("score").textContent = `${ROWS.length} numbers: ${v.length} calculated, ${v.filter(r => r.ok).length} agree${no ? `, ${no} differ` : ""}; ${c} checked by you.`; }
let numberJobs = [];
async function runExperiments(ids) {
  numberJobs.forEach(j => j.stop()); const t = performance.now(), got = Object.fromEntries(ids.map(id => [id, []])), tasks = ids.flatMap(id => Array.from({ length: ringsFor(id) }, (_, i) => ({ id, msg: { kind: "exp", id, seed: S.nseed + i, p: { ...DEFAULTS, ...EXPERIMENTS[id].set } } })));
  busy("runAll", "stopAll", "progA", true); document.querySelectorAll("[data-exp]").forEach(b => b.disabled = true); let done = 0;
  const job = run(tasks, (task, r) => { if (r) got[task.id].push(r); $("progA").value = ++done/tasks.length; $("msgA").textContent = `${EXPERIMENTS[task.id].title}: ${got[task.id].length}`; if (got[task.id].length === ringsFor(task.id)) { for (const row of ROWS) if (row.exp === task.id) S.res[row.id] = { ...evaluate(row, got[task.id]), seed: S.nseed, when: new Date().toLocaleString("en-GB") }; save(); const y = scrollY; drawNumbers(); document.querySelectorAll("[data-exp]").forEach(b => b.disabled = true); scrollTo(0, y); } });
  numberJobs = [job]; $("stopAll").onclick = job.stop; const ok = await job.promise; busy("runAll", "stopAll", "progA", false); document.querySelectorAll("[data-exp]").forEach(b => b.disabled = false); $("msgA").textContent = ok ? `Finished in ${secs(t)}.` : "Stopped.";
}
$("ntable").addEventListener("click", e => { const a = e.target.dataset?.exp, b = e.target.dataset?.open; if (a) runExperiments([a]); if (b) { S.p = { ...DEFAULTS, ...EXPERIMENTS[b].set }; if (b === "oscillation") S.o.oscillation = true; $("dOne").open = true; if (b === "deflectors" || b === "day") S.o.run = true; fillParams(); drawOpts(); tab("play"); runOne(); } });
$("ntable").addEventListener("change", e => { if (e.target.id.startsWith("c-")) { S.done[e.target.id.slice(2)] = e.target.checked; save(); score(); } });
function reportText() {
  return [`EDM ring simulator, report of ${new Date().toLocaleString("en-GB")}`, $("score").textContent, "", "checked | place | quantity | printed | calculated | 95% range | verdict | rings | first seed | date"].concat(ROWS.map(r => { const v = S.res[r.id]; return [S.done[r.id] ? "yes" : "no", r.where, r.text, r.paper, v ? shown(r, v) : "", v?.lo !== undefined ? `${fmt(v.lo)} to ${fmt(v.hi)}` : "", !v ? "" : v.few ? "too few rings" : v.ok ? "agrees" : "differs", v?.rings ?? "", v?.seed ?? "", v?.when ?? ""].join(" | "); }), "", "Notes:", S.notes || "(none)").join("\n");
}

// ---------------------------------------------------------------- checks by hand
let HANDED = {};
function drawHand() { $("cards").innerHTML = HAND.map(h => { const r = HANDED[h.id]; return `<article class="card"><h3>${h.title}</h3><div class="formula">${h.formula}</div><p>${h.text}</p><div class="pair"><div><span>By hand</span><b>${r ? fmt(r.hand, 4) : "…"} ${r ? `<span>${h.unit}</span>` : ""}</b></div><div>${h.handOnly ? "" : `<span>Tracking ${r ? r.ok ? '<span class="ok">agrees</span>' : '<span class="no">differs</span>' : ""}</span><b>${r ? fmt(Math.abs(r.sim) < 1e-9 ? 0 : r.sim, 4) : "…"} ${r ? `<span>${h.unit}</span>` : ""}</b>`}</div></div></article>`; }).join(""); }
async function runHand() { HANDED = {}; drawHand(); const t = performance.now(), p = clone(S.p); await run(HAND.map(h => ({ id: h.id, msg: { kind: "hand", id: h.id, p } })), (k, r) => { if (r) { HANDED[k.id] = r; drawHand(); } }).promise; const own = ["nc", "R0", "Lq", "Ld", "g"].some(k => p[k] !== DEFAULTS[k]); $("msgH").textContent = `${secs(t)}. ${own ? "Ring geometry from the playground." : "Ring of the paper."}`; }

function drawBend() {
  const T = bendTable(S.p, S.bend.seed, S.bend.pattern), x = (v, d = 2) => v.toFixed(d).replace("-", "−"), r = T[Math.min(S.bend.j, T.length - 1)], par = v => v < 0 ? `(${x(v)})` : x(v), name = j => (j % 2 ? "QD " : "QF ") + j;
  $("bend").innerHTML = `<div class="formula" style="margin-top:14px">${name(r.j)}: ${x(r.before)} − 2 · ${par(r.s)} + ${par(r.after)} = ${x(r.bend)} μm</div><p class="note">Divided by 2ℓK = ${x(r.f, 3)}, this gives d = <b>${x(r.found)} μm</b>. Directly from the tracking: the beams are at ${x(r.cw)} and ${x(r.ccw)} μm, their middle at ${x((r.cw + r.ccw)/2)} μm, and the magnetic center at ${x(r.center)} μm, so the true distance is <b>${x(r.true)} μm</b>.</p><p class="note">Over the whole ring: separation ${x(rms(T.map(t => t.s)), 1)} μm rms, true distance ${x(rms(T.map(t => t.true)), 1)} μm rms, error of Eq. (7) ${x(rms(T.map(t => t.found - t.true)))} μm rms.</p>
  <div class="scroll" style="max-height:420px;overflow-y:auto"><table><thead><tr><th>Quadrupole</th><th>s(j−1)</th><th>s(j)</th><th>s(j+1)</th><th>Bend</th><th>2ℓK</th><th>d from Eq. (7)</th><th>True d</th></tr></thead><tbody>${T.map(t => `<tr class="pick ${t === r ? "on" : ""}" data-j="${t.j}"><td>${name(t.j)}</td><td>${x(t.before)}</td><td>${x(t.s)}</td><td>${x(t.after)}</td><td>${x(t.bend)}</td><td>${x(t.f, 3)}</td><td class="v">${x(t.found)}</td><td class="v">${x(t.true)}</td></tr>`).join("")}</tbody></table></div>`;
}
$("bend").addEventListener("click", e => { const t = e.target.closest("tr.pick"); if (t) { S.bend.j = +t.dataset.j; save(); const b = $("bend").querySelector(".scroll"), y = b.scrollTop; drawBend(); $("bend").querySelector(".scroll").scrollTop = y; } });

/*GUIDE_UI*/
// ---------------------------------------------------------------- page
function drawOpts() { $("opts").innerHTML = OPTS.map(([k, n]) => `<label for="o-${k}"><input type="checkbox" id="o-${k}" ${S.o[k] ? "checked" : ""}>${n}</label>`).join(""); }
function tab(name) { S.tab = name; for (const b of document.querySelectorAll("nav button")) b.setAttribute("aria-selected", b.dataset.tab === name); for (const s of document.querySelectorAll("main > section")) s.hidden = s.id !== name; save(); $("tools").hidden = name === "check"; $("more").hidden = name !== "check"; if (name === "check") drawCheck(); if (name === "hand") { drawBend(); if (!Object.keys(HANDED).length) runHand(); } if (name === "play") { if (!ONE && !oneRun) runOne(); drawOne(); drawMany(); drawScan(); } }
document.querySelector("nav").addEventListener("click", e => { if (e.target.dataset?.tab) { tab(e.target.dataset.tab); history.replaceState?.(null, "", "#" + S.tab); } });
const num = (id, get, set, min = 0) => { $(id).value = get(); $(id).addEventListener("input", e => { const x = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(x) && x >= min) { set(x); save(); } }); };
function start(d) {
  merge(d); if (["check", "play", "numbers", "hand", "about"].includes(location.hash.slice(1))) S.tab = location.hash.slice(1);
  drawParams(); drawOpts(); $("opts").addEventListener("change", e => { S.o[e.target.id.slice(2)] = e.target.checked; save(); runOne(); });
  num("seed", () => S.seed, x => S.seed = Math.round(x)); num("rings", () => S.rings, x => S.rings = Math.min(2000, Math.round(x)), 2); num("nseed", () => S.nseed, x => S.nseed = Math.round(x)); num("bendS", () => S.bend.seed, x => { S.bend.seed = Math.round(x); drawBend(); });
  $("scanP").innerHTML = SCAN.map(([k, n]) => `<option value="${k}">${n}</option>`).join(""); $("scanP").value = S.scan.p; $("scanP").onchange = e => { const s = SCAN.find(x => x[0] === e.target.value); Object.assign(S.scan, { p: s[0], a: s[2], b: s[3] }); $("scanA").value = s[2]; $("scanB").value = s[3]; save(); };
  num("scanA", () => S.scan.a, x => S.scan.a = x); num("scanB", () => S.scan.b, x => S.scan.b = x); num("scanK", () => S.scan.k, x => S.scan.k = Math.min(20, Math.round(x)), 2); num("scanN", () => S.scan.n, x => S.scan.n = Math.min(500, Math.round(x)), 2);
  $("scanY").value = S.scan.y; $("scanY").onchange = e => { S.scan.y = e.target.value; save(); };
  $("nscale").value = S.nscale; $("nscale").onchange = e => { S.nscale = e.target.value; save(); drawNumbers(); }; $("notes").value = S.notes; $("notes").oninput = e => { S.notes = e.target.value; save(); };
  for (const id of ["dOne", "dMany", "dScan"]) $(id).addEventListener("toggle", () => { if ($(id).open) { drawOne(); drawMany(); drawScan(); } });
  $("paperValues").onclick = () => { S.p = { ...DEFAULTS, deflField: 1, deflRoll: 0.1 }; fillParams(); save(); runOne(); }; $("run1").onclick = runOne; $("next1").onclick = () => { S.seed++; $("seed").value = S.seed; save(); runOne(); }; $("runN").onclick = runMany; $("runS").onclick = runScan; $("runH").onclick = () => { runHand(); drawBend(); }; $("bendP").value = S.bend.pattern; $("bendP").onchange = e => { S.bend.pattern = e.target.value; save(); drawBend(); }; $("runAll").onclick = () => runExperiments(LISTED); $("report").onclick = () => copy(reportText(), $("msgR"));
  let sure = 0; $("clear").onclick = () => { if (Date.now() - sure > 4000) { sure = Date.now(); $("msgR").textContent = "Press again to clear all results and ticks."; return; } S.res = {}; S.done = {}; sure = 0; save(); drawNumbers(); $("msgR").textContent = "Cleared."; };
  $("code").innerHTML = [["engine", "Ring, tracking, closed orbit and corrections"], ["experiments", "Random errors and the calculation behind each number"], ["numbers", "List of the numbers, and the checks by hand"], ["bmad", "Export to Bmad"], ["guide", "Calculations of the first screen"], ["data", "Results stored with the paper"]].map(([k, n]) => `<details><summary>${n}</summary><button class="b small" type="button" data-code="${k}">Copy</button> <span class="note" id="m-${k}" role="status"></span><pre>${esc($("src-" + k).textContent.trim())}</pre></details>`).join("");
  $("code").onclick = e => { const k = e.target.dataset?.code; if (k) copy($("src-" + k).textContent.trim(), $("m-" + k)); };
  startCheck(); $("more").onclick = () => tab("play"); drawNumbers(); drawHand(); tab(S.tab); if (S.tab === "play") runOne(); requestAnimationFrame(() => scrollTo(0, 0));
  let w = innerWidth; const ro = new ResizeObserver(() => { if (innerWidth !== w) { w = innerWidth; if (S.tab === "play") { drawOne(); drawMany(); drawScan(); } if (S.tab === "check") drawCheck(); } }); ro.observe(document.body);
}
if (self.claude?.hot?.ready) self.claude.hot.ready(start); else start(self.claude?.hot?.data ?? {});
}
