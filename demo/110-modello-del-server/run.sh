#!/usr/bin/env bash
# Demo 110 (A14.2, docs/architettura-server.md §20): the page «Modello del server» in a real
# browser, against a fake OpenAI-compatible provider. Needs Docker for the test Postgres.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source demo/lib/project.sh
source demo/lib/today-project.sh

WORK="${TMPDIR:-/tmp}/octo-demo-110"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
pnpm --filter @octo/web build
make_today_project "$WORK"
node demo/110-modello-del-server/demo.ts "$WORK/Aurora" "$WORK"
