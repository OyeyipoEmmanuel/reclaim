#!/usr/bin/env bash
# Measures, with real balances, who receives storage-deposit refunds.
# Needs a running gnodev (scripts/dev.sh) and gnokey keys "alice" and "mod"
# funded on it. Prints a table and writes docs/measurements.md.
set -euo pipefail
REMOTE="${REMOTE:-tcp://127.0.0.1:26657}"
CHAIN="${CHAIN_ID:-dev}"
NS_PREFIX="${NS_PREFIX:-gno.land/r/nym-deleo123/reclaim}"
FEE="-gas-fee 1000000ugnot -gas-wanted 50000000 -broadcast -chainid $CHAIN -remote $REMOTE -insecure-password-stdin"
PASS="${KEY_PASSWORD:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

addr() { gnokey list | awk -v n="$1" '$2==n {print $4}' | tr -d '()' ; }
bal() { gnokey query "bank/balances/$1" -remote "$REMOTE" | sed -nE 's/.*"([0-9]+)ugnot".*/\1/p'; }
call() { # key pkg func args...
  local key=$1 pkg=$2 fn=$3; shift 3
  local args=(); for a in "$@"; do args+=(-args "$a"); done
  echo "$PASS" | gnokey maketx call -pkgpath "$NS_PREFIX/$pkg" -func "$fn" "${args[@]}" $FEE "$key" 2>&1
}
fees_of() { sed -nE 's/.*GAS USED: *([0-9]+).*/\1/p'; }

ALICE=$(addr alice); MOD=$(addr mod)
row() { printf '| %s | %s | %s |\n' "$1" "$2" "$3"; }

out="$ROOT/docs/measurements.md"
{
  echo "# Refund measurements ($(date -u +%F), chain $CHAIN)"
  echo
  echo "Balance deltas include the 1 GNOT gas fee per transaction (gas is never refunded)."
  echo
  echo "| Step | Alice Δ (ugnot) | Moderator Δ (ugnot) |"
  echo "|---|---|---|"
} > "$out"

step() { # label, then command
  local label=$1; shift
  local a0 m0 a1 m1
  a0=$(bal "$ALICE"); m0=$(bal "$MOD")
  "$@" >/dev/null
  a1=$(bal "$ALICE"); m1=$(bal "$MOD")
  row "$label" "$((a1 - a0))" "$((m1 - m0))" | tee -a "$out"
}

step "Alice posts in unfairbook"           call alice demo/unfairbook AddPost "measured post from alice"
step "Moderator becomes moderator"         call mod demo/unfairbook BecomeModerator
id=$(gnokey query vm/qeval -data "$NS_PREFIX/demo/unfairbook.Count()" -remote "$REMOTE" | sed -nE 's/.*\(([0-9]+) int\).*/\1/p')
step "Moderator deletes Alice's post"      call mod demo/unfairbook ModeratorDelete "$(printf '%07d' "$id")"
step "Alice posts in fairbook"             call alice demo/fairbook AddPost "measured post from alice"
step "Moderator joins fairbook"            call mod demo/fairbook BecomeModerator
step "Moderator hides Alice's post"        call mod demo/fairbook Hide 0000001 spam
step "Alice reclaims"                      call alice demo/fairbook Reclaim 50
step "Alice greets the drain realm"        call alice demo/drain Greet alice
echo "wrote $out"
