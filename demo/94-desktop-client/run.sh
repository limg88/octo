#!/usr/bin/env bash
# Demo 94: the desktop as a client of the server (docs/architettura-server.md, A9). A project of a
# computer is shared: the meeting the computer read from Verbale is read from a phone, in a real
# browser; a mail the rules found by a word alone stays on the computer until the PM lets it go.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="${TMPDIR:-/tmp}/octo-demo-94"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
pnpm --filter @octo/web build
node demo/94-desktop-client/demo.ts "$WORK"
