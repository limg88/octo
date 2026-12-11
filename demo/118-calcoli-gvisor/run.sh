#!/usr/bin/env bash
# Demo 118 (A14.8, docs/architettura-server.md §20): the calculations of the server in gVisor for
# real, inside the image of the worker. Needs Docker; builds the worker image the first time.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
docker build -q -f deploy/server/Dockerfile --target worker -t octo-worker:demo-118 . >/dev/null
docker run --rm --privileged --cgroupns=private --user 0 \
  -v "$PWD/demo/118-calcoli-gvisor:/demo:ro" \
  -v "$PWD/demo/lib:/demo-lib:ro" \
  -v "$PWD/packages/infrastructure/test/openai/fake-openai.ts:/demo-fake/fake-openai.ts:ro" \
  --entrypoint sh octo-worker:demo-118 -c '
    mkdir -p /sys/fs/cgroup/worker
    for pid in $(cat /sys/fs/cgroup/cgroup.procs); do echo "$pid" > /sys/fs/cgroup/worker/cgroup.procs 2>/dev/null || true; done
    node /demo/demo.ts'
