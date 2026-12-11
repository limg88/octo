#!/usr/bin/env bash
# Demo 111 (A14.3, docs/architettura-server.md §20): citations in two forms. No model, no
# database, no Docker.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
node demo/111-fonti-in-due-forme/demo.ts
