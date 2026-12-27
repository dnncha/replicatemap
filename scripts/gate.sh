#!/usr/bin/env bash
set -euo pipefail
if [[ ${1:-} == --static ]]; then
  for file in docs/*.js cli.cjs test/*.cjs; do node --check "$file"; done
  exit
fi
npm ci --ignore-scripts --no-audit --no-fund
npm test
npx playwright install chromium
npm run check
