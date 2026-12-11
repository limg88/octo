#!/bin/sh
# The worker with the sandbox of the calculations (deploy/compose.sandbox.yml): runsc makes a
# cgroup for each calculation, which it can do only once the processes of this container sit in
# a cgroup of their own, below the one the container was given.
set -eu
if [ -w /sys/fs/cgroup/cgroup.procs ]; then
  mkdir -p /sys/fs/cgroup/worker
  for pid in $(cat /sys/fs/cgroup/cgroup.procs); do
    echo "$pid" > /sys/fs/cgroup/worker/cgroup.procs 2>/dev/null || true
  done
fi
exec node apps/server/src/worker.ts
