#!/usr/bin/env bash
# Demo 116 (A14.8, docs/architettura-server.md §20): the sandbox of the calculations of the server
# as Octo prepares it, its limits, and the refusal while it is not proven. Needs python3; no
# model, no database, no Docker.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="${TMPDIR:-/tmp}/octo-demo-116"
rm -rf "$WORK"
mkdir -p "$WORK"
node demo/116-calcoli-sandbox/demo.ts "$WORK"
