# What does the design support?

## Reading a result

Coverage and estimability answer different questions. The target column counts donors. The model column asks whether a condition coefficient can be separated from the other terms for this cell type after filtering. Neither check uses expression data.

Open **Batch effects · simulated** with the default minimum of 10 cells. All three labels meet the count target. For Balanced, both runs include both conditions. For Bridge, D5 is the only case in the first run and the second run contains only cases. Remove D5 and condition is perfectly confounded with run. For Separated, condition already coincides with run. A single donor count cannot capture these differences. Change the minimum to 4 to see how all three designs change.

| Label | Interpretation |
| --- | --- |
| Missing group | No complete pairs, or at least one group is empty. |
| Confounded | Both groups remain. Adding condition to the specified nuisance terms leaves rank unchanged. |
| No residual df | The condition adds rank but the full rank equals the number of profiles. No residual degrees of freedom remain for estimating variance. |
| Donor dependent | The effect is separable with residual degrees of freedom, but removing at least one particular donor eliminates estimability. |
| Separable | The effect is separable, residual degrees of freedom are positive and removal of any single donor preserves estimability. |

An asterisk indicates redundant batch columns after blocking by donor. A condition can be separable even if a particular software package refuses to fit the full formula. Inspect the coding and consult a statistician before choosing a parameterization. Essential donors are reported even for a saturated design. The deletion check concerns rank gain only. It does not check whether residual degrees of freedom or the donor target survive deletion.

## Model

A profile is one retained donor × condition within one cell type. Each profile must have one batch label if batch is selected. We sum counts over rows with the same keys. We reject positive contributions from multiple batches to a single profile. Zero-count rows do not contribute. A pair with either side below the cutoff is omitted entirely from the paired model. IDs reused across independent conditions are rejected.

- Independent groups use an intercept, optional categorical batch and a binary condition indicator.
- Paired groups use a separate intercept for each donor, optional categorical batch and a binary condition indicator.
- The rank gain is rank(full) minus rank(without condition). The condition is estimable exactly when this difference is one. Residual df equals retained profiles minus rank(full).

These are unweighted fixed-effect designs. The tool does not check arbitrary formulas, continuous covariates, interactions, random effects, unobserved confounders or residual precision. Near-confounding may still lead to unstable estimates. A pooled sample ID, barcode or recycled donor label can invalidate the interpretation. Do not select thresholds merely to reach the target.

## Checking several cutoffs

ReplicateMap sorts the donor counts for each side and the complete-pair minima once per comparison. Each change of cutoff uses binary search to count surviving profiles. The browser reuses this index and displays the model result alongside each cutoff. The sensitivity CSV applies the six benchmark thresholds plus the active minimum to every cell type, using the same two conditions and donor target.

For independent donors the rank without condition equals the number of retained batch levels, including a single implicit level if no batch was selected. Condition adds one exactly when at least one batch contains both groups. If there is exactly one such batch, deleting a donor removes estimability precisely when the donor is alone on their side of that batch. The index keeps the identity of the largest count for each batch and condition. When only one donor passes a cutoff, that donor must have the largest count. Ties cannot leave a sole survivor.

For independent groups with at least two batches and both conditions present, the table also reports uncorrected donor-level Cramér’s V. Let L and R denote the total retained donors on each side and x and y their counts in a batch. We compute V² as the sum of (xR − yL)² / (x + y) over nonempty batches, divided by LR(L + R). This equals Pearson’s chi-squared divided by the number of donors for a two-column table. A value near one can indicate heavy imbalance even if the condition remains estimable. The exact separation check uses counts and never rounds V. The statistic is omitted for pairs or a constant variable.

For paired comparisons without batch, n complete pairs give rank n + 1 when n is positive and zero otherwise. The only possible essential donor is the sole remaining pair. For paired comparisons with batch, we use the graph calculation below at each cutoff.

## Input and indexing

Version 1.3 assigns each donor and condition a numeric code while aggregating rows. It retains each cell type’s counts in donor order. Selecting a comparison scans the two condition columns and records group membership with a two-bit mask per donor. No cutoff or comparison result is stored during parsing.

Short count vectors use insertion sort. Longer vectors use a frequency table when the largest value is at most four times the vector length. Sparse, high-count vectors use numeric typed-array sorting. These paths preserve ties. The empirical comparison with the previous engine and grouped NumPy is in [the atlas benchmark](benchmark/atlas/README.md).

## Graph implementation and proof sketch

In the general graph representation, independent observations connect a common reference vertex to a batch vertex with edge weight 0 or 1 for the condition. Without a batch column all observations share one batch. In the paired case subtract the A row from the B row within each pair, eliminating one independent donor intercept per pair. The resulting observation connects the A batch to the B batch with weight 1. This includes self-loops when batches match.

The condition is in the nuisance span exactly when batch potentials can reproduce every edge weight as a difference. A spanning forest determines potentials within each component up to a constant. Each forest edge contributes one nuisance rank, in addition to the eliminated donor intercepts. Any nonzero residual on a remaining edge proves condition adds rank.

For donor deletion, use a depth-first forest. Orient each non-tree edge from descendant to ancestor, signing its weight accordingly. Let E be the sum of squared residuals. If E is positive, deleting a non-tree edge restores consistency precisely when that edge is the only violated constraint.

Deleting a tree edge allows one constant shift of its subtree. Only non-tree edges crossing that cut change, all with the same orientation. If k edges cross the cut and S is the sum of their residuals, a shift can fix all constraints exactly when k is positive and kE = S². Equality requires zero residuals outside the cut and identical residuals across it. Accumulating signed endpoint differences from leaves to roots computes k and S for every cut in one pass. Products use integer arithmetic with BigInt. The traversal uses linear work and storage in the retained graph. Parsing and sorting counts for cutoff sensitivity are separate.

## Validation and related tools

[limma](https://bioconductor.org/packages/release/bioc/manuals/limma/man/limma.pdf) documents design rank checks. [DESeq2](https://bioconductor.org/packages/release/bioc/vignettes/DESeq2/inst/doc/DESeq2.html) illustrates confounded designs. [dreamlet](https://diseaseneurogenomics.github.io/dreamlet/articles/dreamlet.html) reports per-cell-type changes to model formulas. [pbcheck](https://pypi.org/project/pbcheck/) provides design checks and pseudoreplication audits. Use a fitting package for inference.

The independent reference in [validate.py](scripts/validate.py) forms explicit donor and batch indicator columns and compares singular-value ranks in NumPy. It physically removes each donor and refits the rank check for every initially estimable contrast. It uses no graph code. The seeded generated data include missing sides, repeated edges, loops, disconnected components and complete confounding. The two public metadata tables are tested across six cutoffs, including all three pairwise comparisons of the islet conditions.

Run the reference in a Python 3.11 environment with NumPy 2.2.6 and Node.js available.

```sh
OPENBLAS_NUM_THREADS=1 python3 scripts/validate.py
node scripts/scale.cjs
```

[Measured results and data provenance](EVIDENCE.md)
