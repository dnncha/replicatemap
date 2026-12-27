#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
curl -fsSL https://cells.ucsc.edu/whole-brain-perturb/meta.tsv | python3 benchmark/atlas/derive.py whole-brain-perturb "$work/cells.csv" | cmp - benchmark/atlas/whole-brain-perturb.csv
node benchmark/atlas/browser.cjs "$work/cells.csv"
