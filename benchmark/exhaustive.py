import csv
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats.contingency import association


def fit(rows):
    if not len(rows):
        return 0, False
    rank = int(np.linalg.matrix_rank(rows))
    return rank, rank > np.linalg.matrix_rank(rows[:, :-1])


def audit(data, paired, adjusted, minimum, b):
    kept = data.loc[data.cells >= minimum]
    if paired:
        kept = kept.loc[kept.donor.duplicated(keep=False)]
    nuisance = ["batch", "donor"] if paired else ["batch"]
    matrix = pd.get_dummies(kept[nuisance], dtype=float)
    matrix["effect"] = (kept.condition == b).astype(float)
    rows = matrix.to_numpy()
    donors = kept.donor.to_numpy()
    rank, ok = fit(rows)
    critical = []
    for donor in sorted(set(donors)):
        _, remains = fit(rows[donors != donor])
        if ok and not remains:
            critical.append(donor)
        assert ok or not remains
    value = None
    if (
        not paired
        and adjusted
        and kept.batch.nunique() > 1
        and kept.condition.nunique() == 2
    ):
        value = float(association(pd.crosstab(kept.batch, kept.condition).to_numpy()))
    return [len(rows), rank, len(rows) - rank, ok, critical], value, len(set(donors))


cohorts = json.loads(Path("benchmark/cohorts.json").read_text())
out = csv.writer(sys.stdout, lineterminator="\n")
out.writerow(
    [
        "study",
        "condition_a",
        "condition_b",
        "design",
        "adjusted",
        "cell_type",
        "minimum",
        "profiles",
        "rank",
        "residual_df",
        "estimable",
        "essential_ids",
        "cramers_v",
        "status",
    ]
)
checked = deletions = scores = 0
for name, path, a, b, design, adjusted in cohorts:
    source = pd.read_csv(path, dtype=str, keep_default_na=False).rename(
        columns={"region": "condition"}
    )
    if name == "microglia_single_batch":
        source = source.loc[source.groupby("donor").batch.transform("nunique") == 1]
    source = source.loc[source.condition.isin([a, b])].copy()
    if not adjusted:
        source["batch"] = "all"
    source["cells"] = source.cells.astype(int)
    counts = source.groupby(
        ["cell_type", "donor", "condition", "batch"], as_index=False
    ).cells.sum()
    args = [
        "node",
        "cli.cjs",
        "-",
        "--donor",
        "donor",
        "--condition",
        "condition",
        "--type",
        "cell_type",
        "--count",
        "cells",
        "--details",
    ]
    args.extend(["--a", a, "--b", b, "--design", design])
    if adjusted:
        args.extend(["--batch", "batch"])
    for minimum in [1, 5, 10, 20, 50, 100]:
        report = json.loads(
            subprocess.check_output(
                [*args, "--minimum", str(minimum)],
                input=source.to_csv(index=False).encode(),
            )
        )
        results = {r["name"]: r["audit"] for r in report["results"]}
        assert set(results) == set(counts.cell_type)
        for label, group in counts.groupby("cell_type"):
            expected, value, n = audit(group, design == "paired", adjusted, minimum, b)
            result = results[label]
            observed = [
                result[k]
                for k in ("profiles", "rank", "residualDf", "estimable", "critical")
            ]
            assert expected == observed, (name, label, minimum, expected, observed)
            if value is None:
                assert result.get("cramersV") is None
            else:
                assert math.isclose(value, result["cramersV"], abs_tol=1e-12, rel_tol=0)
                scores += 1
            out.writerow(
                [
                    name,
                    a,
                    b,
                    design,
                    adjusted,
                    label,
                    minimum,
                    *expected[:-1],
                    " ".join(expected[-1]),
                    "" if value is None else round(value, 10),
                    result["status"],
                ]
            )
            checked += 1
            deletions += n
print(
    "Verified",
    checked,
    "designs,",
    deletions,
    "donor deletions and",
    scores,
    "associations",
    file=sys.stderr,
)
