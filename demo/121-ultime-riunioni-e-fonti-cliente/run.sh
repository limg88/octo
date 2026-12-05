#!/usr/bin/env bash
# Demo 121 (after the trial of A14 with a real model): a meeting brought from a folder has its
# date, the desk lists the latest meetings by date, and a text with no evidence beside it can be
# said for the client. Needs Docker for the test Postgres.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="${TMPDIR:-/tmp}/octo-demo-121"
rm -rf "$WORK"
mkdir -p "$WORK"
pnpm db:setup
node demo/121-ultime-riunioni-e-fonti-cliente/demo.ts "$WORK"
