# Why donor coverage?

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
