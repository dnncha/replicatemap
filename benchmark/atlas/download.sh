#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if [[ "$#" == 0 ]]; then set -- whole-brain-perturb mouse-organogenesis eqtl-autoimmune caudate-aud; fi
for study in "$@"; do
  curl -fsSL "https://cells.ucsc.edu/$study/meta.tsv" | python3 benchmark/atlas/derive.py "$study" "$work/cells.csv" > "$work/aggregate.csv"
  cmp "benchmark/atlas/$study.csv" "$work/aggregate.csv"
  node benchmark/atlas/stream.cjs "$work/cells.csv" "benchmark/atlas/$study.csv"
done
