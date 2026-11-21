#!/usr/bin/env bash
# Demo 89: ingestion and the folder on the server (docs/architettura-server.md, A4). Makes the
# synthetic project «Aurora» in a folder, as a project lives on a computer today, and imports it
# into a server started here; then repeats the import and changes a file.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source demo/lib/project.sh
source demo/lib/today-project.sh

WORK="${TMPDIR:-/tmp}/octo-demo-89"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
make_today_project "$WORK"
node demo/89-ingestione/demo.ts "$WORK/Aurora" "$WORK"
