#!/usr/bin/env bash
# Demo 134: increment 4 (project codes, last publication, rates) on the stage of the trials.
# The fake provider answers; no model is called, nothing real is reached.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
pnpm --filter @octo/web build

WORK="${TMPDIR:-/tmp}/octo-demo-134"
rm -rf "$WORK"
mkdir -p "$WORK"
node demo/134-commessa-dal-web/demo.ts "$WORK"
echo "Schermate in $WORK"
