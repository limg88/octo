#!/usr/bin/env bash
# Demo 97 (A13.1, docs/architettura-server.md §18): runs against a fake Brainy and a fake Galley
# on this computer. No real service is called, no database and no model are needed.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/octo-demo-97.XXXXXX")"
node demo/97-brainy-galley-accesso/demo.ts "$WORK"
