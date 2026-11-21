#!/usr/bin/env bash
# Demo 92: the readings of the server (docs/architettura-server.md, A7). A server and its worker
# started here read a fake Jira for the synthetic project «Aurora» with nobody's computer on:
# the credential is of a person and kept sealed, a refused credential is told apart from a
# reading with nothing new, and the state of a ticket is changed only once confirmed.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="${TMPDIR:-/tmp}/octo-demo-92"
rm -rf "$WORK"
mkdir -p "$WORK"

pnpm db:setup
node demo/92-letture-server/demo.ts "$WORK"
