#!/usr/bin/env bash
# Demo 127: a question asked of the server stays there until its outcome. On the stage of the
# trials (deploy/prove/scena.ts) a real browser asks with the worker stopped, reloads, sees the
# answer come when the worker is back, stops a question with «Ferma»,
# and restarts the server while a question is being answered. No model is called.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
pnpm --filter @octo/web build

WORK="${TMPDIR:-/tmp}/octo-demo-127"
rm -rf "$WORK"
mkdir -p "$WORK"
node demo/127-domande-in-corso/demo.ts "$WORK"
echo "Schermate in $WORK"
