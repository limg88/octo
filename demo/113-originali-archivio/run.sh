#!/usr/bin/env bash
# Demo 113 (A14.5, docs/architettura-server.md §20): the originals of a project in the
# S3-compatible storage of the tests (SeaweedFS). Needs Docker for the test Postgres and storage.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="${TMPDIR:-/tmp}/octo-demo-113"
rm -rf "$WORK"
mkdir -p "$WORK"
pnpm db:setup
node demo/113-originali-archivio/demo.ts "$WORK"
