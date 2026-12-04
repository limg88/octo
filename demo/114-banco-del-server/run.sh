#!/usr/bin/env bash
# Demo 114 (A14.6, docs/architettura-server.md §20): the tools of the desk of the server on
# Postgres, with the permissions of a run, on a fake OpenAI-compatible provider. Needs Docker
# for the test Postgres.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
pnpm db:setup
node demo/114-banco-del-server/demo.ts
