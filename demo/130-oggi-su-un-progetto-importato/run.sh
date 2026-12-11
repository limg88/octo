#!/usr/bin/env bash
# Demo 130: «Oggi» on a project brought into the server. On the stage of the trials
# (deploy/prove/scena.ts) the project Aurora is imported into Postgres and its folder on the
# server is empty: a real browser finds on the page of the day the mail that waits for an answer,
# read from the database, and opens it. No model is called.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
pnpm --filter @octo/web build

WORK="${TMPDIR:-/tmp}/octo-demo-130"
rm -rf "$WORK"
mkdir -p "$WORK"
node demo/130-oggi-su-un-progetto-importato/demo.ts "$WORK"
echo "Schermate in $WORK"
