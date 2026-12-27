import csv
import json
from pathlib import Path

donors = {}
types = {}
with Path("benchmark/atlas/eqtl-autoimmune.csv").open() as source:
    for row in csv.DictReader(source):
        donor = row["donor"]
        assert donors.setdefault(donor, row["condition"]) == row["condition"]
        types.setdefault(row["cell_type"], {})[donor] = int(row["cells"])
ids = sorted(donors)
assert ids == [f"D{i + 1:04d}" for i in range(len(ids))]
matrix = {label: [counts.get(d, 0) for d in ids] for label, counts in types.items()}
print(
    "const bloodAtlas = "
    + json.dumps([[donors[d] for d in ids], matrix], separators=(",", ":"))
    + ";"
)
