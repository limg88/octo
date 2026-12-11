#!/usr/bin/env bash
# Demo 119 (A14.9, docs/architettura-server.md §20): the worker with no Claude Code, Brainy and
# Galley on the desk of the worker in its own process. Needs Docker for the test Postgres.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DATA="${TMPDIR:-/tmp}/octo-demo-119"
rm -rf "$DATA"
mkdir -p "$DATA"
pnpm db:setup
node demo/119-server-senza-cli/demo.ts "$DATA"
