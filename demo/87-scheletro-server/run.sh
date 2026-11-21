#!/usr/bin/env bash
# Demo 87: the skeleton of the server (docs/architettura-server.md, A2). Starts the test
# Postgres, then a fake sign-in, the synthetic project «Aurora» and the server, and asks it the
# list of the projects as several people. With --compose it also builds the containers of
# deploy/compose.yml, waits for them to be healthy and removes them, volume included.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

pnpm db:setup
node demo/87-scheletro-server/demo.ts

if [ "${1:-}" = "--compose" ]; then
  echo
  echo "== The containers of deploy/compose.yml"
  # Throwaway values: the containers are removed, with their volume, as soon as they answered.
  export COMPOSE_PROJECT_NAME=octo-demo-87
  export OCTO_DB_PASSWORD=demo87soloperlaprova
  export OCTO_ENTRA_AUTHORITY=https://login.example.test/11111111-2222-3333-4444-555555555555/v2.0
  export OCTO_ENTRA_TENANT_ID=11111111-2222-3333-4444-555555555555
  export OCTO_API_AUDIENCE=octo-api-demo
  export OCTO_PUBLISHED_ADDRESS=127.0.0.1:8087
  # Not a credential: no question is asked here, so no provider is called.
  export OCTO_LLM_API_KEY=demo-nessun-provider
  trap 'docker compose -f deploy/compose.yml down --volumes >/dev/null 2>&1' EXIT
  docker compose -f deploy/compose.yml up -d --build --wait
  echo "GET http://127.0.0.1:8087/health -> $(curl -s http://127.0.0.1:8087/health)"
  # The worker: it takes the runs, has Claude Code and the interpreter, and its sandbox starts.
  sleep 3
  docker compose -f deploy/compose.yml logs worker 2>/dev/null | grep -o 'worker ready.*' | tail -1
  docker compose -f deploy/compose.yml exec -T worker sh -c \
    'echo "claude $(claude --version) - $("$OCTO_PYTHON_PATH" --version) - $(id -un)"'
  docker compose -f deploy/compose.yml exec -T worker \
    bwrap --ro-bind / / --proc /proc --dev /dev --unshare-all --die-with-parent true \
    && echo "the sandbox of the worker starts" || echo "the sandbox of the worker does NOT start"
  echo "GET http://127.0.0.1:8087/api/projects -> $(curl -s http://127.0.0.1:8087/api/projects)"
fi
