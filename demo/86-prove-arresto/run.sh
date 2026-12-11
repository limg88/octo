#!/usr/bin/env bash
# Demo 86: the stop tests of the server plan (docs/architettura-server.md §10), on synthetic
# data only. S3 runs on this computer with a real browser and the fake sign-in; S2 runs in a
# Linux container and needs OCTO_LLM_API_KEY (paid by use), in the environment or in .env.local.
# Without it, it is skipped, saying so. S1 proved the CLI on the server, which left it with A14.9.
set -uo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

failed=0
echo "== S3: an access token for the API, from the browser and from the desktop"
pnpm exec vitest run packages/infrastructure/test/api-access.test.ts --reporter=verbose || failed=1
pnpm exec vitest run --config vitest.recinto.config.ts s3 --reporter=verbose || failed=1

echo "== S2 (first half): does the sandbox start in the container?"
bash deploy/prove/run.sh sandbox || failed=1

echo "== S2: the fence in the container, paid by use"
bash deploy/prove/run.sh s2 || failed=1

exit "$failed"
