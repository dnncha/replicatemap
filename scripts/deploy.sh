#!/usr/bin/env bash
set -euo pipefail
git fetch origin main
sha=$(git rev-parse origin/main)
test "$sha" = "$(git rev-parse HEAD)"
test -z "$(git status --porcelain)"
endpoint=repos/dnncha/replicatemap/pages
if ! gh api "$endpoint" --silent 2>/dev/null; then
  gh api -X POST "$endpoint" -f 'source[branch]=main' -f 'source[path]=/docs' --silent
fi
url=$(gh api "$endpoint" --jq .html_url)
for attempt in {1..30}; do
  if [[ "$(gh api "$endpoint/builds/latest" --jq '.status + ":" + .commit' 2>/dev/null || true)" = "built:$sha" ]]; then
    ok=true
    for file in docs/*; do
      curl -fsSL --max-time 15 "${url%/}/${file#docs/}?revision=$sha" | cmp - "$file" || ok=false
    done
    if "$ok"; then
      printf '%s %s\n' "$url" "$sha"
      exit 0
    fi
  fi
  sleep 6
done
exit 1
