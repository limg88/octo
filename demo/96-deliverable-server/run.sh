#!/usr/bin/env bash
# Demo 96: deliverables on the server (docs/architettura-server.md, A11). A progress report for
# the client of the synthetic project «Aurora» is asked, read and approved from a real browser at
# the size of a phone: it is written from the evidence for the client only, its citations are
# checked, and the approved text becomes a Word file. Fake Claude: no provider is called.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source demo/lib/project.sh
source demo/lib/today-project.sh

WORK="${TMPDIR:-/tmp}/octo-demo-96"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
pnpm --filter @octo/web build
make_today_project "$WORK"
node demo/96-deliverable-server/demo.ts "$WORK/Aurora" "$WORK"
