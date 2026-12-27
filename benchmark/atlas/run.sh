#!/usr/bin/env bash
set -euo pipefail
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
work=$(mktemp -d)
export work
trap 'rm -rf "$work"' EXIT
curl -fsSL --retry 2 https://raw.githubusercontent.com/dnncha/replicatemap/a74d410532ce45d07caf2c695db91aac0727072e/docs/core.js -o "$work/old.cjs"
echo "146cd79eb5a8bfa8c1d80ec99dc45ed116a33fab9d2a287facf78d00c9295339  $work/old.cjs" | sha256sum --check
for COHORTS in benchmark/cohorts.json "$@"; do
  export COHORTS
  uv run --python 3.12 --with numpy==2.5.5 python benchmark/atlas/bench.py
done
