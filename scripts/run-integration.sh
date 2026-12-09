#!/usr/bin/env bash
# Runs Reclaim's txtar integration tests inside a checkout of gnolang/gno.
#   GNO_REPO=~/gno scripts/run-integration.sh
# The Reclaim packages are copied into the repo's examples tree (where `loadpkg`
# looks them up) for the duration of the run, then removed.
set -euo pipefail
RECLAIM="$(cd "$(dirname "$0")/.." && pwd)"
GNO_REPO="${GNO_REPO:-$HOME/gno}"
DEST="$GNO_REPO/gno.land/pkg/integration/testdata"
EX="$GNO_REPO/examples/gno.land"
[ -d "$DEST" ] || { echo "gno repo not found at $GNO_REPO (set GNO_REPO)"; exit 1; }

# The namespace is whatever scripts/set-namespace.sh left in realms/{p,r}/<ns>/reclaim.
NS="$(basename "$(dirname "$(ls -d "$RECLAIM"/realms/p/*/reclaim | head -1)")")"

cleanup() {
  for k in p r; do
    rm -rf "$EX/$k/$NS/reclaim"
    rmdir "$EX/$k/$NS" 2>/dev/null || true
  done
  rm -f "$DEST"/reclaim_*.txtar
}
trap cleanup EXIT
cleanup
for k in p r; do
  mkdir -p "$EX/$k/$NS"
  cp -r "$RECLAIM/realms/$k/$NS/reclaim" "$EX/$k/$NS/reclaim"
done
cp "$RECLAIM"/realms/testdata/*.txtar "$DEST/"

cd "$GNO_REPO/gno.land"
go test ./pkg/integration -run 'TestTestdata/reclaim_' -count=1 "$@"
