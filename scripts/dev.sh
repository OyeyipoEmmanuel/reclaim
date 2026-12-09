#!/usr/bin/env bash
# Starts a local gnodev chain with every Reclaim package and realm loaded
# (gnodev loads the workspace that holds realms/gnowork.toml).
# Run inside WSL/Linux:  scripts/dev.sh   (extra flags are passed to gnodev)
set -euo pipefail
cd "$(dirname "$0")/../realms"
exec gnodev local "$@"
