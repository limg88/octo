#!/usr/bin/env bash
# Demo 135: increment 5 (mail, documents and meetings sent from a page) on the stage of the trials.
# The fake provider answers; no model is called, nothing real is reached.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
pnpm --filter @octo/web build

WORK="${TMPDIR:-/tmp}/octo-demo-135"
rm -rf "$WORK"
mkdir -p "$WORK"
node demo/135-posta-e-testi-dal-web/demo.ts "$WORK"
echo "Schermate in $WORK"
