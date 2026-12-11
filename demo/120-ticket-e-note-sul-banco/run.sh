#!/usr/bin/env bash
# Demo 120 (after the trial of A14 on a real project): the tickets and the wiki pages the sources
# delivered and the notes of the PM reach Postgres with the import, and the desk finds and reads
# them; a long transcript is read to its end. Needs Docker for the test Postgres.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="${TMPDIR:-/tmp}/octo-demo-120"
rm -rf "$WORK"
mkdir -p "$WORK"
pnpm db:setup
node demo/120-ticket-e-note-sul-banco/demo.ts "$WORK"
