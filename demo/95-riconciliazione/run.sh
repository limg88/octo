#!/usr/bin/env bash
# Demo 95: exports and reconciliation (docs/architettura-server.md, A10). The same ticket of the
# synthetic project «Aurora» is told by the tracker, by an export a person uploads and by a
# notification mail: the server makes one ticket of the three, says why each field is what it
# is, and tells its history as the tracker lived it, whatever order the three arrived in.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="${TMPDIR:-/tmp}/octo-demo-95"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
node demo/95-riconciliazione/demo.ts "$WORK"
