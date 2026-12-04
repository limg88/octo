#!/usr/bin/env bash
# Runs the stop tests that need a Linux container (docs/architettura-server.md §10):
#   s2  the sandbox of Claude Code (the desktop's) starts in the container and the hostile test passes
#   sportello  a restricted run reaches the desk of the worker and calls its tool
# Usage: bash deploy/prove/run.sh [s2|sandbox|sportello]...   (default: sandbox s2)
# The server runs no Claude Code since A14.9: S1 is to be repeated on its engine (docs/prove-arresto.md).
# The credential of the provider is read from OCTO_LLM_API_KEY (and OCTO_LLM_BASE_URL, optional)
# of the environment, or from .env.local; it is never written in the repository or in the image.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

IMAGE=octo-prove
# The sandbox needs unprivileged user namespaces, which the default seccomp profile of Docker
# refuses: the profile of the fence is that default plus the five calls bubblewrap makes. It also
# mounts its own /proc, which the kernel refuses while Docker masks parts of the real one: no
# profile changes that. This is what S2 found; what the real host allows is in
# docs/verifiche-da-fare.md.
FENCE_PROFILE="$PWD/deploy/prove/seccomp-recinto.json"
SANDBOX_OPTIONS=(--security-opt "seccomp=$FENCE_PROFILE" --security-opt systempaths=unconfined)

if [ -z "${OCTO_LLM_API_KEY:-}" ] && [ -f .env.local ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env.local
  set +a
fi

echo "== image"
docker build -q -f deploy/prove/Dockerfile -t "$IMAGE" . >/dev/null

CREDENTIAL=(-e OCTO_LLM_API_KEY -e OCTO_LLM_BASE_URL)

need_credential() {
  if [ -z "${OCTO_LLM_API_KEY:-}" ]; then
    echo "$1: skipped, OCTO_LLM_API_KEY is not set" >&2
    return 1
  fi
}

run_test() {
  docker run --rm "${CREDENTIAL[@]}" "${@:2}" "$IMAGE" \
    pnpm exec vitest run --config vitest.recinto.config.ts "$1"
}

sandbox() {
  local probe='bwrap --ro-bind / / --proc /proc --dev /dev --unshare-all --die-with-parent true'
  echo "== sandbox, default profile of Docker"
  docker run --rm "$IMAGE" sh -c "$probe" && echo "starts" || echo "does not start"
  echo "== sandbox, profile of the fence alone"
  docker run --rm --security-opt "seccomp=$FENCE_PROFILE" "$IMAGE" sh -c "$probe" \
    && echo "starts" || echo "does not start"
  echo "== sandbox, profile of the fence and systempaths=unconfined"
  docker run --rm "${SANDBOX_OPTIONS[@]}" "$IMAGE" sh -c "$probe" && echo "starts" || echo "does not start"
}

failed=0
for step in "${@:-sandbox s2}"; do
  for name in $step; do
    case "$name" in
      sandbox) sandbox ;;
      sportello) echo "== desk"; need_credential desk && { run_test desk || failed=1; } || failed=1 ;;
      s2) echo "== S2"; need_credential S2 && { run_test hostile "${SANDBOX_OPTIONS[@]}" || failed=1; } || failed=1 ;;
      *) echo "unknown step: $name" >&2; exit 2 ;;
    esac
  done
done
exit "$failed"
