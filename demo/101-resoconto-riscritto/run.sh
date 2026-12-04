#!/usr/bin/env bash
# Demo 101 (A13.5, docs/architettura-server.md §18): runs against a fake Brainy and a fake Galley
# on this computer. No real service is called, no database and no model are needed.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/octo-demo-101.XXXXXX")"
node demo/101-resoconto-riscritto/demo.ts "$WORK"
