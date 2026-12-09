#!/usr/bin/env bash
# Fills a fresh local gnodev chain (scripts/dev.sh) with demo activity, so the web app has data:
#   - registers the fair demo realms with the Reclaim registry
#   - alice posts in unfairbook, fairbook and expiringboard
#   - a moderator deletes alice's unfairbook post and collects her refund
#   - alice calls drain.Greet, which locks a deposit in unfairbook too (surprise deposit)
#   - alice reclaims one fairbook post through the registry
# Uses the public gnodev test1 key as alice and a throwaway "mod" key. Local chains only.
#   scripts/seed-local.sh            (REMOTE defaults to http://127.0.0.1:26657)
set -euo pipefail
REMOTE="${REMOTE:-http://127.0.0.1:26657}"
CHAIN_ID="${CHAIN_ID:-dev}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NS="$(basename "$(dirname "$(ls -d "$ROOT"/realms/r/*/reclaim | head -1)")")"
R="gno.land/r/$NS/reclaim"
HOME_DIR="$(mktemp -d)"
trap 'rm -rf "$HOME_DIR"' EXIT
TEST1_MNEMONIC="source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast"

printf '%s\n\n\n' "$TEST1_MNEMONIC" | gnokey add alice --recover -home "$HOME_DIR" -insecure-password-stdin >/dev/null
printf '\n\n' | gnokey add mod -home "$HOME_DIR" -insecure-password-stdin >/dev/null
MOD="$(gnokey list -home "$HOME_DIR" | sed -n 's/.*mod (local) - addr: \([^ ]*\).*/\1/p')"

flags=(-gas-fee 1000000ugnot -gas-wanted 100000000 -broadcast -chainid "$CHAIN_ID" -remote "$REMOTE" -home "$HOME_DIR" -insecure-password-stdin)
call() { # key pkg func [args...]
  local key="$1" pkg="$2" fn="$3"; shift 3
  local a=(); for x in "$@"; do a+=(-args "$x"); done
  echo "$key: ${pkg#gno.land/r/}.$fn $*" >&2
  echo "" | gnokey maketx call -pkgpath "$pkg" -func "$fn" "${a[@]}" "${flags[@]}" "$key" 2>&1 \
    | tee /dev/stderr | sed -n 's/^("\(.*\)" string)$/\1/p' | head -1
}

echo "" | gnokey maketx send -to "$MOD" -send 50000000ugnot "${flags[@]}" alice >/dev/null
echo "funded mod $MOD" >&2

call alice "$R/demo/fairbook" RegisterWithReclaim >/dev/null
call alice "$R/demo/expiringboard" RegisterWithReclaim >/dev/null
id=$(call alice "$R/demo/unfairbook" AddPost "Hello from alice. I paid for these bytes.")
call alice "$R/demo/unfairbook" AddPost "A second post that stays." >/dev/null
call alice "$R/demo/fairbook" AddPost "Alice's first fair post." >/dev/null
call alice "$R/demo/fairbook" AddPost "Alice's second fair post." >/dev/null
call alice "$R/demo/expiringboard" AddPost "This one expires." >/dev/null
call mod "$R/demo/unfairbook" BecomeModerator >/dev/null
call mod "$R/demo/unfairbook" ModeratorDelete "$id" >/dev/null
call alice "$R/demo/drain" Greet "alice" >/dev/null
call alice "$R/registry" ReclaimFrom "$R/demo/fairbook" 1 >/dev/null
echo "seeded. alice = g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5, moderator = $MOD"
