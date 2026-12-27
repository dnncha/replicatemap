# ReplicateMap 1.2 benchmarks

[Version 1.3 results and streaming measurements](atlas/README.md) · [Version 1.2 source for reproducing this page](https://github.com/dnncha/replicatemap/tree/v1.2.0)

[Inspect a real donor-dependent comparison](https://dnncha.github.io/replicatemap/#benchmark) · [Raw timings, versions and input digests](results.json) · [Model assumptions](../METHODS.md)

We measured **speed at equal results** for two common metadata tasks. These experiments do not compare differential expression methods, model calibration, biological accuracy or clinical utility. Each package can do work outside this comparison.

## Results

**Design checks across six cutoffs.** ReplicateMap 1.2 took a median **13.44 ms** including index construction from parsed counts. The limma and statsmodels adapters took 10.3× and 19.4× as long respectively, even with matrices and deletion candidates supplied. Rank, estimability and the exact list of essential donors agreed on **1,005 of 1,005 nonempty designs**. There were 95 essential donor occurrences. The other 321 settings had no retained profiles.

| Implementation | Starting point | Median per sweep |
| --- | --- | ---: |
| ReplicateMap 1.2 | Existing donor index | 0.59 ms |
| Custom NumPy grouped counts | Prefiltered integer arrays | 11.08 ms |
| ReplicateMap 1.2 | Parsed counts, including index construction | 13.44 ms |
| ReplicateMap 1.1 | Parsed counts | 66.92 ms |
| limma 4.0.1 | Prepared matrices | 138.00 ms |
| statsmodels 0.15.0 with NumPy | Prepared matrices | 260.77 ms |

The custom NumPy check with all cutoffs already filtered beat the time to build and use a fresh ReplicateMap index. With both inputs prepared, ReplicateMap was faster. The direct version-to-version comparison starts at the same point and shows a 5.0× speedup. These are warm process timings on one machine. They do not measure startup or browser rendering.

**Reading cell metadata and checking donor coverage.** ReplicateMap took **1.01 s** versus **3.64 s** for pandas, AnnData and pbcheck 0.1.0 from the same in-memory CSV text, a 3.6× speedup. All 127 comparisons agreed on cell counts, donor counts, batch separation and eligibility. All 102 defined association scores matched at pbcheck’s reporting precision. The other 25 were absent or undefined. Starting pbcheck with AnnData already split by cell type took 2.16 s.

## A case the donor count misses

In a separate [untimed comparison](eligibility.py), we ran pbcheck 0.1.0 on all 646 independent, two-sided settings across the six cutoffs. Its default screen marked 462 eligible. **One of those 462 depended on a single donor to separate batch from condition.** In that case pbcheck reported V = 0.750 and no flags. ReplicateMap identified P35. Rerunning pbcheck after deleting P35 confirmed perfect separation. [See the returned values](eligibility.json).

The two checks answer different questions. Eligibility describes the donors currently present. The deletion check asks whether the result survives losing any one of them. This is a rare example in this benchmark. The fraction is specific to these settings and does not estimate prevalence across studies.

In the human islet data, compare ND with PD for Proliferating_Alpha at a minimum of 20 cells. Four ND and three PD donors remain. The three V2 donors are all ND. The remaining ND donor, P35, and all three PD donors have V3 chemistry. Removing P35 makes chemistry coincide with condition. Both matrix packages and the grouped-count check agree with this result. The demo IDs are local codes and the cutoff is illustrative. This example does not evaluate the original investigators’ analysis.

## An independent check of every deletion

[Download all 1,326 results](designs.csv), including the exact donor IDs that matter in each comparison. IDs only have meaning within their source. The status column is ReplicateMap’s description of the model. A supported design can still have low precision or too few donors for a particular study.

A separate [untimed test](exhaustive.py) builds full indicator matrices, including donor columns for pairs. It physically removes each of the 30,861 retained donor occurrences, including repeated designs across cutoffs. This test uses neither the singleton shortcut nor the paired reduction used for timing. NumPy agreed on every rank, residual degree of freedom, estimability decision and essential donor list. SciPy independently matched all 508 defined Cramér’s V values within an absolute tolerance of 10⁻¹².

## Inputs

We fixed the six cutoffs used in the 1.1 validation (1, 5, 10, 20, 50 and 100 cells) and applied them to the complete set of labels present in the two selected conditions, including rare or missing groups. Each entry in [cohorts.json](cohorts.json) specifies the input, contrast, design and whether to use the supplied batch column. The analyses reuse donors, cells and sometimes studies across conditions and thresholds. Counts below describe the source tables, without adding repeated comparisons. The two brain datasets from ROSMAP may include overlapping individuals.

| Public metadata | Rows represented | Comparison |
| --- | ---: | --- |
| [Human retina](https://pmc.ncbi.nlm.nih.gov/articles/PMC6596422/) | 8,217 | Three paired donor IDs, fovea vs peripheral retina |
| [Human islets](https://doi.org/10.1038/s44318-026-00744-w) | 245,878 | Three pairwise contrasts among ND, PD and T2D, adjusting for chemistry |
| [Human skin](https://www.nature.com/articles/s42003-020-0922-4) | 15,457 | Five subject IDs, young vs old |
| [Mouse brain](https://www.nature.com/articles/s41467-020-18249-3) | 72,543 | Three pairwise contrasts among young, old and oldex, adjusting for batch. The nine orig.ident values are sample IDs. We do not infer individual animal counts from them. |
| [Human multiregion brain](https://www.nature.com/articles/s41586-024-07606-7) | 476,136 | PFC and hippocampus, matched by Individual, 76 subtypes |
| [Human microglia](https://doi.org/10.1016/j.cell.2023.08.037) | 66,594 | PFC only, nonAD vs AD. All 423 donors without adjustment, plus a separate batch-adjusted sensitivity analysis of the 378 single-batch donors (54,827 cells). |

The last four tables were added after the 1.1 release. For the adjusted microglia analysis, 45 donors had multiple batch labels across PFC cells. The model requires one batch per profile. We excluded all 45 from this sensitivity analysis, a stricter donor-level rule. The unadjusted analysis retains them. These are different populations and additional modelling may be required. No records are discarded silently by the app.

## How we matched the work

### Model rank and donor deletion

For each cell type, the shared questions were the model rank, whether the condition adds a degree of freedom, and which single-donor deletions remove that estimability. The 1,326 combinations include 321 empty designs. Those return zero profiles in ReplicateMap and are checked separately. Neither R nor Python gets credit or a penalty for the empty cases. The R and Python adapters are given the 1,005 nonempty designs already filtered. ReplicateMap computes all 1,326 from a threshold-independent index.

- [limma](https://bioconductor.org/packages/release/bioc/manuals/limma/man/limma.pdf) uses its native nonEstimable on design matrices with condition last. A dependent condition column is then identified by name. Rank is the column count minus the number of aliased columns.
- [statsmodels](https://www.statsmodels.org/stable/) uses tools.tools.isestimable with a condition contrast. NumPy matrix_rank supplies the full rank. An additional custom NumPy baseline uses direct grouped counts and no linear algebra.
- Independent designs use one indicator per observed batch and a condition column. Without batch there is a single intercept. Both public paired datasets have no batch factor. The adapters difference within each complete pair and add the eliminated donor intercepts back to the rank. This avoids large redundant design matrices. Paired designs with changing batches have separate generated tests in [the reference suite](../scripts/validate.py).
- We accelerate the competing methods by precomputing the deletion candidates. If a design row occurs twice, deleting one copy cannot change the row space. Only singleton rows need a deletion check. For initially unidentifiable contrasts no deletion can restore estimability. Empty remainders are handled directly. No timing is charged for constructing matrices, masks or candidate lists. The compiled ReplicateMap inputs include no specific cutoffs or precomputed outputs.
- ReplicateMap 1.1 and 1.2 start from parsed count tables. The inclusive measurement builds the new index once per contrast and runs all six cutoffs. The interactive measurement retains the index across changes. Version 1.1 uses its public compare function for each cutoff. The harness asserts equality of all reported comparison keys, profile counts, ranks, estimability, critical IDs, marginal donor counts and status labels.

### Donor coverage from CSV

[pbcheck](https://pypi.org/project/pbcheck/) is a single-cell design auditor. We ran its published audit_design on AnnData objects. We selected independent groups with both conditions present at one cell per donor. Paired data are outside its case-control eligibility rule. We expanded the real count tables to one row per observed cell with donor, condition, batch and type only. No expression values or invented cell counts are used. A deterministic shuffle avoids runs of identical labels. The 773,720 input rows include repeated cells across contrasts and subsets. They are not unique observations.

Both timed paths start with identical CSV text in memory and end with per-type results. Python includes pandas parsing, grouping and AnnData construction. ReplicateMap includes parsing, grouping and the entire model audit. We also time pbcheck on prebuilt AnnData separately. We compare cell counts, donor counts, batch separation, the three-donor eligibility rule and donor-level Cramér’s V where defined. The test allows half a unit in the third decimal because pbcheck rounds that statistic. pbcheck also reports imbalance summaries and narrative warnings. ReplicateMap additionally returns donor-deletion diagnostics. Timings cover the complete respective calls. We do not benchmark pbcheck’s gene-level tests.

### Reproduction

Run from the root of the tagged source on Linux with Node.js, Python 3.12 and R. Install the versions in [results.json](results.json) plus limma 4.0.1. The short command assumes these dependencies are already available.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
export work=$(mktemp -d)
bash benchmark/run.sh
```

On an x86-64 Debian 12 worker with apt metadata, build tools, curl, Node and uv, the following command also provisions a temporary R and Python environment. It downloads dependencies and the pinned 1.1 source. No root privileges are required.

```sh
bash benchmark/setup.sh bash benchmark/run.sh
```

The last RESULT line contains every timing sample. The harness fails if outputs differ. Run without Python optimization flags so assertions are active. Timings are wall-clock medians on one shared Linux worker with single-threaded BLAS. The matrix and application loops use five warmups and nine timed passes. CSV and pbcheck runs use two warmups and seven timed passes. Runtime startup, package installation, disk access, transferring data and browser painting are excluded. Results vary with hardware, system load and package versions.

To reproduce the separate full-matrix and eligibility checks with the Python packages above, run

```sh
set -eo pipefail
export OPENBLAS_NUM_THREADS=1
python benchmark/exhaustive.py | diff benchmark/designs.csv -
python benchmark/eligibility.py
```

To recreate the four additional aggregate tables from public UCSC metadata, run the commands below. Original individual and batch identifiers are replaced in order of appearance. See [the earlier reproduction instructions](../EVIDENCE.md) for islets and retina. Future upstream changes can alter hashes.

```sh
set -eo pipefail
for study in aging-brain aging-human-skin rosmap-ad-aging-brain/microglia-states ad-multi-region; do
  curl -fsSL "https://cells.ucsc.edu/$study/meta.tsv" | python3 benchmark/derive.py "$study" | diff "benchmark/${study##*/}.csv" -
done
```
