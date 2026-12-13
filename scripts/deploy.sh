#!/usr/bin/env bash
# Deploys every Reclaim package and realm, in dependency order, with gnokey.
#
#   scripts/deploy.sh <gnokey-key-name>
#
# Defaults target gno.land mainnet (gnoland-1). Override with env vars:
#   Onyx testnet: REMOTE=https://gno-onyx-rpc.bonynode.online:443 CHAIN_ID=onyx-1
#   GAS_FEE=150000ugnot  GAS_WANTED=100000000   (publishes used 10-45M gas on Onyx)
#   WAIT_LIVE=900   seconds to wait for each round to be enabled before stopping
#                   (default 900 on mainnet, whose approver is automatic; 0 elsewhere)
#   ONLY="p/terms r/registry"   deploy only these, as one round
#   ALL=1   on inert networks, submit every round without waiting for approval
#           (approvers must then enable the rounds in order) (paths relative to the namespace's reclaim/)
#   GNOKEY_FLAGS="-home ~/.config/gno"   extra flags passed to gnokey
#
# Run scripts/set-namespace.sh first. Packages that already exist on chain are skipped.
set -euo pipefail
KEY="${1:?usage: deploy.sh <gnokey-key-name>}"
REMOTE="${REMOTE:-https://rpc.gno.land:443}"
CHAIN_ID="${CHAIN_ID:-gnoland-1}"
GAS_FEE="${GAS_FEE:-150000ugnot}"
GAS_WANTED="${GAS_WANTED:-100000000}"
if [ "$CHAIN_ID" = gnoland-1 ]; then WAIT_LIVE="${WAIT_LIVE:-900}"; else WAIT_LIVE="${WAIT_LIVE:-0}"; fi
case "$CHAIN_ID" in
  gnoland-1) WEB=https://gno.land ;;
  onyx-1) WEB=https://onyx.testnets.gno.land ;;
  *) WEB="" ;;
esac
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

NS="$(basename "$(dirname "$(ls -d "$ROOT"/realms/p/*/reclaim | head -1)")")"
if [ "$NS" = "reclaim" ] || [ ! -d "$ROOT/realms/p/$NS/reclaim" ]; then
  echo "Run scripts/set-namespace.sh <your-namespace> first."; exit 1
fi

# Rounds: each package only imports packages from earlier rounds, so a whole
# round can be submitted (and approved) at once.
ROUNDS=(
  "p/terms p/size"
  "p/owned r/registry"
  "r/index r/demo/unfairbook r/demo/fairbook r/demo/expiringboard"
  "r/demo/drain r/home"
)
[ -n "${ONLY:-}" ] && ROUNDS=("$ONLY")

status() { # live | inert (parked, waiting for an approver) | absent
  local data; data="$(printf '%s' "$1" | base64 | tr -d '\n')"
  curl -s -m 20 "${REMOTE%/}/abci_query?path=%22vm/qpkgmeta_json%22&data=%22${data}%22" \
    | grep -o '"Data": *"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/' | base64 -d 2>/dev/null \
    | grep -o '"status":"[a-z]*"' | cut -d'"' -f4 || true
}

qeval() { # evaluate a read-only expression on chain, print the result
  local data; data="$(printf '%s' "$1" | base64 | tr -d '\n')"
  curl -s -m 20 "${REMOTE%/}/abci_query?path=%22vm/qeval%22&data=%22${data}%22" \
    | grep -o '"Data": *"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/' | base64 -d 2>/dev/null || true
}

# Fail fast if the node doesn't answer.
got="$(curl -s -m 20 "${REMOTE%/}/status" | grep -o '"network": *"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/')" || true
if [ -z "$got" ]; then echo "No answer from $REMOTE. Set REMOTE to another node for $CHAIN_ID."; exit 1; fi
if [ "$got" != "$CHAIN_ID" ]; then echo "$REMOTE is on chain $got, not $CHAIN_ID."; exit 1; fi
echo "Node $REMOTE is on $CHAIN_ID."

# A status check: the old qfile probe can't tell
# a parked package from a missing one, and resubmitting a parked package
# replaces it and restarts its approval.
[ -n "$(status gno.land/p/nt/avl/v0)" ] || { echo "$REMOTE can't report package status (vm/qpkgmeta_json)."; exit 1; }

# Ask for the key's password once, hidden, and hand it to gnokey on stdin for
# each package, instead of a prompt per package that typing can run into.
PW=""
ask_pw() {
  [ -n "$PW" ] && return
  read -rsp "gnokey password for $KEY: " PW; echo
  [ -n "$PW" ] || { echo "No password given."; exit 1; }
}

call() { # call <pkgpath> <func> [args...]
  local pkg="$1" fn="$2"; shift 2
  local a=(); for x in "$@"; do a+=(-args "$x"); done
  ask_pw
  echo "call   $pkg.$fn $*"
  printf '%s\n' "$PW" | gnokey maketx call -pkgpath "$pkg" -func "$fn" "${a[@]}" \
    -gas-fee "$GAS_FEE" -gas-wanted "$GAS_WANTED" \
    -broadcast -chainid "$CHAIN_ID" -remote "$REMOTE" \
    -insecure-password-stdin ${GNOKEY_FLAGS:-} "$KEY"
  sleep 3
}

# A registered username (nym-...) has to be registered on each network. If it
# isn't yet, register it to this key (free on mainnet, just the fee).
if [[ "$NS" == nym-* ]]; then
  me="$(gnokey list ${GNOKEY_FLAGS:-} 2>/dev/null | grep -E "[ .*]$KEY \(" | grep -o 'g1[0-9a-z]\{38\}' | head -1 || true)"
  [ -n "$me" ] || { echo "No gnokey key named $KEY."; exit 1; }
  owner="$(qeval "gno.land/r/sys/users.ResolveName(\"$NS\")" | grep -o 'g1[0-9a-z]\{38\}' | head -1 || true)"
  if [ -z "$owner" ]; then
    echo "Username $NS isn't registered on $CHAIN_ID; registering it to $me."
    call gno.land/r/sys/namereg/v0 Register "$NS"
    for _ in $(seq 1 20); do
      owner="$(qeval "gno.land/r/sys/users.ResolveName(\"$NS\")" | grep -o 'g1[0-9a-z]\{38\}' | head -1 || true)"
      [ -n "$owner" ] && break; sleep 3
    done
  fi
  [ "$owner" = "$me" ] || { echo "$NS belongs to ${owner:-nobody} on $CHAIN_ID, not to $KEY ($me)."; exit 1; }
  echo "Username $NS is yours on $CHAIN_ID."
fi

# Some networks (Onyx) are "inert": a new package is parked until a package
# approver enables it. Submit every missing package in a round, then stop if
# any of them isn't live yet; re-run once they are to start the next round.

round=0; parked=""
for items in "${ROUNDS[@]}"; do
  round=$((round + 1)); waiting=""
  for item in $items; do
    kind="${item%%/*}"; rest="${item#*/}"
    dir="$ROOT/realms/$kind/$NS/reclaim/$rest"
    path="gno.land/$kind/$NS/reclaim/$rest"
    st="$(status "$path")"
    case "$st" in
      live) echo "skip   $path (live)"; continue ;;
      inert) echo "parked $path (waiting for a package approver)"; waiting="$waiting $path"; continue ;;
    esac
    ask_pw
    echo "deploy $path"
    printf '%s\n' "$PW" | gnokey maketx addpkg \
      -pkgdir "$dir" -pkgpath "$path" \
      -gas-fee "$GAS_FEE" -gas-wanted "$GAS_WANTED" \
      -broadcast -chainid "$CHAIN_ID" -remote "$REMOTE" \
      -insecure-password-stdin ${GNOKEY_FLAGS:-} "$KEY"
    # Wait until it's live or parked, so the next tx signs with the updated sequence.
    for _ in $(seq 1 40); do st="$(status "$path")"; [ "$st" = live ] || [ "$st" = inert ] && break; sleep 3; done
    case "$st" in
      live) sleep 3 ;;
      inert) echo "parked $path (waiting for a package approver)"; waiting="$waiting $path"; sleep 3 ;;
      *) echo "$path did not appear on chain; stopping."; exit 1 ;;
    esac
  done
  # Where the approver is automatic (mainnet), wait for the round to go live.
  if [ -n "$waiting" ] && [ "$WAIT_LIVE" -gt 0 ]; then
    echo "Round $round: waiting up to $((WAIT_LIVE / 60)) min for the approver to enable it..."
    end=$(( $(date +%s) + WAIT_LIVE ))
    while [ -n "$waiting" ] && [ "$(date +%s)" -lt "$end" ]; do
      sleep 20; still=""
      for w in $waiting; do [ "$(status "$w")" = live ] && echo "live   $w" || still="$still $w"; done
      waiting="$still"
    done
  fi
  [ -n "$waiting" ] && parked="$parked|Round $round:$waiting"
  if [ -n "$waiting" ] && [ -z "${ALL:-}" ]; then
    echo
    echo "Round $round of ${#ROUNDS[@]} is waiting for approval:"
    for w in $waiting; do echo "  $w"; done
    echo "Re-run this script once they're live to start the next round."
    exit 0
  fi
done

if [ -n "$parked" ]; then
  echo
  echo "Submitted. Waiting for a package approver; enable in this order (each round needs the one before):"
  printf '%s\n' "$parked" | tr '|' '\n' | sed '/^$/d' | while IFS=: read -r r list; do
    echo "  $r"; for w in $list; do echo "    $w"; done
  done
  echo "Re-run this script once they're all live; it then finishes the setup."
  exit 0
fi

# Setup, once everything is live. Each step is skipped if already done.
if [ "$(qeval "gno.land/r/$NS/reclaim/index.admins.Size()")" = "(0 int)" ]; then
  call "gno.land/r/$NS/reclaim/index" Bootstrap
fi
for demo in fairbook expiringboard; do
  if [ "$(qeval "gno.land/r/$NS/reclaim/registry.IsRegistered(\"gno.land/r/$NS/reclaim/demo/$demo\")")" != "(true bool)" ]; then
    call "gno.land/r/$NS/reclaim/demo/$demo" RegisterWithReclaim
  fi
done

echo
echo "Done: every package is live on $CHAIN_ID and set up."
[ -n "$WEB" ] && echo "Home page: $WEB/r/$NS/reclaim/home"
exit 0
