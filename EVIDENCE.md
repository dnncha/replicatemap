# Why donor coverage?

For the 1.2 release, see [head-to-head timings and agreement across six public datasets](benchmark/README.md).

We compared opportunities on the consequence of an error, the gap left by current tools, the minimum data a researcher would have to share and whether a first release could be checked against public evidence. This was a review of documented capabilities, followed by a computational comparison of counting rules. It was not a user study or a head-to-head software benchmark.

| Opportunity | Existing work | Decision |
| --- | --- | --- |
| Leakage across biomedical imaging dataset splits | [RadSplit](https://github.com/Lab-DIG/RadSplit_v2) audits patient overlap and balance. [medlint](https://github.com/mehmetaytugyuruk/medlint) checks medical imaging split integrity. | High consequence, substantial overlap. Finding hidden duplicates can require access to the images or sensitive identifiers. |
| Missing microscopy acquisition metadata | [QUAREP-LiMi](https://pmc.ncbi.nlm.nih.gov/articles/PMC10388377/) describes the reproducibility problem. [Core facility guidance](https://onlinelibrary.wiley.com/doi/full/10.1111/jmi.13317) explains the variety of formats. | Useful, but a credible broad checker would need validation across instruments and vendor formats. |
| Replication after single-cell filtering | [Squair et al.](https://www.nature.com/articles/s41467-021-25960-2) and [later work on donor effects](https://link.springer.com/article/10.1186/s13059-025-03525-6) describe the hazards of treating cells as independent. [decoupler](https://decoupler.scverse.org/en/stable/notebooks/scell/rna_psbk.html) supports pseudobulk filtering. [pbcheck](https://pypi.org/project/pbcheck/) documents single-stratum design checks and expression audits. | Selected. A compact count table can reveal exactly which donor pairs disappear across many annotations. A browser view and identical CLI make the result inspectable without moving expression data. |

The intended use is a checkpoint between assigning cell labels and differential expression analysis, particularly when collaborators reuse an atlas or compare rare subpopulations. This is a workflow contribution. The underlying counts and order statistics are elementary. Adoption and impact on analysis decisions remain unmeasured.

## A reproducible comparison

[Voigt et al. (2019)](https://pmc.ncbi.nlm.nih.gov/articles/PMC6596422/) sampled foveal and peripheral retina from three donors. We derived a table of 96 nonzero counts from [UCSC Cell Browser metadata](https://cells.ucsc.edu/human-fovea-periphery/meta.tsv) for [GSE130636](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE130636). We used the donor suffix in libraryID, region and the original celltype field. The latter includes 18 labels, including Unknown and region-specific clusters. These are aggregate facts from that source. No barcodes or expression values are bundled.

For a target of three complete pairs, compare three screens across the same 8,217 cells.

- **Pooled** asks whether each region has at least three times the cell minimum in total.
- **Distinct** asks whether all three donors appear in both regions before filtering.
- **Paired** asks whether all three donors individually reach the minimum in both regions.

| Minimum cells | Pooled | Distinct | Paired |
| ---: | ---: | ---: | ---: |
| 1 | 14 | 13 | 13 |
| 5 | 10 | 13 | 8 |
| 10 | 8 | 13 | 6 |
| 20 | 6 | 13 | 3 |
| 50 | 2 | 13 | 2 |

Each entry counts labels meeting that rule. The first two screens check necessary conditions for this target. Neither guarantees it. For example, Horizontal has 46 foveal and 36 peripheral cells but only one complete pair at 10 cells (31/21, 8/8 and 7/7). Pooling obscures this difference. The choice of threshold is illustrative. These checks do not evaluate the original authors' model, conclusions or scientific validity.

### Reproduce independently

Using Python 3.10+ and the standard library, run from the project root

```sh
curl -fsSL https://cells.ucsc.edu/human-fovea-periphery/meta.tsv | python3 scripts/retina.py > derived.csv
diff docs/retina.csv derived.csv
python3 scripts/compare.py < derived.csv
```

The Python comparison uses set intersections, separately from the JavaScript engine. The test suite checks the example, parsing errors, partial pairs, unequal groups, overlapping IDs, CLI equivalence and threshold boundaries across 4,200 generated design and cutoff combinations. The fixtures test arithmetic and input handling. They do not establish that a given cutoff is appropriate.

## Version 1.1 design checks

We evaluated the additive fixed-effect models described in [Methods](METHODS.md). The reference independently constructs a full design matrix and a reduced matrix without condition, evaluates NumPy's singular-value rank on both, then physically removes each donor and repeats the check whenever the original contrast is estimable. The reference checks rank, residual degrees of freedom, estimability and the exact list of essential donor IDs. This validates agreement for the stated model. It does not measure scientific effect sizes, sensitivity to real biological signals, or the performance of other packages.

| Input | Designs checked | Individual donor deletions | Disagreements |
| --- | ---: | ---: | ---: |
| Generated paired and independent designs | 2,000 | 9,386 | 0 |
| Public retina and islet metadata | 360 | 5,651 | 0 |
| Total | 2,360 | 15,037 | 0 |

The second public dataset is the [human islet atlas](https://doi.org/10.1038/s44318-026-00744-w). The [UCSC table](https://cells.ucsc.edu/pancreas-diabetes/integrated/meta.tsv) covers 245,878 cells, 48 donors and 14 labels. We counted rows by donor, cluster, condition and chemistry, replacing source IDs with sequential labels. The browser starts on ND versus T2D, a subset with 166,303 cells. PD is available through Edit comparison. For validation we tested all three pairwise comparisons at 1, 5, 10, 20, 50 and 100 cells. For retina we tested the original 18 labels at those six cutoffs. The 360 checks are repeated views of two studies, not 360 independent datasets.

```sh
curl -fsSL https://cells.ucsc.edu/pancreas-diabetes/integrated/meta.tsv | python3 scripts/pancreas.py > derived-islets.csv
diff docs/islets.csv derived-islets.csv
```

**Why model rank matters.** Among 1,000 seeded paired designs, 865 had at least one batch with both conditions after filtering. Of those, 68 were still confounded after blocking by donor. For example, pairs moving from run A to B or B to C give apparent overlap in B, but a batch effect with values 0, 1, 2 reproduces the condition difference in every pair. In the 1,000 independent designs, the overlap rule and rank check always agreed. These frequencies depend on the simulation and cannot estimate prevalence.

**Scale check.** One Linux x64 run with Node 24.22.1 took 1,050 ms to parse 400,000 synthetic count rows (20 types, 10,000 paired donors and 8 million represented cells). Seven successive comparisons took 225, 177, 197, 166, 157, 171 and 163 ms, median 171 ms. Peak process RSS was 506 MiB. The [fixture](scripts/scale.cjs) asserts 10 confounded types and 10 types each dependent on a single known donor. These are engine timings on a shared worker. They exclude UI rendering and file selection. Use aggregate counts on memory-constrained devices.

### Reproduce

Run [the validation script](scripts/validate.py) with Python 3.11, NumPy 2.2.6, a single OpenBLAS thread and Node.js. The seed is 9017. See [Methods](METHODS.md) for commands and model scope. No expression matrix is used. The 1.1 validation did not measure relative speed. We have not conducted a prospective usability study.
