#!/usr/bin/env bash
# Demo 128: the sign-in of the web app holds among the tabs of a browser. On the stage of the
# trials (deploy/prove/scena.ts) a real browser signs in in one tab, opens a second one that is
# in without signing in again, signs out in one and sees the other closed; the token is never on
# the disk, and the page comes with a Content-Security-Policy that runs no script written in it.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
pnpm --filter @octo/web build

WORK="${TMPDIR:-/tmp}/octo-demo-128"
rm -rf "$WORK"
mkdir -p "$WORK"
node demo/128-sessione-fra-schede/demo.ts "$WORK"
echo "Schermate in $WORK"
