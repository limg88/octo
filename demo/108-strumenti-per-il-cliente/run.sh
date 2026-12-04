#!/usr/bin/env bash
# Demo 108 (A13.13, docs/architettura-server.md §19): runs against a fake Brainy and a fake Galley
# on this computer. No real service is called, no database and no model are needed.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/octo-demo-108.XXXXXX")"
node demo/108-strumenti-per-il-cliente/demo.ts "$WORK"
