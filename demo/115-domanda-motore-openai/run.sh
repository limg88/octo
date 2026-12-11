#!/usr/bin/env bash
# Demo 115 (A14.7, docs/architettura-server.md §20): a question answered by the engine of the
# server on an OpenAI-compatible API, the data folder empty. Needs Docker for the test Postgres.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DATA="${TMPDIR:-/tmp}/octo-demo-115"
rm -rf "$DATA"
mkdir -p "$DATA"
pnpm db:setup
node demo/115-domanda-motore-openai/demo.ts "$DATA"
