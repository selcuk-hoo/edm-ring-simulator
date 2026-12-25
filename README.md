# EDM ring simulator

Code, data and an interactive simulator for the paper

> I. Abedrabbo and S. Hacıömeroğlu, *Accessing the symmetric component of quadrupole misalignment through counter-rotating closed orbits in EDM storage rings*.

## Try it

Download [`edm-ring-simulator.html`](edm-ring-simulator.html) and open it in a browser. Nothing has to be installed, and no internet connection is needed. All calculations run on your computer.

* **Playground:** change the errors and the ring, track one ring or many, scan a parameter, export a ring to [Bmad](https://www.classe.cornell.edu/bmad/).
* **Numbers of the paper:** recalculates the simulated numbers of the paper with new random rings and compares them.
* **Checks by hand:** textbook formulas against the tracking, and Eq. (7) worked out for every quadrupole of a ring.

## What is here

| Folder | Content |
|---|---|
| `edm-ring-simulator.html` | the simulator, one file |
| `simulator/` | its source (JavaScript, no libraries) and tests |
| `paper_code/` | the simulation code of the paper (C++ and Python), and its comparison with Bmad |
| `results/` | the results of the paper, one row for every seed (ring), and the data of Figs. 3(d) and 5 |

## Reproduce the numbers of the paper

You need Python 3 with NumPy and a C++ compiler.

```
cd paper_code
python3 run_paper.py                    # everything, about 15 minutes on 4 cores
python3 run_paper.py misaligned --n 20  # one calculation, 20 seeds, without writing files
```

Each calculation prints its results next to the numbers in the paper. With the same seeds, the results are the same as in the paper.

The simulator is a second, separately written code (JavaScript). On the same rings, the two agree to better than 0.01 nrad/s:

```
python3 simulator/tests/reference.py && node simulator/tests/compare.js
```

## Compare with Bmad

`paper_code/bmad_check.py` tracks the same rings with [Bmad](https://www.classe.cornell.edu/bmad/), a code written by others. On Linux and macOS, Bmad can be installed from conda-forge (`bmad`).

```
python bmad_check.py --seeds 0 1 2                                # quadrupole misalignments of 10 µm rms
python bmad_check.py --seeds 0 1 2 --deflectors 1e-4 --corrected  # all errors, after both corrections
```

The two codes agree within about 5 nrad/s rms for the first case, and about 2 nrad/s rms for the second (6 seeds each). The accuracy is limited by a numerical offset of Bmad, which the script explains and largely removes.

## Conventions

* Quadrupole 2k is the QF and 2k+1 the QD of cell k. Deflector 2k comes before the QF, and 2k+1 after it.
* `D` is the false EDM signal, (f_CW − f_CCW)/2, in nrad/s. The target sensitivity is 1 nrad/s, which corresponds to 10⁻²⁹ e·cm.
* `D_..._run` is the random contribution of a run: motion of the ground and BPM noise, with a correction every minute.
* The files in `results/` have one row for every seed. The paper quotes the medians of the absolute values.

## Limits

The particle is followed on the closed orbit. RF cavities, sextupoles, the electric field of the other beam, and quadrupole components of imperfect deflectors are not included.

The code was written with the help of the AI tool Claude (Anthropic).
