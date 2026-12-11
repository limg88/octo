#!/usr/bin/env bash
# Demo 112 (A14.4, docs/architettura-server.md §20): the folder of a project brought into
# Postgres once, then searched and read without it. Needs Docker for the test Postgres.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="${TMPDIR:-/tmp}/octo-demo-112"
rm -rf "$WORK"
mkdir -p "$WORK"
pnpm db:setup
node demo/112-testi-in-postgres/demo.ts "$WORK"
