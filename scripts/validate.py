import collections
import csv
import io
import json
import random
import subprocess
from pathlib import Path

import numpy as np

rng = random.Random(9017)
checked = deletions = 0
overlap = collections.Counter()


def fit(rows, paired):
    if not rows:
        return 0, False
    donors, batches, condition = zip(*rows)
    nuisance = [np.equal(batches, level) for level in sorted(set(batches))]
    if paired:
        nuisance.extend(np.equal(donors, level) for level in sorted(set(donors)))
    reduced = np.array(nuisance, dtype=float).T
    full = np.column_stack((reduced, condition))
    rank = np.linalg.matrix_rank(full)
    return int(rank), bool(rank > np.linalg.matrix_rank(reduced))


def validate(text, design, a, b, cutoff, batch=True):
    global checked, deletions
    paired = design == "paired"
    conditions = [a, b]
    groups = collections.defaultdict(list)
    for row in csv.DictReader(io.StringIO(text)):
        c = row.get("condition", row.get("region"))
        if c in conditions:
            groups[row["cell_type"]].append((row["donor"], row.get("batch", "one"), conditions.index(c), int(row["cells"])))
    args = ["node", "cli.cjs", "-", "--donor", "donor", "--type", "cell_type", "--condition", "condition" if batch else "region", "--count", "cells", "--a", a, "--b", b, "--design", design, "--minimum", str(cutoff), "--details"]
    if batch:
        args += ["--batch", "batch"]
    report = json.loads(subprocess.check_output(args, input=text.encode()))
    assert set(groups) == {r["name"] for r in report["results"]}
    stats = collections.Counter()
    for r in report["results"]:
        data = groups[r["name"]]
        rows = [(d, k, c) for d, k, c, n in data if n >= cutoff]
        if paired:
            frequency = collections.Counter(d for d, k, c in rows)
            rows = [row for row in rows if frequency[row[0]] == 2]
        rank, estimable = fit(rows, paired)
        common = {k for d, k, c in rows if c == 0} & {k for d, k, c in rows if c == 1}
        overlap[design, bool(common), estimable] += 1
        critical = []
        if estimable:
            for d in sorted({row[0] for row in rows}):
                deletions += 1
                if not fit([row for row in rows if row[0] != d], paired)[1]:
                    critical.append(d)
        audit = r["audit"]
        expected = [len(rows), rank, len(rows) - rank, estimable, critical]
        observed = [audit[k] for k in ("profiles", "rank", "residualDf", "estimable", "critical")]
        assert expected == observed, (data, cutoff, design, expected, observed)
        stats[audit["status"]] += 1
        checked += 1
    return stats


def generated(design):
    rows = ["cell_type,donor,condition,batch,cells"]
    for i in range(1000):
        levels = rng.randint(1, 7)
        for j in range(rng.randint(2, 12)):
            sides = ["A", "B"] if design == "paired" else ["AB"[j % 2]]
            for c in sides:
                rows.append(f"T{i},D{j},{c},B{rng.randrange(levels)},{rng.randint(1, 12)}")
    return "\n".join(rows)


print("NumPy", np.__version__)
for design in ["paired", "independent"]:
    print(design, validate(generated(design), design, "A", "B", 3))
print("generated", checked, deletions)
print("shared batch vs estimable", overlap)
retina = Path("docs/retina.csv").read_text()
islets = Path("docs/islets.csv").read_text()
for cutoff in [1, 5, 10, 20, 50, 100]:
    print("retina", cutoff, validate(retina, "paired", "fovea", "peripheral", cutoff, False))
    for a, b in [("ND", "T2D"), ("ND", "PD"), ("PD", "T2D")]:
        print(a, b, cutoff, validate(islets, "independent", a, b, cutoff))
print("verified", checked, "designs and", deletions, "donor deletions")
