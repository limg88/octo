#!/usr/bin/env bash
# Demo 117 (A14.7, docs/architettura-server.md §20): «Oggi», the closing of the day and a
# deliverable written by the engine of the server on the desk, with no folder. Needs Docker for
# the test Postgres.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
pnpm db:setup
node demo/117-oggi-sul-banco/demo.ts
