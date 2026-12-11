#!/usr/bin/env bash
# Measures the effective source lines (.ts and .tsx, no blank lines, no comments) in the three
# counts of docs/architettura-server.md §8. Folders that do not exist yet count as zero.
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

# The ceilings are suspended since 4/12/2026 (docs/architettura-server.md §8): the counts only.
printf 'shared and desktop: %6d\n' "$shared"
printf 'interface:          %6d\n' "$interface"
printf 'server:             %6d\n' "$server"
