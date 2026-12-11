#!/usr/bin/env bash
# Demo 132: the rest of increment 2, on the stage of the trials (deploy/prove/scena.ts). «Leggi ora»
# of Brainy and Galley from the links waits in line for a worker like every reading; what a person
# decides on «Oggi» is kept in Postgres and is still there after the server starts again.
# No model is called, nothing real is reached.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
pnpm --filter @octo/web build

WORK="${TMPDIR:-/tmp}/octo-demo-132"
rm -rf "$WORK"
mkdir -p "$WORK"
node demo/132-resto-incremento-2/demo.ts "$WORK"
echo "Schermate in $WORK"
