#!/usr/bin/env bash
# Runs the stop tests that need a Linux container (docs/architettura-server.md §10):
#   s1  the runner of today, paid by use to the provider, answers on «Aurora»
#   s2  the sandbox of Claude Code starts in the container and the hostile test passes
# Usage: bash deploy/prove/run.sh [s1|s2|sandbox]...   (default: sandbox s1 s2)
# The credential of the provider is read from OCTO_LLM_API_KEY (and OCTO_LLM_BASE_URL, optional)
# of the environment, or from .env.local; it is never written in the repository or in the image.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

IMAGE=octo-prove
# The sandbox needs unprivileged user namespaces, which the default seccomp profile of Docker
# refuses. This is what S2 found; what the real host allows is in docs/verifiche-da-fare.md.
SANDBOX_OPTIONS=(--security-opt seccomp=unconfined)

if [ -z "${OCTO_LLM_API_KEY:-}" ] && [ -f .env.local ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env.local
  set +a
fi

echo "== image"
docker build -q -f deploy/prove/Dockerfile -t "$IMAGE" . >/dev/null

need_credential() {
  if [ -z "${OCTO_LLM_API_KEY:-}" ]; then
    echo "$1: skipped, OCTO_LLM_API_KEY is not set" >&2
    return 1
  fi
}

run_test() {
  docker run --rm -e OCTO_LLM_API_KEY -e OCTO_LLM_BASE_URL "${@:2}" "$IMAGE" \
    pnpm exec vitest run --config vitest.recinto.config.ts "$1"
}

sandbox() {
  local probe='bwrap --ro-bind / / --unshare-all --die-with-parent true'
  echo "== sandbox, default profile of Docker"
  docker run --rm "$IMAGE" sh -c "$probe" && echo "starts" || echo "does not start"
  echo "== sandbox, ${SANDBOX_OPTIONS[*]}"
  docker run --rm "${SANDBOX_OPTIONS[@]}" "$IMAGE" sh -c "$probe" && echo "starts" || echo "does not start"
}

failed=0
for step in "${@:-sandbox s1 s2}"; do
  for name in $step; do
    case "$name" in
      sandbox) sandbox ;;
      s1) echo "== S1"; need_credential S1 && { run_test s1-server-runner || failed=1; } || failed=1 ;;
      s2) echo "== S2"; need_credential S2 && { run_test hostile "${SANDBOX_OPTIONS[@]}" || failed=1; } || failed=1 ;;
      *) echo "unknown step: $name" >&2; exit 2 ;;
    esac
  done
done
exit "$failed"
