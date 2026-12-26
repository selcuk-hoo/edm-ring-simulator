# EDM ring simulator

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25656999.svg)](https://doi.org/10.5281/zenodo.25656999)

Code, data and an interactive simulator for the paper

> I. Abedrabbo and S. Hacıömeroğlu, *Accessing the symmetric component of quadrupole misalignment through counter-rotating closed orbits in EDM storage rings*.

## Try it

Download [`edm-ring-simulator.html`](edm-ring-simulator.html) and open it in a browser. Nothing has to be installed, and no internet connection is needed. All calculations run on your computer.

The first screen, **Check the paper**, has five short steps:

1. Type any seed. The page generates the ring, follows the spin of both beams for 1 ms, and calculates the false EDM. For the seeds 0 to 199, it compares the result with the paper.
2. Calculate many new rings, and compare them with the 200 rings of the paper.
3. See what each correction does, for each kind of error (Figs. 4 and 5 of the paper, for any seed).
4. Compare with [Bmad](https://www.classe.cornell.edu/bmad/), a code written by others.
5. Put a mistake into the program, and see whether the checks find it.

Behind "More tools" are a playground for your own errors, all 72 simulated numbers of the paper, and textbook formulas to check by hand.

Bmad cannot run in a browser; step 4 shows stored results. To run Bmad on your computer from this page, for any seed, start it like this (Linux, macOS):

```
conda create -n bmad -c conda-forge bmad numpy cxx-compiler
conda activate bmad
python start.py
```

## What is here

| Folder | Content |
|---|---|
| `edm-ring-simulator.html` | the simulator, one file |
| `start.py` | optional: opens the simulator and lets it run Bmad on your computer |
| `simulator/` | its source (JavaScript, no libraries) and tests |
| `paper_code/` | the simulation code of the paper (C++ and Python), and its comparison with Bmad |
| `results/` | the results of the paper, one row for every seed (200 rings; 100 for the average over one day), and the data of Figs. 3(d) and 5 |

## Reproduce the numbers of the paper

You need Python 3 with NumPy and a C++ compiler.

```
cd paper_code
python3 run_paper.py                    # everything, about 20 minutes on 4 cores
python3 run_paper.py misaligned --n 20  # one calculation, 20 seeds, without writing files
```

Each calculation prints its results next to the numbers in the paper. With all 200 seeds, the results are the same as in the paper. With only a few seeds, the medians can differ from it by tens of percent.

The simulator is a second, separately written code (JavaScript) with the same random numbers. For each of the 200 rings, 25 values are compared, among them all values of Fig. 4. They agree to 0.01 nrad/s, or to 7 digits if they are very large. With Node.js:

```
node simulator/tests/all_rings.js        # about 5 minutes on 4 cores
node simulator/tests/all_numbers.js      # all 72 numbers with new rings, about 5 minutes on 4 cores
```

## Compare with Bmad

The rings of the paper with all errors (Table II) were also tracked with [Bmad](https://www.classe.cornell.edu/bmad/), a code written by others. Bmad was not changed, and its results are not corrected. The values are in `results/bmad.csv`.

| 200 rings, all errors | Our code | Bmad |
|---|---|---|
| no correction | median 64 000 nrad/s | differs by 42 nrad/s rms, at most 194 nrad/s; median difference 0.03% |
| after both corrections | median 0.3 nrad/s, at most 1.6 nrad/s | 14 to 32 nrad/s |

After the corrections, the values of Bmad are below its numerical noise, which the paper gives as about 80 nrad/s. Bmad therefore confirms that the false EDM disappears down to this level, but it cannot show whether it is below 1 nrad/s.

The differences have two known reasons. Rounding in the spin calculation of Bmad adds about 20 nrad/s. In addition, Bmad rotates the spin at the edges of the deflectors with the energy after the edge, and our code with the energy in the middle of the edge. When the edge is divided into thin slices, both approach our value. This matters only while the beams are displaced by millimeters. With the one-sided energy, our code reproduces the values of Bmad within 40 nrad/s in all 200 rings.

```
cd paper_code
python bmad_check.py --seeds 0 1 2 --deflectors 1e-4                  # all errors, not corrected
python bmad_check.py --seeds 0 1 2 --size 300                         # misalignments of 300 µm, as in Sec. II B of the paper
python bmad_check.py --seeds 0 1 2 --deflectors 1e-4 --corrected sum  # difference and sum corrected
python bmad_rings.py 0 1 bmad.csv                                     # all 200 rings
```

The last column of `bmad_check.py` shows our code with the one-sided energy. The option `--mirror` removes most of the rounding error of Bmad: it also tracks the vertical mirror image of the ring, where the false EDM has the opposite sign, and takes half the difference.

`paper_code/bmad_more.py` repeats the other comparisons of the paper: the tunes (they agree to 10⁻⁶), the spin precession of each beam (within 0.1%), and the correction with orbits that come from Bmad only.

## Conventions

* Quadrupole 2k is the QF and 2k+1 the QD of cell k. Deflector 2k comes before the QF, and 2k+1 after it.
* `D` is the false EDM signal, (f_CW − f_CCW)/2, in nrad/s. The target sensitivity is 1 nrad/s, which corresponds to 10⁻²⁹ e·cm.
* `D_..._run` is the random contribution of a run: motion of the ground and BPM noise, with a correction every minute.
* The files in `results/` have one row for every seed. The paper quotes the medians of the absolute values.

## Limits

The particle is followed on the closed orbit. RF cavities, sextupoles, the electric field of the other beam, and quadrupole components of imperfect deflectors are not included.

The code was written with the help of the AI tool Claude (Anthropic).

## Citation

Please cite the paper and this repository:

> I. Abedrabbo and S. Hacıömeroğlu, *EDM ring simulator: code and data*, Zenodo (2026), https://doi.org/10.5281/zenodo.25656999.

## License

The code is licensed under the [MIT License](LICENSE). The data in `results/` are licensed under [CC BY 4.0](results/LICENSE).
