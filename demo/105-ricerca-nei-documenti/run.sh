#!/usr/bin/env bash
# Demo 105 (A13.10, docs/architettura-server.md §19): runs against a fake Brainy and a fake Galley
# on this computer. No real service is called, no database and no model are needed.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/octo-demo-105.XXXXXX")"
node demo/105-ricerca-nei-documenti/demo.ts "$WORK"
