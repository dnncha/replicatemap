import hashlib
import json
import statistics
import sys
from pathlib import Path

engine = hashlib.sha256(Path("docs/core.js").read_bytes()).hexdigest()
raw = [json.loads(s[7:]) for s in sys.stdin if s.startswith("RESULT ")]
assert len(raw) == 10
report = {}
for suite, reports in (("original", raw[::2]), ("atlas", raw[1::2])):
    common = {k: v for k, v in reports[0].items() if k not in ("timing_ms", "medians")}
    assert all(all(r[k] == v for k, v in common.items()) for r in reports)
    assert common["engine"] == engine
    for path, digest in common["inputs"].items():
        assert hashlib.sha256(Path(path).read_bytes()).hexdigest() == digest
    medians = [r["medians"] for r in reports]
    for r in reports:
        for name, values in r["timing_ms"].items():
            assert len(values) == 9 and statistics.median(values) == r["medians"][name]
    report[suite] = {
        **common,
        "median_ms": {k: statistics.median(m[k] for m in medians) for k in medians[0]},
        "wins": sum(m["including_index"] < m["numpy"] for m in medians),
        "runs": [
            {"median_ms": r["medians"], "samples_ms": r["timing_ms"]} for r in reports
        ],
    }
print(json.dumps(report, indent=2, ensure_ascii=False))
