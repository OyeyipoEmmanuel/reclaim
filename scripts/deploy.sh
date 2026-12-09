#!/usr/bin/env bash
# Deploys every Reclaim package and realm, in dependency order, with gnokey.
#
#   scripts/deploy.sh <gnokey-key-name>
#
# Defaults target the Onyx testnet. Override with env vars:
#   REMOTE=https://rpc.onyx.testnets.gno.land:443  CHAIN_ID=onyx-1
#   GAS_FEE=1000000ugnot  GAS_WANTED=1000000000
#   ONLY="p/terms r/registry"   deploy only these (paths relative to the namespace's reclaim/)
#   GNOKEY_FLAGS="-home ~/.config/gno"   extra flags passed to gnokey
#
# Run scripts/set-namespace.sh first. Packages that already exist on chain are skipped.
set -euo pipefail
KEY="${1:?usage: deploy.sh <gnokey-key-name>}"
REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
CHAIN_ID="${CHAIN_ID:-onyx-1}"
GAS_FEE="${GAS_FEE:-1000000ugnot}"
GAS_WANTED="${GAS_WANTED:-1000000000}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

NS="$(basename "$(dirname "$(ls -d "$ROOT"/realms/p/*/reclaim | head -1)")")"
if [ "$NS" = "reclaim" ] || [ ! -d "$ROOT/realms/p/$NS/reclaim" ]; then
  echo "Run scripts/set-namespace.sh <your-namespace> first."; exit 1
fi

# Order matters: each entry only imports entries above it.
ORDER="p/terms p/size p/owned r/registry r/index r/demo/unfairbook r/demo/fairbook r/demo/expiringboard r/demo/drain r/home"
[ -n "${ONLY:-}" ] && ORDER="$ONLY"

exists() { # 0 if the package is already on chain
  local data; data="$(printf '%s' "$1" | base64 | tr -d '\n')"
  curl -s -m 20 "${REMOTE%/}/abci_query?path=%22vm/qfile%22&data=%22${data}%22" | grep -qE '"Data": *"[^"]'
}

for item in $ORDER; do
  kind="${item%%/*}"; rest="${item#*/}"
  dir="$ROOT/realms/$kind/$NS/reclaim/$rest"
  path="gno.land/$kind/$NS/reclaim/$rest"
  if exists "$path"; then echo "skip   $path (already deployed)"; continue; fi
  echo "deploy $path"
  gnokey maketx addpkg \
    -pkgdir "$dir" -pkgpath "$path" \
    -gas-fee "$GAS_FEE" -gas-wanted "$GAS_WANTED" \
    -broadcast -chainid "$CHAIN_ID" -remote "$REMOTE" \
    ${GNOKEY_FLAGS:-} "$KEY"
  # Wait until the chain serves it, so the next tx signs with the updated sequence.
  for _ in $(seq 1 30); do exists "$path" && break; sleep 2; done
  exists "$path" || { echo "$path did not appear on chain; stopping."; exit 1; }
  sleep 3
done

cat <<EOF

Done. Next, from the same key:
  gnokey maketx call -pkgpath gno.land/r/$NS/reclaim/index -func Bootstrap \\
    -gas-fee $GAS_FEE -gas-wanted $GAS_WANTED -broadcast -chainid $CHAIN_ID -remote $REMOTE $KEY
  gnokey maketx call -pkgpath gno.land/r/$NS/reclaim/demo/fairbook -func RegisterWithReclaim \\
    -gas-fee $GAS_FEE -gas-wanted $GAS_WANTED -broadcast -chainid $CHAIN_ID -remote $REMOTE $KEY
  gnokey maketx call -pkgpath gno.land/r/$NS/reclaim/demo/expiringboard -func RegisterWithReclaim \\
    -gas-fee $GAS_FEE -gas-wanted $GAS_WANTED -broadcast -chainid $CHAIN_ID -remote $REMOTE $KEY
Pages: https://onyx.testnets.gno.land/r/$NS/reclaim/home
EOF
