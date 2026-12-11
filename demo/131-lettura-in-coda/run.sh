#!/usr/bin/env bash
# Demo 131: a reading asked from the web waits in line for a worker. On the stage of the trials
# (deploy/prove/scena.ts) the fake Jira is linked, the worker is stopped, and a real browser asks
# «Leggi da Jira»: the page says the reading is in line; the worker is started again and the
# reading is made, with nobody asking twice. No model is called, nothing real is reached.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
pnpm --filter @octo/web build

WORK="${TMPDIR:-/tmp}/octo-demo-131"
rm -rf "$WORK"
mkdir -p "$WORK"
node demo/131-lettura-in-coda/demo.ts "$WORK"
echo "Schermate in $WORK"
