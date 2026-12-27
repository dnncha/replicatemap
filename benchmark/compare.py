import collections
import csv
import hashlib
import io
import json
import os
import platform
import statistics
import subprocess
import sys
import time
from importlib.metadata import version
from pathlib import Path

import numpy as np
import pandas as pd
from anndata import AnnData
from pbcheck import audit_design
from statsmodels.tools.tools import isestimable

work = Path(os.environ["work"])
cohorts = json.loads(Path("benchmark/cohorts.json").read_text())
cutoffs = (1, 5, 10, 20, 50, 100)
prepared = []
basics = []
inputs = {}
keys = []
totals = {}
joint = collections.Counter()
manifest = {}
for index, (study, file, a, b, design, adjusted) in enumerate(cohorts):
    manifest[file] = hashlib.sha256(Path(file).read_bytes()).hexdigest()
    with open(file) as handle:
        rows = list(csv.DictReader(handle))
    batches = collections.defaultdict(set)
    for r in rows:
        batches[r["donor"]].add(r.get("batch"))
    groups = collections.defaultdict(collections.Counter)
    paired = design == "paired"
    for r in rows:
        c = r.get("condition", r.get("region"))
        if c not in (a, b):
            continue
        donor = r["donor"]
        if study == "microglia_single_batch" and len(batches[donor]) != 1:
            continue
        groups[r["cell_type"]][
            donor, r["batch"] if adjusted else "one", int(c == b)
        ] += int(r["cells"])
    totals[index] = [study, len(groups), sum(sum(g.values()) for g in groups.values())]
    for cutoff in cutoffs:
        for label, group in sorted(groups.items()):
            key = (index, cutoff, label)
            retained = [row for row, n in group.items() if n >= cutoff]
            if paired:
                assert not adjusted
                freq = collections.Counter(d for d, _, _ in retained)
                retained = [r for r in retained if freq[r[0]] == 2 and r[2] == 1]
            sizes = collections.Counter((k, y) for d, k, y in retained)
            candidates = [i for i, (d, k, y) in enumerate(retained) if sizes[k, y] == 1]
            keys.append(key)
            if not retained:
                continue
            donors, blocks, side = zip(*retained)
            labels = np.unique(blocks, return_inverse=True)[1]
            if paired:
                x = np.ones((len(donors), 1))
            else:
                x = np.column_stack((np.eye(max(labels) + 1)[labels], side))
            contrast = np.eye(1, x.shape[1], x.shape[1] - 1)[0]
            job = len(keys)
            inputs[job] = [key, donors, blocks, side, candidates, paired]
            prepared.append(
                (job, x, contrast, candidates, donors, paired, labels, np.array(side))
            )
            if not paired and cutoff == 1 and len(set(side)) == 2:
                frame = pd.DataFrame(retained, columns=["donor", "batch", "condition"])
                frame["condition"] = frame["condition"].map({0: a, 1: b})
                frame = frame.loc[
                    frame.index.repeat([group[r] for r in retained])
                ].reset_index(drop=True)
                frame.index = frame.index.astype(str)
                basics.append((key, AnnData(obs=frame), a, b, adjusted))

with (work / "profiles.tsv").open("w") as stream:
    print("job", "donor", "batch", "side", "candidate", "paired", sep="\t", file=stream)
    for j, (_, donors, blocks, side, candidates, paired) in inputs.items():
        for i, (d, k, y) in enumerate(zip(donors, blocks, side)):
            print(j, d, k, y, int(i in candidates), int(paired), sep="\t", file=stream)


def matrix_check():
    answer = {}
    for job, x, contrast, candidates, donors, paired, _, _ in prepared:
        ok = bool(isestimable(contrast, x))
        rank = int(np.linalg.matrix_rank(x)) + (len(x) if paired else 0)
        critical = []
        if ok:
            for i in candidates:
                if len(x) == 1 or not isestimable(contrast, np.delete(x, i, axis=0)):
                    critical.append(donors[i])
        answer[job] = (rank, ok, sorted(critical))
    return answer


def independent_count():
    answer = {}
    for job, x, _, _, donors, paired, labels, side in prepared:
        if paired:
            answer[job] = (len(x) + 1, True, list(donors) if len(donors) == 1 else [])
            continue
        n = np.bincount(labels * 2 + side, minlength=2 * (x.shape[1] - 1)).reshape(
            -1, 2
        )
        mixed = np.flatnonzero((n[:, 0] > 0) & (n[:, 1] > 0))
        critical = []
        if len(mixed) == 1:
            k = mixed[0]
            critical = [
                donors[i] for i in np.flatnonzero((labels == k) & (n[k, side] == 1))
            ]
        answer[job] = (len(n) + int(len(mixed) > 0), bool(len(mixed)), sorted(critical))
    return answer


def native():
    return [
        (
            key,
            audit_design(adata, batch_cols=["batch"] if adjusted else []),
            a,
            b,
            adjusted,
        )
        for key, adata, a, b, adjusted in basics
    ]


def timed(fn, warm=5, runs=9):
    samples = []
    for i in range(warm + runs):
        start = time.perf_counter()
        answer = fn()
        elapsed = (time.perf_counter() - start) * 1000
        if i >= warm:
            samples.append(round(elapsed, 4))
    return answer, samples


def node(path, name):
    out = work / (name + ".json")
    subprocess.run(["node", "benchmark/run.cjs", path, str(out)], check=True)
    return json.loads(out.read_text())


print("Designs", len(keys), "nonempty", len(inputs), "basic", len(basics), flush=True)
current = node("../docs/core.js", "current")
old = node(str(work / "old.cjs"), "old")
assert old["output"] == current["output"]
actual = {tuple(r[:3]): r[3:] for r in current["output"]}
assert len(actual) == len(keys) and set(actual) == set(keys)
times = {}
times["current"] = current["samples"]["ms"]
times["old"] = old["samples"]["ms"]
times["including_index"] = current["rebuilt"]["ms"]
counted, times["numpy_grouped"] = timed(independent_count)
sm, times["statsmodels"] = timed(matrix_check)
subprocess.run(["R", "--vanilla", "--slave", "-f", "benchmark/limma.R"], check=True)
times["limma"] = list(map(float, (work / "limma.ms").read_text().split(",")))
limma = {}
for line in (work / "limma.txt").read_text().splitlines():
    j, rank, ok, ids = line.split("|")
    limma[int(j)] = (int(rank), ok == "1", ids.split(",") if ids else [])
assert set(sm) == set(limma) == set(inputs)
for j, key in enumerate(keys, 1):
    profiles, rank, ok, critical, left, right, status = actual[key]
    if j not in inputs:
        assert (profiles, rank, ok, critical) == (0, 0, False, [])
        continue
    _, donors, blocks, sides, candidates, paired = inputs[j]
    assert profiles == len(donors) * (2 if paired else 1)
    assert (rank, ok, critical) == sm[j] == limma[j] == counted[j], (
        key,
        actual[key],
        sm[j],
        limma[j],
        counted[j],
    )
    joint[status] += 1
print("Matched rank, estimability and essential IDs", joint, flush=True)
native_results, times["pbcheck"] = timed(native, 2, 7)
for key, result, a, b, adjusted in native_results:
    profiles, rank, ok, critical, left, right, status = actual[key]
    assert [left, right] == [result.donors_per_group[a], result.donors_per_group[b]]
    assert result.donor_nests_in_condition
    assert (not result.batch_separates_condition.get("batch", False)) == ok
    assert (min(left, right) >= 3 and ok) == bool(result.usable_for_pseudobulk)
tables = collections.defaultdict(list)
for key, adata, a, b, adjusted in basics:
    index, _, cell_type = key
    tables[index].append(adata.obs.assign(cell_type=cell_type))
exports = []
for index, frames in tables.items():
    _, _, a, b, _, adjusted = cohorts[index]
    text = (
        pd.concat(frames, ignore_index=True)
        .sample(frac=1, random_state=9017)
        .to_csv(index=False)
    )
    exports.append([index, text, a, b, adjusted])
(work / "cells.json").write_text(json.dumps(exports))


def from_csv():
    output = []
    for index, text, a, b, adjusted in exports:
        frame = pd.read_csv(io.StringIO(text), dtype=str, keep_default_na=False)
        frame.index = frame.index.astype(str)
        for label, obs in frame.groupby("cell_type", sort=False):
            result = audit_design(
                AnnData(obs=obs), batch_cols=["batch"] if adjusted else []
            )
            output.append(
                [
                    index,
                    label,
                    result.n_cells,
                    result.donors_per_group[a],
                    result.donors_per_group[b],
                    not result.batch_separates_condition.get("batch", False),
                    bool(result.usable_for_pseudobulk),
                    result.batch_confounded.get("batch"),
                ]
            )
    return output


subprocess.run(["node", "benchmark/cells.cjs"], check=True)
raw = json.loads((work / "cells-results.json").read_text())
times["csv_replicatemap"] = raw["ms"]
csv_answer, times["csv_pbcheck"] = timed(from_csv, 2, 7)
v_checked = 0
for expected, observed in zip(sorted(csv_answer), sorted(raw["output"]), strict=True):
    assert expected[:-1] == observed[:-1], (expected, observed)
    if expected[-1] is None or np.isnan(expected[-1]):
        assert observed[-1] is None
    else:
        assert abs(expected[-1] - observed[-1]) <= 0.000500000001, (expected, observed)
        v_checked += 1

report = {
    "cramers_v": v_checked,
    "engine": hashlib.sha256(Path("docs/core.js").read_bytes()).hexdigest(),
    "per_cohort": [
        dict(collections.Counter(v[-1] for k, v in actual.items() if k[0] == i))
        for i in range(len(cohorts))
    ],
    "versions": {
        k: version(k)
        for k in ("statsmodels", "numpy", "pandas", "pbcheck", "scipy", "anndata")
    },
    "python": sys.version.split()[0],
    "node": current["node"],
    "platform": platform.machine(),
    "inputs": manifest,
    "cohorts": totals,
    "designs": len(keys),
    "nonempty": len(prepared),
    "critical": sum(len(v[2]) for v in sm.values()),
    "candidate_deletions": sum(len(d[4]) for d in inputs.values()),
    "all_deletions": sum(len(d[1]) for d in inputs.values()),
    "basic": len(basics),
    "basic_cells": sum(d.n_obs for _, d, *_ in basics),
    "status": joint,
    "timing_ms": times,
    "medians": {k: statistics.median(v) for k, v in times.items()},
}
print("RESULT", json.dumps(report, separators=(",", ":")))
