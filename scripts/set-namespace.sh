#!/usr/bin/env bash
# Rewrites the on-chain namespace "reclaim" to yours in every Gno path, gnomod.toml,
# link, and in the SDK/web defaults.
#
#   scripts/set-namespace.sh g1youraddress...      # deploy under your address
#   scripts/set-namespace.sh yourname              # deploy under a registered username
set -euo pipefail
NS="${1:?usage: set-namespace.sh <namespace>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

files=$(grep -rlE \
    --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=dist --exclude-dir=.output --exclude-dir=.wxt \
    '(gno\.land)?/[pr]/reclaim(/|\b)' realms packages apps services cmd internal docs scripts testdata deploy .github \
    README.md docker-compose.yml 2>/dev/null \
  | grep -vE 'set-namespace\.sh' || true)
for f in $files; do
  sed -i -E "s#(gno\.land)?/([pr])/reclaim(/|\b)#\1/\2/${NS}/reclaim\3#g" "$f"
done
# realms/p/reclaim -> realms/p/<ns>/reclaim keeps the repo layout mirroring chain paths.
for kind in p r; do
  if [ -d "realms/$kind/reclaim" ] && [ ! -d "realms/$kind/$NS" ]; then
    mkdir -p "realms/$kind/$NS"
    git mv "realms/$kind/reclaim" "realms/$kind/$NS/reclaim" 2>/dev/null || mv "realms/$kind/reclaim" "realms/$kind/$NS/reclaim"
  fi
done
echo "namespace set to $NS — paths are now gno.land/{p,r}/$NS/reclaim/..."
