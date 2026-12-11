#!/usr/bin/env bash
# Demo 122: the usability of the web app the server serves. Builds the web app, makes the
# synthetic project «Aurora», imports it into a server started here and walks it with a real
# browser: addresses, back and forward, a sign-in that ended, a phone, the settings in parts.
# No worker is started: no model is called and nothing is spent.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source demo/lib/project.sh
source demo/lib/today-project.sh

WORK="${TMPDIR:-/tmp}/octo-demo-122"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
pnpm --filter @octo/web build
make_today_project "$WORK"
node demo/122-usabilita-web/demo.ts "$WORK/Aurora" "$WORK"
