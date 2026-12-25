"""reference.py: results of the paper code for four rings, together with all their random errors -> reference.json. Then run: node compare.js
Written with the help of the AI tool Claude (Anthropic)."""
import json, os, sys
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(D, "..", "..", "paper_code"))
from ring import *
out = []
for seed, sd, B in ((0, 0.0, 0.0), (1, 1e-4, 0.0), (2, 1e-4, 0.0), (3, 1e-4, 1e-9)):
    r = np.random.default_rng([92, seed]); b = [demean(x) if i == 2 else x for i, x in enumerate(r.normal(0, B, (3, NQ)))]; M = Machine(sd, seed, noise=0.0, br=b[0], bz=b[1], bs=b[2]); q = M.q
    errors = dict(q=q.T.tolist(), dG=M.dG.tolist(), qr=M.qr.tolist(), eps=M.eps.tolist(), roll=M.roll.tolist(), bpm=M.offset.T.tolist(), bx=b[0].tolist(), by=b[1].tolist(), bs=b[2].tolist())
    y = M.orbits(q); v = M.correct_difference(q, 1, 5); o = dict(sd=sd, f=[M.ring(q).frozen(k, M.J[1, k])[0] for k in (1, -1)], y=[y[k].T.tolist() for k in (1, -1)], one_beam=M.D(M.correct_one_beam(q)), difference=M.D(v), reversed=M.D(M.correct_difference(q, -1, 5), -1), distance=M.distance(q), edm=M.D(v, 1, ETA) - M.D(v))
    if sd: M.correct_sum(sd); w = M.correct_difference(q, 1, 5); o |= dict(sum=M.D(w), sum_reversed=M.D(M.correct_difference(q, -1, 5), -1), path_sum=rms(M.path(w)))
    out.append(dict(g=errors, o=o))
json.dump(dict(R=[[response()[i, k].tolist() for k in (1, -1)] for i in (0, 1)], h=out), open(os.path.join(D, "reference.json"), "w")); print("reference.json written")
