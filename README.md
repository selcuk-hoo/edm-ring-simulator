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
| `results/` | the results of the paper, one row for every seed (200 rings; 100 for the average over one day), and the data of Figs. 3(d) and 5 |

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
python bmad_check.py --seeds 0 1 2                                           # quadrupole misalignments of 10 µm rms, not corrected
python bmad_check.py --seeds 0 1 2 --deflectors 1e-4 --corrected sum         # all errors, difference and sum corrected
python bmad_check.py --seeds 0 1 2 --deflectors 1e-4 --corrected difference  # all errors, only the difference corrected
```

| Rings (6 seeds) | Difference between the two codes in D, rms |
|---|---|
| 10 µm, not corrected | 3.9 nrad/s |
| all errors, difference and sum corrected | 1.9 nrad/s |
| all errors, only the difference corrected | about 30-50 nrad/s |

The first two are limited by rounding in Bmad. The third has a known reason: Bmad rotates the spin at the edges of the deflectors with the energy after the edge, and our code with the energy in the middle of the edge. When the edge is divided into thin slices, both approach our value. This matters only while the beams are displaced by millimeters. With the one-sided energy, our code reproduces the values of Bmad (last column of the output).

`paper_code/bmad_more.py` repeats the other comparisons of the paper: the tunes (they agree to 10⁻⁶), the spin precession of each beam (within 0.1%), and the correction with orbits that come from Bmad only.

The paper quotes 80 nrad/s for the numerical noise of Bmad. This was found for single beams in an earlier comparison, in which Bmad also searched for the momentum of frozen spin. The numbers above are more accurate, because the mirror image removes most of the rounding error.

## Conventions

* Quadrupole 2k is the QF and 2k+1 the QD of cell k. Deflector 2k comes before the QF, and 2k+1 after it.
* `D` is the false EDM signal, (f_CW − f_CCW)/2, in nrad/s. The target sensitivity is 1 nrad/s, which corresponds to 10⁻²⁹ e·cm.
* `D_..._run` is the random contribution of a run: motion of the ground and BPM noise, with a correction every minute.
* The files in `results/` have one row for every seed. The paper quotes the medians of the absolute values.

## Limits

The particle is followed on the closed orbit. RF cavities, sextupoles, the electric field of the other beam, and quadrupole components of imperfect deflectors are not included.

The code was written with the help of the AI tool Claude (Anthropic).

## License

The code is licensed under the [MIT License](LICENSE). The data in `results/` are licensed under [CC BY 4.0](results/LICENSE).
