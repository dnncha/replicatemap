import collections
import csv
import sys

study = sys.argv[1]
fields = {
    "aging-brain": ("Celltype", "orig.ident", "Age", "Batch"),
    "aging-human-skin": ("Celltype", "subj", "age", None),
    "rosmap-ad-aging-brain/microglia-states": (
        "State",
        "Individual",
        "ADdiag2types",
        "Batch",
    ),
    "ad-multi-region": ("Sub_Cell_Type", "Individual", "Region", None),
}[study]
counts = collections.Counter()
labels = {}
batches = {}
for row in csv.DictReader(sys.stdin, delimiter="\t"):
    if "Brain_Region" in row and row["Brain_Region"] != "PFC":
        continue
    cell, donor, condition, batch = [row[k] if k else "one" for k in fields]
    if study == "ad-multi-region" and condition not in ("PFC", "HC"):
        continue
    code = labels.setdefault(donor, f"D{len(labels) + 1:03}")
    block = batches.setdefault(batch, f"B{len(batches) + 1:02}")
    counts[cell, code, condition, block] += 1
assert counts
writer = csv.writer(sys.stdout, lineterminator="\n")
writer.writerow(["cell_type", "donor", "condition", "batch", "cells"])
for key in sorted(counts):
    writer.writerow([*key, counts[key]])
print(
    study,
    sum(counts.values()),
    len(labels),
    len(batches),
    len(counts) - len({k[:3] for k in counts}),
    file=sys.stderr,
)
