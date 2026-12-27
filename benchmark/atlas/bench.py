import collections
import csv
import hashlib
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

work = Path(os.environ["work"])
cohorts = json.loads(
    Path(os.environ.get("COHORTS", "benchmark/cohorts.json")).read_text()
)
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


current = node("../docs/core.js", "current")
old = node(str(work / "old.cjs"), "old")
assert old["output"] == current["output"]
actual = {tuple(r[:3]): r[3:] for r in current["output"]}
assert len(actual) == len(keys) and set(actual) == set(keys)
counted, samples = timed(independent_count)
for j, key in enumerate(keys, 1):
    profiles, rank, ok, critical, left, right, status = actual[key]
    if j in inputs:
        assert (rank, ok, critical) == counted[j]
        assert profiles == len(inputs[j][1]) * (2 if inputs[j][-1] else 1)
    else:
        assert (profiles, rank, ok, critical) == (0, 0, False, [])
    joint[status] += 1
times = {
    "numpy": samples,
    "previous": old["rebuilt"]["ms"],
    "including_index": current["rebuilt"]["ms"],
    "indexed": current["samples"]["ms"],
}
report = {
    "engine": hashlib.sha256(Path("docs/core.js").read_bytes()).hexdigest(),
    "python": sys.version.split()[0],
    "platform": platform.machine(),
    "node": current["node"],
    "numpy": version("numpy"),
    "inputs": manifest,
    "cohorts": totals,
    "designs": len(keys),
    "nonempty": len(prepared),
    "critical": sum(len(v[2]) for v in counted.values()),
    "status": joint,
    "timing_ms": times,
    "medians": {k: statistics.median(v) for k, v in times.items()},
}
print("RESULT", json.dumps(report, separators=(",", ":")))
