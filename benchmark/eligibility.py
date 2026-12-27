import json
from collections import Counter
from pathlib import Path

import pandas as pd
from anndata import AnnData
from pbcheck import audit_design

totals = Counter()
examples = []
cohorts = json.loads(Path("benchmark/cohorts.json").read_text())
for name, path, a, b, design, adjusted in cohorts:
    if design != "independent":
        continue
    source = pd.read_csv(path, dtype=str, keep_default_na=False)
    if name == "microglia_single_batch":
        source = source.loc[source.groupby("donor").batch.transform("nunique") == 1]
    source = source.loc[source.condition.isin([a, b])].copy()
    source["cells"] = source.cells.astype(int)
    if not adjusted:
        source["batch"] = "all"
    counts = source.groupby(
        ["cell_type", "donor", "condition", "batch"], as_index=False
    ).cells.sum()
    for label, group in counts.groupby("cell_type"):
        for minimum in [1, 5, 10, 20, 50, 100]:
            kept = group.loc[group.cells >= minimum]
            if kept.condition.nunique() != 2:
                continue
            obs = kept.loc[
                kept.index.repeat(kept.cells), ["donor", "condition", "batch"]
            ].reset_index(drop=True)
            obs.index = obs.index.astype(str)
            batch = ["batch"] if adjusted else []
            report = audit_design(AnnData(obs=obs), batch_cols=batch)
            totals["audits"] += 1
            if not report.usable_for_pseudobulk:
                continue
            totals["eligible"] += 1
            if not adjusted:
                continue
            for donor in kept.donor:
                reduced = kept.loc[kept.donor != donor]
                if reduced.groupby("batch").condition.nunique().max() != 1:
                    continue
                after = audit_design(
                    AnnData(obs=obs.loc[obs.donor != donor].copy()), batch_cols=batch
                )
                assert after.batch_separates_condition["batch"]
                examples.append(
                    {
                        "study": name,
                        "a": a,
                        "b": b,
                        "label": label,
                        "minimum": minimum,
                        "donor": donor,
                        "donors": report.donors_per_group,
                        "cells": report.n_cells,
                        "cramers_v": report.batch_confounded["batch"],
                        "flags": report.flags,
                        "after_separated": bool(
                            after.batch_separates_condition["batch"]
                        ),
                    }
                )
print(json.dumps(dict(**totals, examples=examples), default=int, ensure_ascii=False))
