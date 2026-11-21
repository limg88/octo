#!/usr/bin/env bash
# Demo 86: the stop tests of the server plan (docs/architettura-server.md §10), on synthetic
# data only. S3 runs on this computer with a real browser and the fake sign-in; S1 and S2 run in
# a Linux container and need a credential: OCTO_LLM_API_KEY (paid by use) or OCTO_LLM_OAUTH_TOKEN
# (a subscription), in the environment or in .env.local. Without one they are skipped, saying so.
set -uo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

failed=0
echo "== S3: an access token for the API, from the browser and from the desktop"
pnpm exec vitest run packages/infrastructure/test/api-access.test.ts --reporter=verbose || failed=1
pnpm exec vitest run --config vitest.recinto.config.ts s3 --reporter=verbose || failed=1

echo "== S2 (first half): does the sandbox start in the container?"
bash deploy/prove/run.sh sandbox || failed=1

echo "== S1 and S2: the runner and the fence in the container, paid by use"
bash deploy/prove/run.sh s1 s2 || failed=1

exit "$failed"
