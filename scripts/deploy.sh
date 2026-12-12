#!/usr/bin/env bash
# Deploys every Reclaim package and realm, in dependency order, with gnokey.
#
#   scripts/deploy.sh <gnokey-key-name>
#
# Defaults target the Onyx testnet. Override with env vars:
#   REMOTE=https://rpc.onyx.testnets.gno.land:443  CHAIN_ID=onyx-1
#   (community node if the official one is down: https://gno-onyx-rpc.bonynode.online)
#   GAS_FEE=1000000ugnot  GAS_WANTED=1000000000
#   ONLY="p/terms r/registry"   deploy only these (paths relative to the namespace's reclaim/)
#   GNOKEY_FLAGS="-home ~/.config/gno"   extra flags passed to gnokey
#
# Run scripts/set-namespace.sh first. Packages that already exist on chain are skipped.
set -euo pipefail
KEY="${1:?usage: deploy.sh <gnokey-key-name>}"
REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
CHAIN_ID="${CHAIN_ID:-onyx-1}"
GAS_FEE="${GAS_FEE:-2000000ugnot}"
GAS_WANTED="${GAS_WANTED:-1000000000}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

NS="$(basename "$(dirname "$(ls -d "$ROOT"/realms/p/*/reclaim | head -1)")")"
if [ "$NS" = "reclaim" ] || [ ! -d "$ROOT/realms/p/$NS/reclaim" ]; then
  echo "Run scripts/set-namespace.sh <your-namespace> first."; exit 1
fi

# Order matters: each entry only imports entries above it.
ORDER="p/terms p/size p/owned r/registry r/index r/demo/unfairbook r/demo/fairbook r/demo/expiringboard r/demo/drain r/home"
[ -n "${ONLY:-}" ] && ORDER="$ONLY"

status() { # live | inert (parked, waiting for an approver) | absent
  local data; data="$(printf '%s' "$1" | base64 | tr -d '\n')"
  curl -s -m 20 "${REMOTE%/}/abci_query?path=%22vm/qpkgmeta_json%22&data=%22${data}%22" \
    | grep -o '"Data": *"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/' | base64 -d 2>/dev/null \
    | grep -o '"status":"[a-z]*"' | cut -d'"' -f4
}

# Fail fast if the node doesn't answer. If the official node is slow or down,
# a community node works too, e.g. REMOTE=https://gno-onyx-rpc.bonynode.online:443
got="$(curl -s -m 20 "${REMOTE%/}/status" | grep -o '"network": *"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/')" || true
if [ -z "$got" ]; then echo "No answer from $REMOTE. Set REMOTE to another node for $CHAIN_ID."; exit 1; fi
if [ "$got" != "$CHAIN_ID" ]; then echo "$REMOTE is on chain $got, not $CHAIN_ID."; exit 1; fi
echo "Node $REMOTE is on $CHAIN_ID."

# A status check: the old qfile probe can't tell
# a parked package from a missing one, and resubmitting a parked package
# replaces it and restarts its approval.
[ -n "$(status gno.land/p/nt/avl/v0)" ] || { echo "$REMOTE can't report package status (vm/qpkgmeta_json)."; exit 1; }

# Some networks (Onyx) are "inert": a new package is parked until a package
# approver enables it. Each package here imports the ones before it, so stop
# at the first one that isn't live yet and re-run once it is.
for item in $ORDER; do
  kind="${item%%/*}"; rest="${item#*/}"
  dir="$ROOT/realms/$kind/$NS/reclaim/$rest"
  path="gno.land/$kind/$NS/reclaim/$rest"
  st="$(status "$path")"
  case "$st" in
    live) echo "skip   $path (live)"; continue ;;
    inert) echo "wait   $path is parked, waiting for a package approver. Re-run this script once it's live."; exit 0 ;;
  esac
  echo "deploy $path"
  gnokey maketx addpkg \
    -pkgdir "$dir" -pkgpath "$path" \
    -gas-fee "$GAS_FEE" -gas-wanted "$GAS_WANTED" \
    -broadcast -chainid "$CHAIN_ID" -remote "$REMOTE" \
    ${GNOKEY_FLAGS:-} "$KEY"
  # Wait until it's live (or parked), so the next tx signs with the updated sequence.
  for _ in $(seq 1 60); do st="$(status "$path")"; [ "$st" = live ] && break; sleep 3; done
  case "$st" in
    live) sleep 3 ;;
    inert) echo "wait   $path is parked, waiting for a package approver. Re-run this script once it's live."; exit 0 ;;
    *) echo "$path did not appear on chain; stopping."; exit 1 ;;
  esac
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
