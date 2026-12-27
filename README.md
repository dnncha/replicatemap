# ReplicateMap

[Open the donor map](https://dnncha.github.io/replicatemap/) · [Offline download](https://github.com/dnncha/replicatemap/releases/latest) · [Example CSV](docs/retina.csv) · [Why this tool](EVIDENCE.md)

**How many donors still contribute to each single-cell comparison after filtering?** Import metadata, choose two conditions and inspect the donors behind each cell type. No expression matrix, sign-in or installation required. The browser and command line run the same code.

[Real-data head-to-head benchmarks](benchmark/README.md) compare ReplicateMap with limma, statsmodels and pbcheck. [Open a real example](https://dnncha.github.io/replicatemap/#benchmark) where four donors versus three still leaves the comparison dependent on one donor.

## Try it in a minute

Open the [worked example](https://dnncha.github.io/replicatemap/). Look at retinal ganglion cells (RGC). There are 326 cells across two regions. The three donors contributed 159/18, 103/1 and 42/3 cells. At a minimum of 10 cells per region, only the first donor contributes a complete pair. Change the minimum to 1 to see all three return.

Choose **Lost at cutoff** to see every label that met the target at one cell and falls below it now. Select a row to see which pairs dropped out and the highest minimum that retains the target. Export a figure, a methods note or a machine-readable table. Select a cutoff in the row detail to see how the study design changes. The sensitivity CSV compares every label across multiple cutoffs. The starting values illustrate the calculation. Set thresholds from your study plan before interpreting the results.

## Can you separate condition from batch?

Open the [batch example](https://dnncha.github.io/replicatemap/#batch). Three cell types meet the same donor target. In one, batch completely explains the condition label. In another, removing just one donor makes condition impossible to separate from batch. Select a row to see the retained profiles and the donor responsible.

Try [48 human islet donors](https://dnncha.github.io/replicatemap/#islets) with a real chemistry column. Use **Show donors** to switch from a compact overview to individual counts. For a reproducible record, export the donor decisions CSV. It explains which observed profiles were retained, below the cutoff or excluded because the partner failed. Keep this file private.

The [algorithm and model limits](METHODS.md) and [independent NumPy comparison](EVIDENCE.md#version-11-design-checks) are public. The analysis uses sorted donor counts and a graph calculation for paired batch effects. It checks all single-donor deletions without fitting thousands of models.

## Bring your own data

Use de-identified UTF-8 CSV or TSV with a header. Choose **Import table** or **Paste data**, confirm what a row represents, then map your columns. Labels are trimmed and case-sensitive. Use the same ID for the same biological donor across libraries, with distinct IDs for different donors.

- **One row per cell** needs donor and condition. Include cell type for separate maps. A globally unique cell ID enables duplicate detection. Otherwise repeated rows count separately.
- **One row per count** adds a nonnegative integer cell count. We sum repeated donor / condition / type combinations. Avoid overlapping subtotals. Do not supply gene counts.
- **Batch** is optional. Choose one categorical batch or site variable. Each positive donor × condition × cell type profile must come from a single batch. If you have multiple libraries spanning batches, use a model that represents those libraries.
- **Paired** counts the intersection of donor IDs reaching the minimum in both conditions for each type. Review missing pairs before interpreting a complete-case comparison.
- **Independent** counts qualifying donors in each group and uses the smaller count for the target. A shared ID anywhere in the two groups blocks this mode, even across different cell types.

A zero or absent combination means no observed cells. Metadata cannot distinguish missing sampling from biological absence. Types with no cells in either selected condition are omitted. Only the two chosen conditions count. Blank labels or standard missing tokens in selected fields stop import. Give intentional categories explicit names.

### AnnData

Export just the needed columns. Replace the three names with your own. For large objects, aggregate first and choose the count format.

```python
columns = ["donor", "condition", "cell_type"]
obs = adata.obs[columns]
assert not obs.isna().any().any()
obs.groupby(columns, observed=True).size().reset_index(name="cells").to_csv("coverage.csv", index=False)
```

### Seurat

```r
metadata <- object[[]][, c("donor", "condition", "cell_type")]
stopifnot(!anyNA(metadata))
write.csv(metadata, "cells.csv", row.names = FALSE)
```

### Command line

Node.js 22 or newer. No runtime packages. From a checkout or extracted source archive, run

```sh
node cli.cjs docs/retina.csv --donor donor --condition region --type cell_type \
  --count cells --a fovea --b peripheral --design paired --minimum 10 --target 3
```

Use `-` for standard input. Omit `--count` for one row per cell and optionally specify `--id`. Use `--batch COL` to include a categorical adjustment. Add `--roster` for the private donor decisions CSV, `--csv` for a summary spreadsheet or `--details` for donor-level JSON. Errors exit with code 2. A comparison below target is a valid result.

JSON includes the mapping, settings and results. For each type, `left` and `right` count qualifying donors before matching. `n` is the pair count or smaller group size, `baseline` is that value at one cell, and `ceiling` is the largest integer cutoff retaining the target (null when unreachable). For pairs this is the target-ranked largest within-donor minimum. For independent groups take the smaller of the two target-ranked counts. A type meets the target when `n >= target`. CSV protects formula-like labels with a leading apostrophe. Use JSON for exact labels.

## Limits and privacy

This is a descriptive check. It cannot verify independence, estimate power, rule out unmeasured confounding or test expression. A well-covered comparison may still be biased. A poorly covered cluster may be region-specific by definition. Inspect the sampling design and annotation before drawing conclusions.

The browser reads files into memory. No analytics, local database or data submission. The host sees ordinary page requests. The offline archive works by opening `docs/index.html` directly. Summary files and figures retain group and type labels. Detailed JSON and donor decisions CSV also include IDs. Use only approved environments and follow your data agreement.

Use compact counts for large tables. The browser accepts files up to 64 MiB. The engine allows up to 3,000 types, 500 condition labels, 10,000 donors and one million donor-by-type combinations. The map pages through up to 30 donors and 40 types at a time. Filters and pagination do not restrict exports.

## Development

Run `npm test` for the engine and CLI. Run `bash scripts/gate.sh` for the full check with Playwright and Chromium. See [the comparison and validation notes](EVIDENCE.md) for reproduction. Deploy the clean merged commit from origin/main with `bash scripts/deploy.sh`. The script provisions GitHub Pages from /docs on first release and checks every served file against the checkout.

Report problems with synthetic examples only. Please include the version, column mapping, expected counts and observed counts. Code is MIT licensed. Cite the original data source separately when using the example.
