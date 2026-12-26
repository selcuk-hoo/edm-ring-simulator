"""bmad_rings.py: calculates results/bmad.csv. The 200 rings of the paper with all errors, tracked with Bmad: before the corrections, and after both of them.
Bmad is not changed, and its results are not corrected.

Use (inside the conda environment that contains bmad):   python bmad_rings.py first step out.csv      rings first, first+step, ... below 200; about 5 s per ring and core
Written with the help of the AI tool Claude (Anthropic)."""
import sys
from bmad_check import *
def raw(M, v):
    """f_CW and f_CCW [nrad/s] of our code, then of Bmad on the closed orbit that Bmad finds itself"""
    a = [lattice(M, v, b, 1) for b in (1, -1)]; return [x[1] for x in a] + [track_closed(M, x[0], b, 1)["f"] for x, b in zip(a, (1, -1))]
if __name__ == "__main__":
    first, step = int(sys.argv[1]), int(sys.argv[2])
    with open(sys.argv[3], "w") as f:
        for s in range(first, 200, step):
            M = Machine(1e-4, s, noise=0.0); a = raw(M, M.q); M.correct_sum(1e-4); b = raw(M, M.correct_difference(M.q, 1, 5)); f.write(",".join([str(s)] + [f"{x:.10g}" for x in a + b]) + "\n"); f.flush()
