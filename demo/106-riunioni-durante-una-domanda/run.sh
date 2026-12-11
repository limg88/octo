#!/usr/bin/env bash
# Demo 106 (A13.11, docs/architettura-server.md §19): runs against a fake Brainy and a fake Galley
# on this computer. No real service is called, no database and no model are needed.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/octo-demo-106.XXXXXX")"
node demo/106-riunioni-durante-una-domanda/demo.ts "$WORK"
