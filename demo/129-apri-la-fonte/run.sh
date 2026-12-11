#!/usr/bin/env bash
# Demo 129: «Apri la fonte» on the web of the server. On the stage of the trials
# (deploy/prove/scena.ts) a real browser asks a question the fake provider answers citing a text
# of the project, opens the source from the citation (the text, on the quoted sentence) and asks
# for the original from the reader. No model is called.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
pnpm --filter @octo/web build

WORK="${TMPDIR:-/tmp}/octo-demo-129"
rm -rf "$WORK"
mkdir -p "$WORK"
node demo/129-apri-la-fonte/demo.ts "$WORK"
echo "Schermate in $WORK"
