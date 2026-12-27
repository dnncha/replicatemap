# ReplicateMap 1.3 and grouped NumPy

[Open the blood dataset](https://dnncha.github.io/replicatemap/#blood) · [Raw timings](results.json) · [Input definitions](cohorts.json) · [Earlier package comparisons](../README.md)

We asked how long it takes to recalculate donor coverage, model rank, condition estimability and the list of essential donors at six cell cutoffs. The previous benchmark had one faster baseline when we included the cost of building ReplicateMap’s index. We reran that custom NumPy implementation unchanged.

## Time per six-cutoff sweep

| Inputs | ReplicateMap 1.2 | ReplicateMap 1.3 | Grouped NumPy | 1.3 with an existing index |
| --- | ---: | ---: | ---: | ---: |
| Six original datasets | 10.58 ms | **4.28 ms** | 6.31 ms | 0.72 ms |
| Four larger datasets | 22.19 ms | **4.77 ms** | 9.25 ms | 0.29 ms |

Both release columns include building the index from parsed count tables. NumPy receives prefiltered integer arrays for every cutoff. The two bold timings are 1.47× and 1.94× faster than this baseline. Version 1.3 finished first in all five process runs on each suite when comparing the first three columns.

NumPy and ReplicateMap agreed on model rank, whether condition added rank and every essential donor ID in 1,005 original and 657 new nonempty designs. We checked 321 and 51 empty designs separately. Both releases also agreed on the profile and group counts and model status. The benchmark checks the specified additive model. No expression values enter the calculation.

The benchmark uses Node.js 24.22.1 and Python 3.12.15 with NumPy 2.5.5 on a shared x86-64 Linux worker. Each run starts fresh processes and uses the 1.2 timing loop with five warmups and nine measured sweeps. The table gives the median of the five run medians. Startup, parsing, file access and screen drawing are excluded. Results depend on hardware and other activity. This is a comparison with one specific grouped implementation, not a general statement about NumPy.

## Reading the cell files

| File | Projected CSV size | Median read and sweep |
| --- | ---: | ---: |
| Mouse brain | 173.44 MB | 10.30 s |
| Mouse organogenesis | 60.32 MB | 3.70 s |
| Human caudate | 21.97 MB | 1.86 s |
| Human blood | 25.21 MB | 1.95 s |

These timings start at file open and end after aggregation and the same six cutoffs. The inputs are three-column CSV files with one row per source cell in source order. We used the original annotations and replaced source identifiers with sequential codes. We compared the full results, including the individual counts, with those from the independent Python aggregation on every pass. The [streaming measurements](stream.json) include file sizes and all three samples per file. Each file ran in a separate Node process. Peak process memory includes verification. Network transfer, source projection and browser painting are excluded.

## Data

| UCSC metadata | Cell rows | IDs | Labels | Source columns for type, ID and condition |
| --- | ---: | ---: | ---: | --- |
| [Mouse brain](https://cells.ucsc.edu/?ds=whole-brain-perturb) · [preprint](https://doi.org/10.64898/2026.03.16.711480) | 6,348,631 | 74 | 31 | predicted_group, source, sex |
| [Mouse organogenesis](https://cells.ucsc.edu/?ds=mouse-organogenesis) · [study](https://doi.org/10.1038/s41586-019-0969-x) | 2,058,652 | 61 | 39 | Main_cell_type, embryo_id, embryo_sex |
| [Human caudate](https://cells.ucsc.edu/?ds=caudate-aud) · [study](https://doi.org/10.1038/s41467-025-64136-0) | 1,307,323 | 163 | 17 | Cell_Type, Sample, Classification |
| [Human blood](https://cells.ucsc.edu/?ds=eqtl-autoimmune) · [study](https://doi.org/10.1126/science.abf3041) | 1,248,980 | 981 | 31 | predicted_celltype_l2, donor_id, sex |

These four files contain **10,963,586 source rows** in total. The six cutoffs reuse the same observations. The blood dataset has the largest number of IDs and the most nonzero count rows (22,813). The brain dataset has the most cells but only 2,250 count rows. This distinction matters because row count drives import cost, while donor counts and labels drive comparison cost.

We used the source ID as the grouping unit, including Sample for the caudate table. We did not independently verify biological independence. The organogenesis label NA appears as Unassigned. We kept every row, including cells with a Doublet label in blood. Only the two supplied condition labels enter each new comparison. All four use separate groups with no batch adjustment. The original suite also exercises pairs and batch terms. These comparisons test software behavior and do not estimate biological differences or assess the original studies.

## Reproduce

From the repository root, with Node.js, Python, uv and curl available, run

```sh
set -eo pipefail
for run in 1 2 3 4 5; do
  bash benchmark/atlas/run.sh benchmark/atlas/cohorts.json
done | python3 benchmark/atlas/summarize.py > measurements.json
```

[The Python harness](bench.py) retains the original [independent_count function](https://github.com/dnncha/replicatemap/blob/v1.2.0/benchmark/compare.py). The runner downloads the pinned 1.2 release engine and checks its SHA-256. The harness stops on disagreement. Leave Python assertions enabled.

To recreate the compact blood example or stream the public metadata again, run

```sh
python3 benchmark/atlas/example.py | diff docs/blood.js -
bash benchmark/atlas/download.sh
```

The second command transfers several gigabytes and uses temporary disk space. It checks each aggregate against the committed CSV before timing the projected cell file. Pass a UCSC dataset name as the argument to run one file only. A changed upstream file may require reviewing the projection and regenerating the counts.

## Browser check

With Playwright installed, run the following from the repository root. The test opens the 6,348,631-row mouse brain CSV through the file input, selects the independent design, changes the cutoff and exports all 186 rows. It compares the downloaded CSV byte for byte with the summary computed from the Python count table. It also checks for unexpected page requests. The browser test is separate from the timing loop.

```sh
npm ci --ignore-scripts
npx playwright install chromium
bash benchmark/atlas/browser.sh
```
