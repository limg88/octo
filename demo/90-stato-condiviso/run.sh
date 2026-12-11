#!/usr/bin/env bash
# Demo 90: shared state with versions (docs/architettura-server.md, A5). Two people of the
# synthetic project «Aurora» change the same open point on a server started here.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
node demo/90-stato-condiviso/demo.ts
