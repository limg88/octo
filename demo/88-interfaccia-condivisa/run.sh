#!/usr/bin/env bash
# Demo 88: the shared interface (docs/architettura-server.md, A3). Builds the web app, makes the
# synthetic project «Aurora», gives it to a server started here and opens «Oggi» in a real
# browser at the size of a phone (390×844) and of the desktop window (1280×860).
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source demo/lib/project.sh
source demo/lib/today-project.sh

WORK="${TMPDIR:-/tmp}/octo-demo-88"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
pnpm --filter @octo/web build
make_today_project "$WORK"
node demo/88-interfaccia-condivisa/demo.ts "$WORK/Aurora" "$WORK"
