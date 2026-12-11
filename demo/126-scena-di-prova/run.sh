#!/usr/bin/env bash
# Demo 126: the stage of the trials (deploy/prove/scena.ts). Builds the web app, starts the
# stage on free ports and walks it with a real browser as three of its five synthetic people:
# the delegate, the owner who asks a question the fake provider answers, and who manages the
# model with no project. No model is called and nothing real is reached.
# With --keep the stage is started alone, on its usual port, and left running until Ctrl-C.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
pnpm --filter @octo/web build

if [ "${1:-}" = "--keep" ]; then
  exec node deploy/prove/scena.ts
fi

WORK="${TMPDIR:-/tmp}/octo-demo-126"
rm -rf "$WORK"
mkdir -p "$WORK"
node demo/126-scena-di-prova/demo.ts "$WORK"
echo "Schermate in $WORK"
