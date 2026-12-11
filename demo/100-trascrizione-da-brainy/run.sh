#!/usr/bin/env bash
# Demo 100 (A13.4, docs/architettura-server.md §18): runs against a fake Brainy and a fake Galley
# on this computer. No real service is called, no database and no model are needed.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/octo-demo-100.XXXXXX")"
node demo/100-trascrizione-da-brainy/demo.ts "$WORK"
