#!/usr/bin/env bash
# Demo 107 (A13.12, docs/architettura-server.md §19): runs against a fake Brainy and a fake Galley
# on this computer. No real service is called, no database and no model are needed.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/octo-demo-107.XXXXXX")"
node demo/107-traccia-delle-consultazioni/demo.ts "$WORK"
