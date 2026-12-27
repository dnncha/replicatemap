import collections
import csv
import hashlib
import sys
from contextlib import nullcontext

study = sys.argv[1]
fields = {
    "whole-brain-perturb": ("predicted_group", "source", "sex"),
    "mouse-organogenesis": ("Main_cell_type", "embryo_id", "embryo_sex"),
    "eqtl-autoimmune": ("predicted_celltype_l2", "donor_id", "sex"),
    "caudate-aud": ("Cell_Type", "Sample", "Classification"),
}
columns = sys.stdin.buffer.readline()
digest = hashlib.sha256(columns)
idx = [columns.decode().strip().split("\t").index(k) for k in fields[study]]
totals = collections.Counter()
labels = {}
groups = collections.defaultdict(set)
with (
    open(sys.argv[2], "w", newline="") if len(sys.argv) > 2 else nullcontext()
) as projected:
    if projected:
        cells = csv.writer(projected, lineterminator="\n")
        cells.writerow(["cell_type", "donor", "condition"])
    for row in sys.stdin.buffer:
        digest.update(row)
        data = row.rstrip(b"\r\n").split(b"\t")
        label, donor, condition = (data[i].decode() for i in idx)
        if label == "NA":
            label = "Unassigned"
        code = labels.setdefault(donor, f"D{len(labels) + 1:04d}")
        groups[condition].add(code)
        totals[label, code, condition] += 1
        if projected:
            cells.writerow((label, code, condition))
print(
    "SOURCE",
    study,
    digest.hexdigest(),
    sum(totals.values()),
    len(totals),
    len(labels),
    {k: len(v) for k, v in groups.items()},
    len({k[0] for k in totals}),
    file=sys.stderr,
)
writer = csv.writer(sys.stdout, lineterminator="\n")
writer.writerow(["cell_type", "donor", "condition", "cells"])
for key in sorted(
    totals, key=lambda k: ("NA" if k[0] == "Unassigned" else k[0], k[1], k[2])
):
    writer.writerow([*key, totals[key]])
