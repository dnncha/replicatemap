import collections
import csv
import sys

counts = collections.Counter()
donors = {}
for row in csv.DictReader(sys.stdin, delimiter="\t"):
    donor = donors.setdefault(row["Donor_ID"], f"P{len(donors)+1:02}")
    counts[row["Clusters"], donor, row["Disease_state"], row["Chemistry"]] += 1
assert len(donors) == 48 and counts.total() == 245878
print("cell_type,donor,condition,batch,cells")
for key, value in sorted(counts.items()):
    print(*key, value, sep=",")
