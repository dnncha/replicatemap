import collections
import csv
import sys

counts = collections.Counter()
for row in csv.DictReader(sys.stdin, delimiter="\t"):
    region = row["region"]
    donor = row["libraryID"].removeprefix(region + "_donor_")
    assert donor in ("1", "2", "3")
    counts[row["celltype"], "D" + donor, region] += 1
assert counts.total() == 8217
print("cell_type,donor,region,cells")
for key, value in sorted(counts.items()):
    print(*key, value, sep=",")
