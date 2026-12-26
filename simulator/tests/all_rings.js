// all_rings.js: the 200 rings of the paper, this program against the stored results of the C++ code.   node all_rings.js [part] [of parts] [results folder]
const D=__dirname+"/../", R=process.argv[4]||__dirname+"/../../results/", fs=require("fs"); Object.assign(globalThis, require(D+"experiments.js")); 
const csv=f=>{const [h,...r]=fs.readFileSync(R+f,"utf8").trim().split("\n").map(l=>l.trim().split(",")); return r.map(x=>Object.fromEntries(h.map((k,i)=>[k,+x[i]])));};
const k=+process.argv[2]||0, n=+process.argv[3]||1, P=p=>({...DEFAULTS,...p}), e={}, up=(c,a,b)=>{ (e[c]??=[]).push([Math.abs(a-b),Math.abs(b)]); };
const m=csv("misaligned.csv"), d=csv("deflectors.csv"); const T=Date.now();
for(let s=k;s<200;s+=n){
  const a=EXPERIMENTS.misaligned.run(P({}),s), r=m[s]; for(const [x,y] of [["D","D_whole"],["Ds","D_symmetric"],["Da","D_antisymmetric"],["wx","orbit_x_whole_um"],["wy","orbit_y_whole_um"],["two","D_difference"],["one","D_one_beam"],["dist","distance_um"],["edm","edm"]]) up(y,a[x],r[y]);
  if(true){ const p=P({deflField:1,deflRoll:0.1}), {q,M}=drawRing(p,s), z=d[s], f=M.measure(q); up("def f_CW",f.cw.f,z.f_CW); up("def D",f.D,z.D); M.correctDifference(q); up("def one",M.D(M.correctOneBeam(q)),z.D_one_beam); M.sn=0; up("def difference",M.D(M.correctDifference(q,1,5)),z.D_difference); M.correctSum(q,1e-4); const v=M.correctDifference(q,1,5); up("def sum",M.D(v),z.D_sum); up("def path_mm",rms2(...M.commonPath(v))*1e3,z.path_sum_mm); up("def coils",rms2(...[0,1].map(i=>sub(v[i],q[i])))*210,z.coils_sum_mT); }
}
for(const c in e) console.log(c.padEnd(20), e[c].length, "max |diff|", Math.max(...e[c].map(x=>x[0])).toExponential(1), " typical size", e[c].map(x=>x[1]).sort((a,b)=>a-b)[e[c].length>>1].toExponential(1)); console.log(Date.now()-T,"ms");
