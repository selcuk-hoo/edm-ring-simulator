// bmad.js: writes the ring of the playground as a Bmad lattice, so that it can be tracked with a code written by others.
// The file is one turn of an open line that starts on our closed orbit, at our momentum, with the spin along the beam.
// Bmad then shows whether (1) the orbit closes, (2) the spin stays in place horizontally, (3) the vertical spin gives the same f.
"use strict";
if (typeof module !== "undefined") Object.assign(globalThis, require("./engine.js"));
function bmadLattice(M, v, dir, pol = 1, eta = 0) {
  const H = M.ring(v, pol, eta), r = frozenSpin(H, dir, M.newton(pol, dir)), sy = dir > 0 ? -1 : 1, n = x => x.toPrecision(17);     // CW: the vertical axis of Bmad points down
  const pc = MC2*U0, k1 = H.g*BMC*C_LIGHT/pc, E0 = pc*BET0/H.R0, o = [
    `! ${dir > 0 ? "CW" : "CCW"} beam, one turn. Our code: f = ${r.f.toPrecision(10)} nrad/s`,
    `! Run:  tao -noinit -noplot -nostartup -lat THIS_FILE -command "pipe ele:orbit 1@0>>end|model; quit"`,
    `! f = ${sy < 0 ? "-" : ""}(second number of "spin") / t, in rad/s. The rounding error of Bmad is up to about 80 nrad/s, so use rings with a much larger f.`,
    "parameter[geometry]=open", "parameter[particle]=proton",
    "! Bmad uses a proton mass that differs by 5e-8; the momentum and the electric field are scaled so that the beam stays magic.",
    "p_magic = mass_of(proton)/sqrt(anomalous_moment_of(proton))", "beta_magic = p_magic/sqrt(p_magic^2 + mass_of(proton)^2)", `e_scale = p_magic*beta_magic/${n(pc*BET0)}`, "parameter[p0c] = p_magic", "beginning[beta_a]=30", "beginning[beta_b]=50",
    "bmad_com[rel_tol_adaptive_tracking]=1e-13", "bmad_com[abs_tol_adaptive_tracking]=1e-16", "bmad_com[max_num_runge_kutta_step]=1000000", "bmad_com[rel_tol_tracking]=1e-13", "bmad_com[abs_tol_tracking]=1e-16",
    "bmad_com[spin_tracking_on]=T", `bmad_com[electric_dipole_moment]=${eta}`, `D: drift, l=${H.Ld}`];
  const start = { x: r.q[0], px: r.q[2]/U0, y: sy*r.q[1], py: sy*r.q[3]/U0, z: 0, pz: r.delta, spin_x: 0, spin_y: 0, spin_z: 1 };
  for (const k in start) o.push(`particle_start[${k}]=${n(start[k])}`);
  for (let i = 0; i < H.nq; i++) { const e = E0*(1 + H.eps[i]), a = sy*e*Math.sin(H.roll[i]);
    o.push(`B${i}: sbend, l=${(2*Math.PI*H.R0/H.nq).toPrecision(15)}, g=${n(1/H.R0)}, dg=${n(-1/H.R0)}, b0_elec=e_scale*(${n(-e*Math.cos(H.roll[i]))}), a0_elec=e_scale*(${n(-a)}), a1_elec=e_scale*(${n(a/H.R0)}), r0_elec=1, exact_multipoles=vertically_pure, tracking_method=runge_kutta, spin_tracking_method=tracking, mat6_calc_method=tracking`); }
  for (let i = 0; i < H.nq; i++) o.push(`Q${i}: quadrupole, l=${H.Lq}, k1=${n(sy*(i % 2 ? -1 : 1)*k1*(1 + H.dG[i]))}, x_offset=${n(H.dx[i])}, y_offset=${n(sy*H.dy[i])}, tilt=${n(sy*H.qr[i])}, tracking_method=runge_kutta, spin_tracking_method=tracking, mat6_calc_method=tracking`);
  const el = []; for (let k = 0; k < H.nc; k++) el.push(`B${2*k}`, "D", `Q${2*k}`, "D", `B${2*k + 1}`, "D", `Q${2*k + 1}`, "D");
  const N = el.length, line = el.map((_, m) => el[dir > 0 ? (1 + m) % N : (N - m) % N]), rows = []; for (let i = 0; i < N; i += 12) rows.push(line.slice(i, i + 12).join(","));
  o.push("RING: line=(" + rows.join(",&\n  ") + ")", "use, RING"); return { text: o.join("\n") + "\n", f: r.f };
}
if (typeof module !== "undefined") module.exports = { bmadLattice };
