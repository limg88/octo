#!/usr/bin/env bash
# Demo 123: what a feed of the server reads is set from the web. Builds the web app, starts a
# server with an empty shared project and a fake Jira on this computer, and walks «Impostazioni»
# with a real browser: link, search, save, read now, unlink. No worker: no model is called.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="${TMPDIR:-/tmp}/octo-demo-123"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
pnpm --filter @octo/web build
node demo/123-fonti-dal-web/demo.ts "$WORK"
echo "Schermate in $WORK"
