#!/usr/bin/env bash
# Demo 133: the rest of increment 3 and D6, on the stage of the trials.
# The fake provider answers; no model is called, nothing real is reached.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
pnpm --filter @octo/web build

WORK="${TMPDIR:-/tmp}/octo-demo-133"
rm -rf "$WORK"
mkdir -p "$WORK"
node demo/133-resto-incremento-3/demo.ts "$WORK"
echo "Schermate in $WORK"
