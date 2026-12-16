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
TRIES="${TRIES:-8}"; RETRY_WAIT="${RETRY_WAIT:-5}"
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

# Ask the node a read-only question and print the decoded answer. A slow node is
# retried; returns 1 if it never gives a clean answer, so that silence is never
# mistaken for "not there".
query() { # query <path> <data>
  local data resp try; data="$(printf '%s' "$2" | base64 | tr -d '\n' | sed 's/+/%2B/g; s/=/%3D/g')"
  for try in $(seq 1 "$TRIES"); do
    resp="$(curl -s -m 45 "${REMOTE%/}/abci_query?path=%22$1%22&data=%22${data}%22" || true)"
    if grep -q '"Error": *null' <<<"$resp" && grep -q '"Data": *"' <<<"$resp"; then
      grep -o '"Data": *"[^"]*"' <<<"$resp" | sed 's/.*"\([^"]*\)"$/\1/' | base64 -d
      return 0
    fi
    [ "$try" -lt "$TRIES" ] && sleep "$RETRY_WAIT"
  done
  echo "No clear answer from $REMOTE after $TRIES tries." >&2
  return 1
}

status() { # live | inert (parked, waiting for an approver) | absent
  local out; out="$(query vm/qpkgmeta_json "$1")" || return 1
  out="$(grep -o '"status":"[a-z]*"' <<<"$out" | cut -d'"' -f4)" || return 1
  echo "$out"
}

qeval() { query vm/qeval "$1"; } # evaluate a read-only expression on chain

# Who owns the username: prints the address, or nothing if it's unregistered.
name_owner() {
  local out; out="$(query vm/qeval "gno.land/r/sys/users.ResolveName(\"$NS\")")" || return 1
  grep -o 'g1[0-9a-z]\{38\}' <<<"$out" | head -1 || true
}

stop() { echo "$* Nothing was guessed; run the same command again to continue."; exit 1; }

# Fail fast if the node doesn't answer.
got="$(curl -s -m 45 --retry 5 --retry-all-errors "${REMOTE%/}/status" | grep -o '"network": *"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/')" || true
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

# Send a transaction, retrying only when the node didn't answer. The first
# argument is a check that says whether it already went through: a timeout can
# hide a transaction that landed, so look before sending it again.
send() { # send <check> <gnokey args...>
  local check="$1" try log; shift
  log="$(mktemp)"; ask_pw
  for try in 1 2 3 4 5; do
    if printf '%s\n' "$PW" | gnokey maketx "$@" \
      -gas-fee "$GAS_FEE" -gas-wanted "$GAS_WANTED" \
      -broadcast -chainid "$CHAIN_ID" -remote "$REMOTE" \
      -insecure-password-stdin ${GNOKEY_FLAGS:-} "$KEY" 2>&1 | tee "$log"; then rm -f "$log"; return 0; fi
    if ! grep -qiE 'deadline exceeded|unable to send request|timed? ?out|connection re|\bEOF\b|bad gateway|service unavailable|gateway time' "$log"; then rm -f "$log"; return 1; fi
    echo "The node didn't answer in time. Checking whether it went through..."
    sleep "$((RETRY_WAIT * 4))"
    local rc=0; $check || rc=$?
    if [ "$rc" = 0 ]; then echo "It went through."; rm -f "$log"; return 0; fi
    if [ "$rc" = 2 ]; then rm -f "$log"; stop "Couldn't tell whether the transaction went through."; fi
    echo "It didn't; trying again."
  done
  rm -f "$log"; stop "The node kept timing out."
}

# Checks for send: 0 = done, 1 = not done, 2 = the node didn't say.
pkg_sent() { local st; st="$(status "$path")" || return 2; [ "$st" != absent ]; }
name_registered() { local o; o="$(name_owner)" || return 2; [ -n "$o" ]; }
bootstrapped() { local n; n="$(qeval "gno.land/r/$NS/reclaim/index.admins.Size()")" || return 2; [ "$n" != "(0 int)" ]; }
registered() { local r; r="$(qeval "gno.land/r/$NS/reclaim/registry.IsRegistered(\"gno.land/r/$NS/reclaim/demo/$demo\")")" || return 2; [ "$r" = "(true bool)" ]; }

call() { # call <check> <pkgpath> <func> [args...]
  local check="$1" pkg="$2" fn="$3"; shift 3
  local a=(); for x in "$@"; do a+=(-args "$x"); done
  ask_pw
  echo "call   $pkg.$fn $*"
  send "$check" call -pkgpath "$pkg" -func "$fn" "${a[@]}" || exit 1
  sleep 3
}

# A registered username (nym-...) has to be registered on each network. If it
# isn't yet, register it to this key (free on mainnet, just the fee).
if [[ "$NS" == nym-* ]]; then
  me="$(gnokey list ${GNOKEY_FLAGS:-} 2>/dev/null | grep -E "[ .*]$KEY \(" | grep -o 'g1[0-9a-z]\{38\}' | head -1 || true)"
  [ -n "$me" ] || { echo "No gnokey key named $KEY."; exit 1; }
  owner="$(name_owner)" || stop "Couldn't check who owns $NS."
  if [ -z "$owner" ]; then
    echo "Username $NS isn't registered on $CHAIN_ID; registering it to $me."
    call name_registered gno.land/r/sys/namereg/v0 Register "$NS"
    for _ in $(seq 1 20); do
      owner="$(name_owner)" || stop "Couldn't check who owns $NS."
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
    st="$(status "$path")" || stop "Couldn't check $path."
    case "$st" in
      live) echo "skip   $path (live)"; continue ;;
      inert) echo "parked $path (waiting for a package approver)"; waiting="$waiting $path"; continue ;;
    esac
    ask_pw
    echo "deploy $path"
    send pkg_sent addpkg -pkgdir "$dir" -pkgpath "$path" || exit 1
    # Wait until it's live or parked, so the next tx signs with the updated sequence.
    for _ in $(seq 1 40); do st="$(status "$path")" || stop "Couldn't check $path."; [ "$st" = live ] || [ "$st" = inert ] && break; sleep 3; done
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
      for w in $waiting; do [ "$(status "$w" || true)" = live ] && echo "live   $w" || still="$still $w"; done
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
ensure() { # ensure <check> <pkgpath> <func>
  local rc=0; "$1" || rc=$?
  [ "$rc" = 2 ] && stop "Couldn't check the setup."
  if [ "$rc" = 1 ]; then call "$@"; fi
}
ensure bootstrapped "gno.land/r/$NS/reclaim/index" Bootstrap
for demo in fairbook expiringboard; do
  ensure registered "gno.land/r/$NS/reclaim/demo/$demo" RegisterWithReclaim
done

echo
echo "Done: every package is live on $CHAIN_ID and set up."
[ -n "$WEB" ] && echo "Home page: $WEB/r/$NS/reclaim/home"
exit 0
