#!/usr/bin/env bash
# Demo 124: the people, the calendar and the glossary of a shared project, set from the web.
# Builds the web app, starts a server with an empty shared project and walks «Impostazioni» ›
# «Persone e glossario» with a real browser. No worker: no model is called.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="${TMPDIR:-/tmp}/octo-demo-124"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
pnpm --filter @octo/web build
node demo/124-persone-e-glossario-dal-web/demo.ts "$WORK"
echo "Schermate in $WORK"
