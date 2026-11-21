#!/usr/bin/env bash
# Demo 93: the company system and the business unit on the server (docs/architettura-server.md,
# A8). A remote reader publishes from a fake warehouse to a server started here: a period is
# published whole or not at all, the owners of a project come from the warehouse, an owner
# delegates, and who is responsible for a unit sees the figures and none of the documents.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="${TMPDIR:-/tmp}/octo-demo-93"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
node demo/93-azienda-server/demo.ts "$WORK"
