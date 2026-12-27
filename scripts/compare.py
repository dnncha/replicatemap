import collections
import csv
import sys

groups = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
for row in csv.DictReader(sys.stdin):
    groups[row["cell_type"]][row["region"]][row["donor"]] += int(row["cells"])
for threshold in (1, 5, 10, 20, 50):
    pooled = distinct = paired = 0
    for regions in groups.values():
        sides = [regions["fovea"], regions["peripheral"]]
        pooled += all(sum(values.values()) >= 3 * threshold for values in sides)
        distinct += all(len(values) >= 3 for values in sides)
        retained = [{d for d, n in values.items() if n >= threshold} for values in sides]
        paired += len(retained[0] & retained[1]) >= 3
    print(threshold, pooled, distinct, paired)
