#!/usr/bin/env bash
# Demo 104 (A13.9, docs/architettura-server.md §19): the desk of the worker on this computer,
# asked as a run of the model would. No real service, no database and no model are needed.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

node demo/104-sportello-del-worker/demo.ts
