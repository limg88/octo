#!/usr/bin/env bash
# Demo 98 (A13.2, docs/architettura-server.md §18): runs against a fake Brainy and a fake Galley
# on this computer. No real service is called, no database and no model are needed.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/octo-demo-98.XXXXXX")"
node demo/98-spazio-per-cliente/demo.ts "$WORK"
