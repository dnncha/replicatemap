#!/usr/bin/env bash
set -euo pipefail
curl -fsSL --retry 2 https://raw.githubusercontent.com/dnncha/replicatemap/a99e89722c423eaa4c8fed4e5d462b5370b8a9d9/docs/core.js -o "$work/old.cjs"
echo "8210c11a0b8458517fea8fc2597042045dc789de1872f028a66edf7746763601  $work/old.cjs" | sha256sum --check
python -u benchmark/compare.py
