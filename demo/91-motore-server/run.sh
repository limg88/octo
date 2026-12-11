#!/usr/bin/env bash
# Demo 91: the engine on the server (docs/architettura-server.md, A6). Builds the web app, makes
# the synthetic project «Aurora», imports it into a server started here beside its worker, and
# asks a question from a real browser at the size of a phone. The model is the fake Claude of
# the demos: no provider is called and nothing is spent.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source demo/lib/project.sh
source demo/lib/today-project.sh

WORK="${TMPDIR:-/tmp}/octo-demo-91"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
pnpm --filter @octo/web build
make_today_project "$WORK"
node demo/91-motore-server/demo.ts "$WORK/Aurora" "$WORK"
