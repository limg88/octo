#!/usr/bin/env bash
# Measures the effective source lines (.ts and .tsx, no blank lines, no comments) against the
# three ceilings of docs/architettura-server.md §8. Folders that do not exist yet count as zero.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

count() {
  local found=()
  for folder in "$@"; do [ -d "$folder" ] && found+=("$folder"); done
  if [ ${#found[@]} -eq 0 ]; then echo 0; return; fi
  find "${found[@]}" \( -name '*.ts' -o -name '*.tsx' \) -print0 \
    | xargs -0 cat | grep -cvE '^\s*$|^\s*(//|/\*|\*)' || true
}

shared=$(count packages/{domain,application,connectors,infrastructure,ui}/src apps/{desktop,web}/src)
interface=$(count packages/ui/src apps/desktop/src apps/web/src)
server=$(count apps/server/src apps/worker/src packages/persistence/src)

# Both provisional until A12, decided on 21/11/2026: the local mode leaves only then (§8).
# At the closure of A12 they go back to 50000 and 20000.
printf 'shared and desktop: %6d / 51500\n' "$shared"
printf 'interface:          %6d / 21000\n' "$interface"
printf 'server:             %6d / 12000\n' "$server"
