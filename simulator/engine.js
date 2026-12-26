// engine.js: beam and spin tracking in the ring, and the orbit corrections with one and two beams.
// Written with the help of the AI tool Claude (Anthropic), 2026-12-25. No libraries.
//
// Units: length m, angle rad. u = p/(mc). e = qE/(mc²) and b = qB/(mc) [1/m]. Time as ct [m].
// Local axes: x outward, s along the motion of the beam dir = +1, y = x × s (right-handed in this order). dir = +1 is called CW, dir = -1 CCW;
// the names depend on whether the ring is seen from above or from below, and have no influence on the size of any result.
// Order: cell k = deflector 2k, drift, QF 2k, drift, deflector 2k+1, drift, QD 2k+1, drift.
"use strict";

const A_P = 1.792847356;   // anomalous magnetic moment of the proton
const MC2 = 938.272046e6;   // proton rest energy [eV]
const C_LIGHT = 299792458;   // speed of light [m/s]
const BMC = MC2/C_LIGHT;   // mc/q [T m]
const U0 = 1/Math.sqrt(A_P);   // magic momentum, p/(mc)
const GAM0 = Math.hypot(1, U0), BET0 = U0/GAM0;
const ETA_EDM = 1.88e-15;   // d_p ~ 1e-29 e cm

// ---------------------------------------------------------------- ring
// o: geometry and arrays of errors. An array that is not given is zero.
function makeRing(o = {}) {
  const nc = o.nc ?? 24, nq = 2*nc, z = () => new Float64Array(nq), d = a => a ? Float64Array.from(a) : z();
  const roll = d(o.roll);
  return { nc, nq, R0: o.R0 ?? 95.49, Lq: o.Lq ?? 0.4, Ld: o.Ld ?? 1.88, g: (o.g ?? 0.21)/BMC, eta: o.eta ?? 0,
    stepsDefl: o.stepsDefl ?? 24, stepsQuad: o.stepsQuad ?? 8, edge: o.edge ?? 1,
    dx: d(o.dx), dy: d(o.dy),   // position of the magnetic center of each quadrupole [m]
    dG: d(o.dG), qr: d(o.qr),   // gradient error (relative), quadrupole roll [rad]
    eps: d(o.eps), roll, cosR: roll.map(Math.cos), sinR: roll.map(Math.sin),   // deflector field error (relative), deflector roll [rad]
    bx: d(o.bx).map(v => v/BMC), by: d(o.by).map(v => v/BMC), bs: d(o.bs).map(v => v/BMC) };   // stray field in each deflector [T]
}
function circumference(H) { return 2*Math.PI*H.R0 + 4*H.nc*H.Ld + 2*H.nc*H.Lq; }

// Deflector: cylindrical capacitor, the field falls as 1/R; the roll is about the beam axis.
let _phi = 0, _ex = 0, _ey = 0;
function deflectorField(H, i, x, y) {
  const e0 = -BET0*BET0*GAM0/H.R0*(1 + H.eps[i]), c = H.cosR[i], s = H.sinR[i];
  const xp = x*c + y*s, E = e0*H.R0/(H.R0 + xp);
  _phi = -e0*H.R0*Math.log1p(xp/H.R0); _ex = E*c; _ey = E*s;
}

// Thomas-BMT: dS/d(ct) = O x S. e, b: electric and magnetic field; eta: EDM.
let _Ox = 0, _Os = 0, _Oy = 0;
function bmt(gam, ux, us, uy, ex, es, ey, bx, bs, by, eta) {
  const Bx = ux/gam, Bs = us/gam, By = uy/gam;                                    // beta
  const cx = Bs*ey - By*es, cs = By*ex - Bx*ey, cy = Bx*es - Bs*ex;               // beta x E
  const ub = ux*bx + us*bs + uy*by, k1 = A_P + 1/gam, k2 = A_P/(gam*(gam + 1))*ub, k3 = A_P + 1/(gam + 1);
  _Ox = -(k1*bx - k2*ux - k3*cx); _Os = -(k1*bs - k2*us - k3*cs); _Oy = -(k1*by - k2*uy - k3*cy);
  if (eta !== 0) {
    const mx = Bs*by - By*bs, ms = By*bx - Bx*by, my = Bx*bs - Bs*bx, be = Bx*ex + Bs*es + By*ey, k4 = gam/(gam + 1)*be;
    _Ox -= 0.5*eta*(ex + mx - k4*Bx); _Os -= 0.5*eta*(es + ms - k4*Bs); _Oy -= 0.5*eta*(ey + my - k4*By);
  }
}
// Derivatives. v = [x, y, ux, uy, Sx, Ss, Sy, ct]
let _H = null, _i = 0, _W = 0, _yon = 1, _gr = 0, _dx = 0, _dy = 0, _gam = 0, _c2 = 1, _s2 = 0;
function dDeflector(v, d) {   // inside a deflector, per angle
  const H = _H, i = _i; deflectorField(H, i, v[0], v[1]);
  const gam = _W - _phi, ex = _ex, ey = _ey, ux = v[2], uy = v[3], us = _yon*Math.sqrt(gam*gam - 1 - ux*ux - uy*uy);
  const R = H.R0 + v[0], dt = R*gam/us, bx = H.bx[i], by = H.by[i], bs = H.bs[i];
  d[0] = R*ux/us; d[1] = R*uy/us;
  d[2] = us + dt*(ex + (us*by - uy*bs)/gam); d[3] = dt*(ey + (ux*bs - us*bx)/gam);
  bmt(gam, ux, us, uy, ex, 0, ey, bx, bs, by, H.eta);
  const Sx = v[4], Ss = v[5], Sy = v[6];
  d[4] = dt*(_Os*Sy - _Oy*Ss) + Ss; d[5] = dt*(_Oy*Sx - _Ox*Sy) - Sx; d[6] = dt*(_Ox*Ss - _Os*Sx); d[7] = dt;
}
function dStraight(v, d) {   // quadrupole and drift, per length
  const gam = _gam, ux = v[2], uy = v[3], us = _yon*Math.sqrt(gam*gam - 1 - ux*ux - uy*uy), dt = gam/us;
  d[0] = ux/us; d[1] = uy/us; d[7] = dt;
  if (_gr === 0) { d[2] = d[3] = d[4] = d[5] = d[6] = 0; return; }
  const X = v[0] - _dx, Y = v[1] - _dy, bx = _gr*(Y*_c2 - X*_s2), by = _gr*(X*_c2 + Y*_s2);
  d[2] = dt*us*by/gam; d[3] = -dt*us*bx/gam;
  bmt(gam, ux, us, uy, 0, 0, 0, bx, 0, by, _H.eta);
  const Sx = v[4], Ss = v[5], Sy = v[6];
  d[4] = dt*(_Os*Sy - _Oy*Ss); d[5] = dt*(_Oy*Sx - _Ox*Sy); d[6] = dt*(_Ox*Ss - _Os*Sx);
}
const _k1 = new Float64Array(8), _k2 = new Float64Array(8), _k3 = new Float64Array(8), _k4 = new Float64Array(8), _t = new Float64Array(8);
function rk4(f, v, h, n) {   // fourth-order Runge-Kutta
  for (let s = 0; s < n; s++) {
    f(v, _k1); for (let j = 0; j < 8; j++) _t[j] = v[j] + h/2*_k1[j];
    f(_t, _k2); for (let j = 0; j < 8; j++) _t[j] = v[j] + h/2*_k2[j];
    f(_t, _k3); for (let j = 0; j < 8; j++) _t[j] = v[j] + h*_k3[j];
    f(_t, _k4); for (let j = 0; j < 8; j++) v[j] += h/6*(_k1[j] + 2*_k2[j] + 2*_k3[j] + _k4[j]);
  }
}
// Edge of a deflector: the kinetic energy changes by the potential, and the longitudinal fringe field also turns the spin.
function crossEdge(H, v, dphi) {
  const gm = _gam - 0.5*dphi, us = _yon*Math.sqrt(gm*gm - 1 - v[2]*v[2] - v[3]*v[3]), I = -dphi/us, k = A_P + 1/(gm + 1);
  if (H.edge === 1) {
    const rx = -k*v[3]*I, ry = k*v[2]*I, Sx = v[4], Ss = v[5], Sy = v[6];
    v[4] += -ry*Ss; v[5] += ry*Sx - rx*Sy; v[6] += rx*Ss;
  }
  _gam -= dphi;
}
function deflector(H, i, v) {
  _i = i; deflectorField(H, i, v[0], v[1]); if (H.edge) crossEdge(H, v, _phi);
  _W = _gam + _phi; rk4(dDeflector, v, _yon*Math.PI/H.nc/H.stepsDefl, H.stepsDefl);
  deflectorField(H, i, v[0], v[1]); _gam = _W - _phi; if (H.edge) crossEdge(H, v, -_phi);
}
function straight(v, L, gr, dx, dy, roll, n) {
  _gr = gr; _dx = dx; _dy = dy; _c2 = Math.cos(2*roll); _s2 = Math.sin(2*roll); rk4(dStraight, v, _yon*L/n, n);
}
let turnCounter = 0;
// One turn. v: [x, y, ux, uy, Sx, Ss, Sy, ct]; gam: energy. orbit: x, y in each quadrupole (average of entrance and exit)
function oneTurn(H, dir, gam, v, orbit, count = 8*H.nc) {
  _H = H; _yon = dir; _gam = gam; turnCounter++; const N = 8*H.nc;
  for (let m = 0; m < count; m++) {
    const id = dir > 0 ? (1 + m) % N : (N - m) % N, k = id >> 3, e = id & 7;
    if (e === 0 || e === 4) deflector(H, 2*k + (e >> 2), v);
    else if (e === 2 || e === 6) {
      const q = 2*k + (e === 6 ? 1 : 0), x0 = v[0], y0 = v[1];
      straight(v, H.Lq, (e === 2 ? 1 : -1)*H.g*(1 + H.dG[q]), H.dx[q], H.dy[q], H.qr[q], H.stepsQuad);
      if (orbit) { orbit[2*q] = 0.5*(x0 + v[0]); orbit[2*q + 1] = 0.5*(y0 + v[1]); }
    } else straight(v, H.Ld, 0, 0, 0, 0, 1);
  }
}
function startAt(q4, delta, dir) { const v = new Float64Array(8); v.set(q4); v[5] = dir; return [v, Math.hypot(1, U0*(1 + delta))]; }

// ---------------------------------------------------------------- closed orbit and spin
function turnMatrix(H, dir, h = 1e-6) {
  const M = []; for (let i = 0; i < 4; i++) M.push(new Float64Array(4));
  for (let j = 0; j < 4; j++) {
    const a = [0, 0, 0, 0], b = [0, 0, 0, 0]; a[j] = h; b[j] = -h; const [p, g] = startAt(a, 0, dir), [n] = startAt(b, 0, dir);
    oneTurn(H, dir, g, p); oneTurn(H, dir, g, n); for (let i = 0; i < 4; i++) M[i][j] = (p[i] - n[i])/(2*h);
  }
  return M;
}
function inverse(M) {
  const n = M.length, A = M.map((r, i) => [...r, ...M.map((_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c]; for (let k = 0; k < 2*n; k++) A[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; for (let k = 0; k < 2*n; k++) A[r][k] -= f*A[c][k]; }
  }
  return A.map(r => r.slice(n));
}
// If the focusing is unstable (|trace| > 2 in one plane), there is no beam: the matrix, and every result, becomes NaN.
function newtonMatrix(H, dir) { const J = turnMatrix(H, dir); if (!(Math.abs(J[0][0] + J[2][2]) < 2 && Math.abs(J[1][1] + J[3][3]) < 2)) return J.map(r => r.map(() => NaN)); return inverse(J.map((r, i) => r.map((v, j) => (i === j) - v))); }

// Closed orbit (the path that repeats every turn), and the spin precession of one turn on it
function closedOrbit(H, dir, delta, T, q0) {
  // The spin is sensitive to the vertical position (3e-3 nrad/s for 1e-16 m), so y is converged to rounding level; x is limited to ~1e-14 m.
  let q = q0 ? q0.slice() : [0, 0, 0, 0], v, g, miss = Infinity;
  for (let n = 0; n < 14; n++) {
    [v, g] = startAt(q, delta, dir); oneTurn(H, dir, g, v);
    const r = [v[0] - q[0], v[1] - q[1], v[2] - q[2], v[3] - q[3]], bx = Math.max(Math.abs(r[0]), Math.abs(r[2])), by = Math.max(Math.abs(r[1]), Math.abs(r[3])); miss = Math.max(bx, by);
    if ((bx < 2e-14 + 1e-13*Math.abs(q[0]) && by < 1e-18 + 5e-16*Math.abs(q[1])) || !(bx < 10)) break;
    for (let i = 0; i < 4; i++) q[i] += T[i][0]*r[0] + T[i][1]*r[1] + T[i][2]*r[2] + T[i][3]*r[3];
  }
  const t = v[7]/C_LIGHT; return { q, f: v[6]/t, w: v[4]*dir/t, T: t, miss };   // f: vertical, w: horizontal spin precession [rad/s]; miss: by how much the orbit fails to close
}
// The momentum of the beam is adjusted so that its spin does not turn horizontally (feedback of the experiment).
// from: an earlier result for a similar ring, used only as the first guess.
function frozenSpin(H, dir, T, from) {
  T = T ?? newtonMatrix(H, dir); let d0 = from ? from.delta : 0, a = closedOrbit(H, dir, d0, T, from?.q), slope = from?.slope;
  let d1 = slope && Math.abs(a.w) > 1e-10 ? d0 - a.w/slope : d0 + 1e-7, b = closedOrbit(H, dir, d1, T, a.q);
  for (let n = 0; n < 8 && Math.abs(b.w) > 1e-10 && b.w !== a.w; n++) {
    slope = (b.w - a.w)/(d1 - d0); const d2 = d1 - b.w/slope; d0 = d1; a = b; d1 = d2; b = closedOrbit(H, dir, d1, T, a.q);
  }
  const orbit = new Float64Array(2*H.nq), [v, g] = startAt(b.q, d1, dir); oneTurn(H, dir, g, v, orbit);
  // A result counts only if the orbit closes and the spin is frozen. In normal rings: 1e-14 m and 1e-8 rad/s.
  const ok = b.miss < 1e-11 && Math.abs(b.w) < 1e-5;
  return { ok, miss: b.miss, f: ok ? b.f*1e9 : NaN, w: b.w, delta: d1, q: b.q, T: b.T, slope, orbit };   // f [nrad/s]
}
function twoBeams(H, T) { const cw = frozenSpin(H, 1, T?.[1]), ccw = frozenSpin(H, -1, T?.[-1]); return { cw, ccw, D: (cw.f - ccw.f)/2 }; }
// Optics of one cell of the ideal ring: beta functions along the cell, and the tunes. Starts at the exit of a deflector.
function optics(H, dir) {
  const h = 1e-6, P = [];   // P[j]: positions of the particle that starts with only coordinate j displaced
  for (let j = 0; j < 4; j++) {
    const q = [0, 0, 0, 0]; q[j] = h; const [v, g] = startAt(q, 0, dir), L = []; let s = 0; _H = H; _yon = dir; _gam = g;
    const put = type => L.push({ s, type, x: v[0]/h, y: v[1]/h, ux: v[2]/h, uy: v[3]/h }); put("");
    for (let m = 0; m < 8; m++) {
      const e = dir > 0 ? (1 + m) % 8 : (8 - m) % 8;
      if (e % 4 === 0) {                                      // deflector, in slices
        const ang = Math.PI/H.nc, n = 12; deflectorField(H, 0, v[0], v[1]); crossEdge(H, v, _phi); _i = 0; _W = _gam + _phi;
        for (let k = 0; k < n; k++) { rk4(dDeflector, v, dir*ang/n/4, 4); s += ang*H.R0/n; put("deflector"); }
        deflectorField(H, 0, v[0], v[1]); _gam = _W - _phi; crossEdge(H, v, -_phi);
      } else {
        const quad = e === 2 || e === 6, len = quad ? H.Lq : H.Ld, n = 6;
        for (let k = 0; k < n; k++) { straight(v, len/n, quad ? (e === 2 ? 1 : -1)*H.g : 0, 0, 0, 0, 4); s += len/n; put(e === 2 ? "QF" : e === 6 ? "QD" : "drift"); }
      }
    }
    P.push(L);
  }
  const n = P[0].length - 1, out = { s: P[0].map(o => o.s), type: P[0].map(o => o.type), beta: {}, Q: {} };
  for (const [c, u, j] of [["x", "ux", 0], ["y", "uy", 1]]) {
    const a = P[j][n][c], b = P[j + 2][n][c]*U0, dd = P[j + 2][n][u]*1, cs = (a + dd)/2, sn = Math.sign(b)*Math.sqrt(1 - cs*cs), be = b/sn, al = (a - dd)/(2*sn);
    out.beta[c] = P[j].map((o, k) => { const m1 = o[c], m2 = P[j + 2][k][c]*U0; return m1*m1*be - 2*m1*m2*al + m2*m2*(1 + al*al)/be; });
    out.Q[c] = H.nc*Math.acos(cs)/(2*Math.PI);
  }
  return out;
}

// ---------------------------------------------------------------- linear algebra (arrays of rows)
// Singular value decomposition A = U diag(s) V^T (one-sided Jacobi)
function svd(A) {
  const m = A.length, n = A[0].length, U = [], V = [];
  for (let j = 0; j < n; j++) { U.push(Float64Array.from({ length: m }, (_, i) => A[i][j])); const e = new Float64Array(n); e[j] = 1; V.push(e); }
  for (let rounds = 0; rounds < 60; rounds++) {
    let worst = 0;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      const a = U[p], b = U[q]; let x = 0, y = 0, z = 0; for (let i = 0; i < m; i++) { x += a[i]*a[i]; y += b[i]*b[i]; z += a[i]*b[i]; }
      const k = Math.abs(z)/Math.sqrt(x*y || 1); if (k < 1e-15) continue; worst = Math.max(worst, k);
      const t0 = (y - x)/(2*z), t = Math.sign(t0 || 1)/(Math.abs(t0) + Math.sqrt(1 + t0*t0)), c = 1/Math.sqrt(1 + t*t), s = c*t;
      for (let i = 0; i < m; i++) { const u = a[i]; a[i] = c*u - s*b[i]; b[i] = s*u + c*b[i]; }
      const g = V[p], h = V[q]; for (let i = 0; i < n; i++) { const u = g[i]; g[i] = c*u - s*h[i]; h[i] = s*u + c*h[i]; }
    }
    if (worst < 1e-14) break;
  }
  const s = U.map(u => Math.sqrt(u.reduce((t, x) => t + x*x, 0))), order = s.map((_, i) => i).sort((i, j) => s[j] - s[i]);
  return { s: order.map(i => s[i]), U: order.map(i => s[i] > 0 ? U[i].map(x => x/s[i]) : U[i]), V: order.map(i => V[i]) };   // U[k], V[k]: k-th column
}
// Pseudoinverse: singular values below cut * largest are dropped. scale: columns are first brought to unit length.
function pseudoInverse(A, cut, scale = false) {
  const n = A[0].length, len = new Float64Array(n).fill(1);
  if (scale) for (let j = 0; j < n; j++) len[j] = Math.sqrt(A.reduce((t, r) => t + r[j]*r[j], 0));
  const { s, U, V } = svd(A.map(r => r.map((v, j) => v/len[j]))), P = []; for (let i = 0; i < n; i++) P.push(new Float64Array(A.length));
  s.forEach((x, k) => { if (x <= cut*s[0]) return; for (let i = 0; i < n; i++) { const c = V[k][i]/x/len[i]; for (let j = 0; j < A.length; j++) P[i][j] += c*U[k][j]; } });
  return P;
}
const mul = (A, v) => A.map(r => { let t = 0; for (let j = 0; j < r.length; j++) t += r[j]*v[j]; return t; });
const column = (orbit, i) => Array.from({ length: orbit.length/2 }, (_, q) => orbit[2*q + i]);
const sub = (a, b) => a.map((v, j) => v - b[j]), add = (a, b) => a.map((v, j) => v + b[j]);
const rms = a => Math.sqrt(a.reduce((t, v) => t + v*v, 0)/a.length), mean = a => a.reduce((t, v) => t + v, 0)/a.length;
const demean = a => { const m = mean(a); return a.map(v => v - m); };
const rms2 = (...d) => rms([].concat(...d));   // two planes together

// ---------------------------------------------------------------- response matrices (ideal ring, by tracking)
// R[plane][dir]: change of the orbit when a quadrupole center moves by 1 um. The ring repeats nc times: two quadrupoles are tracked, the others follow by shifting.
const _cache = new Map();
function responses(geo) {
  const key = JSON.stringify([geo.nc, geo.R0, geo.Lq, geo.Ld, geo.g, geo.stepsDefl, geo.stepsQuad]); if (_cache.has(key)) return _cache.get(key);
  const H0 = makeRing(geo), nq = H0.nq, h = 1e-6, R = [{}, {}], T = { 1: newtonMatrix(H0, 1), [-1]: newtonMatrix(H0, -1) }, empty = {};
  for (const b of [1, -1]) { empty[b] = frozenSpin(H0, b, T[b]).orbit; for (const i of [0, 1]) R[i][b] = Array.from({ length: nq }, () => new Float64Array(nq)); }
  for (const i of [0, 1]) for (const j of [0, 1]) {
    const v = new Float64Array(nq); v[j] = h; const H = makeRing({ ...geo, [i ? "dy" : "dx"]: v });
    for (const b of [1, -1]) { const y = frozenSpin(H, b, T[b]).orbit; for (let q = 0; q < nq; q++) for (let k = 0; k < nq/2; k++) R[i][b][(q + 2*k) % nq][j + 2*k] = (y[2*q + i] - empty[b][2*q + i])/h; }
  }
  const o = { R, oneBeam: {}, diff: [0, 1].map(i => pseudoInverse(R[i][1].map((r, q) => r.map((v, j) => v - R[i][-1][q][j])), 1e-6, true)) };   // 1e-6: only the common shift of all quadrupoles is left out, for any gradient
  _cache.set(key, o); return o;
}

// ---------------------------------------------------------------- machine: one ring with its errors and corrections
class Machine {
  // geo: geometry; h: arrays of errors {dG, qr, eps, roll, bpm:[x,y], beamDiff:[x,y], bx, by, bs}; sn: BPM noise [m]; random(): unit normal random numbers
  constructor(geo, h, sn, random) {
    this.last = {}; this.geo = geo; this.h = h; this.sn = sn; this.rnd = random; this.K = responses(geo); this.nq = 2*(geo.nc ?? 24); this.T = {};
    const z = () => new Array(this.nq).fill(0); for (const k of ["dG", "qr", "eps", "roll", "bx", "by", "bs"]) h[k] ??= z(); h.bpm ??= [z(), z()]; h.beamDiff ??= [z(), z()];
  }
  ring(v, pol = 1, eta = 0) { const h = this.h, g = this.geo; return makeRing({ ...g, g: pol*(g.g ?? 0.21), eta, dx: v[0], dy: v[1], dG: h.dG, qr: h.qr, eps: h.eps, roll: h.roll, bx: h.bx, by: h.by, bs: h.bs }); }
  newton(pol, b) { return this.T[[pol, b]] ??= newtonMatrix(this.ring([new Array(this.nq).fill(0), new Array(this.nq).fill(0)], pol), b); }
  refresh() { this.T = {}; }
  measure(v, pol = 1, eta = 0) {   // both beams: f, D, orbits
    const H = this.ring(v, pol, eta), L = this.last, a = L[[pol, 1]] = frozenSpin(H, 1, this.newton(pol, 1), L[[pol, 1]]), b = L[[pol, -1]] = frozenSpin(H, -1, this.newton(pol, -1), L[[pol, -1]]);
    return { D: (a.f - b.f)/2, S: (a.f + b.f)/2, cw: a, ccw: b, y: { 1: [column(a.orbit, 0), column(a.orbit, 1)], [-1]: [column(b.orbit, 0), column(b.orbit, 1)] } };
  }
  D(v, pol = 1, eta = 0) { return this.measure(v, pol, eta).D; }
  noise() { const o = [[], []]; for (let q = 0; q < this.nq; q++) for (const i of [0, 1]) o[i].push(this.sn ? this.sn*this.rnd() : 0); return o; }   // one reading of all BPMs, [horizontal, vertical]
  separation(v, pol = 1) { const { y } = this.measure(v, pol), a = this.noise(), b = this.noise(); return [0, 1].map(i => y[1][i].map((x, q) => x + a[i][q] - y[-1][i][q] - b[i][q] + this.h.beamDiff[i][q])); }
  // 1) difference of the two beams: find the 48 center shifts that explain the separation, and undo them
  correctDifference(v, pol = 1, steps = 3) { for (let n = 0; n < steps; n++) { const s = this.separation(v, pol); v = [0, 1].map(i => sub(v[i], mul(this.K.diff[i], s[i]).map(x => pol*x))); } return v; }
  // 2) one beam (CCW): minimize the BPM reading; small singular values are dropped
  correctOneBeam(v, cut = 0.03, steps = 3) {
    const P = this.K.oneBeam[cut] ??= [0, 1].map(i => pseudoInverse(this.K.R[i][-1], cut));
    for (let n = 0; n < steps; n++) { const { y } = this.measure(v), g = this.noise(); v = [0, 1].map(i => sub(v[i], mul(P[i], y[-1][i].map((x, q) => x + this.h.bpm[i][q] + g[i][q])))); } return v;
  }
  commonPath(v) { const { y } = this.measure(v); return [0, 1].map(i => y[1][i].map((x, q) => (x + y[-1][i][q])/2)); }
  centerDistance(v) { return rms2(...this.commonPath(v).map((c, i) => sub(c, v[i]))); }   // from the middle of the two beams to the magnetic centers [m]
  // 3) sum: bring the common path back to the axis with the deflector field (horizontal) and a small roll (vertical)
  correctSum(v, size, offset = 1e-4, rounds = 3) {   // size: expected rms of the relative field error and of the roll [rad]; one number if they are equal
    const A = this.K.sum ??= sumResponse(this.geo); const sn = this.sn; this.sn = 0; v = this.correctDifference(v, 1, 5);
    for (let n = 0; n < rounds; n++) {
      for (const i of [0, 1]) {
        const sd = Array.isArray(size) ? size[i] : size, m = add(this.commonPath(v)[i], this.h.bpm[i]), { s, U, V } = A[i], d = new Array(this.nq).fill(0);
        s.forEach((x, k) => { let c = 0; for (let q = 0; q < this.nq; q++) c += U[k][q]*m[q]; c *= x*sd*sd/((x*sd)**2 + offset**2); for (let j = 0; j < this.nq; j++) d[j] -= V[k][j]*c; });
        const e = i ? "roll" : "eps"; this.h[e] = add(this.h[e], demean(d));
      }
      this.refresh(); v = this.correctDifference(v, 1, 4);
    }
    this.sn = sn; return v;
  }
}
// Deflector error -> common path (with the quadrupole centers brought to the beams each time), decomposed by SVD
function sumResponse(geo) {
  const nq = 2*(geo.nc ?? 24), z = () => new Array(nq).fill(0);
  return [0, 1].map(i => {
    const A = Array.from({ length: nq }, () => new Float64Array(nq));
    for (const j of [0, 1]) {
      let e = z(); e[j] = 1e-6; e = demean(e); const M = new Machine(geo, { [i ? "roll" : "eps"]: e }, 0, null), x = M.commonPath(M.correctDifference([z(), z()], 1, 4))[i];
      for (let q = 0; q < nq; q++) for (let k = 0; k < nq/2; k++) A[(q + 2*k) % nq][j + 2*k] = x[q]/1e-6;
    }
    return svd(A);
  });
}

// ---------------------------------------------------------------- oscillating particle
// Vertical spin rate of a particle that oscillates around the closed orbit with the given emittance, minus the rate on the closed orbit [nrad/s]
function oscillation(H, dir, T, plane, emittance, phase, N = 300) {
  const r = frozenSpin(H, dir, T), J = turnMatrix(H, dir), i = plane, a11 = J[i][i], a12 = J[i][i + 2], a22 = J[i + 2][i + 2];
  const c = (a11 + a22)/2, s = Math.sign(a12)*Math.sqrt(1 - c*c), be = a12/s*U0, al = (a11 - a22)/(2*s);
  const kick = [0, 0, 0, 0]; kick[i] = Math.sqrt(2*emittance*be)*Math.cos(phase); kick[i + 2] = -Math.sqrt(2*emittance/be)*(al*Math.cos(phase) + Math.sin(phase))*U0;
  let sumW = 0; const w = Array.from({ length: N }, (_, n) => { const t = (n + 0.5)/N, p = Math.exp(-1/(t*(1 - t))); sumW += p; return p; });
  const follow = d => { const k = closedOrbit(H, dir, d, T, r.q), [v, g] = startAt(k.q.map((x, j) => x + kick[j]), d, dir); let y0 = 0, x0 = 0, F = 0, W = 0; for (let n = 0; n < N; n++) { oneTurn(H, dir, g, v); F += w[n]*(v[6] - y0); W += w[n]*(v[4] - x0); y0 = v[6]; x0 = v[4]; } const t = v[7]/C_LIGHT/N*sumW; return [F/t*1e9, W/t]; };
  let d0 = r.delta, a = follow(d0), d1 = d0 + 1e-7, b = follow(d1); for (let n = 0; n < 2 && b[1] !== a[1]; n++) { const d2 = d1 - b[1]*(d1 - d0)/(b[1] - a[1]); d0 = d1; a = b; d1 = d2; b = follow(d1); }
  return b[0] - r.f;
}

// ---------------------------------------------------------------- random numbers
// The generator of the paper's Python code: numpy.random.default_rng([a, b]) with its normal random numbers (SeedSequence, PCG64, ziggurat method).
// Therefore ring number 117 on this page is ring number 117 of the paper. Algorithms: numpy 2, BSD license.
const B64 = (1n << 64n) - 1n, B128 = (1n << 128n) - 1n, PCG_MULT = 2549297995355413924n << 64n | 4865540595714422341n;
function seedNumbers(entropy) {                        // SeedSequence: up to four integers -> four 64-bit numbers
  let h = 0x43b0d7e5; const hash = v => { v = (v ^ h) >>> 0; h = Math.imul(h, 0x931e8875) >>> 0; v = Math.imul(v, h) >>> 0; return (v ^ v >>> 16) >>> 0; };
  const mix = (x, y) => { const r = (Math.imul(0xca01f9dd, x) - Math.imul(0x4973f715, y)) >>> 0; return (r ^ r >>> 16) >>> 0; };
  const p = [0, 1, 2, 3].map(i => hash(entropy[i] ?? 0));
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (a !== b) p[b] = mix(p[b], hash(p[a]));
  let g = 0x8b51f9dd; const w = Array.from({ length: 8 }, (_, i) => { let v = (p[i % 4] ^ g) >>> 0; g = Math.imul(g, 0x58f38ded) >>> 0; v = Math.imul(v, g) >>> 0; return BigInt((v ^ v >>> 16) >>> 0); });
  return [0, 2, 4, 6].map(i => w[i] | w[i + 1] << 32n);
}
const ZIG = (() => {                                   // the 256 layers of the ziggurat, each with the same area
  const r = 3.6541528853610087963519472518, x = new Float64Array(257), f = t => Math.exp(-0.5*t*t), area = 0.004928673233974658;
  x[256] = area/f(r); x[255] = r; for (let i = 254; i > 0; i--) x[i] = Math.sqrt(-2*Math.log(area/x[i + 1] + f(x[i + 1]))); return { r, x, f };
})();
function makeRandom(...seeds) {                        // returns a function that gives normal random numbers with mean 0 and rms 1
  const [s1, s0, i1, i0] = seedNumbers(seeds), inc = ((i1 << 64n | i0) << 1n | 1n) & B128, step = () => { state = (state*PCG_MULT + inc) & B128; };
  let state = 0n; step(); state = (state + (s1 << 64n | s0)) & B128; step();
  const bits = () => { step(); const v = (state >> 64n ^ state) & B64, n = state >> 122n; return (v >> n | v << (64n - n)) & B64; }, uniform = () => Number(bits() >> 11n)/9007199254740992;
  const normal = () => {
    for (;;) {
      const b = bits(), i = Number(b & 255n), sign = b & 256n ? -1 : 1, m = Number(b >> 9n & 0xfffffffffffffn), layer = i || 256, x = m*ZIG.x[layer]/4503599627370496;      // layer 0 is the one with the tail
      if (m < Math.floor((i ? ZIG.x[i - 1] : ZIG.r)/ZIG.x[layer]*4503599627370496)) return sign*x;
      if (i === 0) for (;;) { const t = -Math.log1p(-uniform())/ZIG.r, y = -Math.log1p(-uniform()); if (2*y > t*t) return (BigInt(m) >> 8n & 1n ? -1 : 1)*(ZIG.r + t); }
      if ((ZIG.f(ZIG.x[i - 1]) - ZIG.f(ZIG.x[i]))*uniform() + ZIG.f(ZIG.x[i]) < Math.exp(-0.5*x*x)) return sign*x;
    }
  };
  normal.uniform = uniform; return normal;                 // uniform: between 0 and 1
}

if (typeof module !== "undefined") module.exports = { A_P, MC2, C_LIGHT, BMC, U0, GAM0, BET0, ETA_EDM, makeRing, circumference, oneTurn, startAt, turnMatrix, newtonMatrix, closedOrbit, frozenSpin, twoBeams, optics, svd, pseudoInverse, mul, column, sub, add, rms, rms2, mean, demean, responses, Machine, sumResponse, oscillation, makeRandom, turnCount: () => turnCounter };
