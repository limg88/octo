#!/usr/bin/env bash
# Starts the test Postgres and the test object storage and writes their addresses in .env.local,
# where the tests read them.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
docker compose up -d --wait test-db test-s3
url='postgres://octo_owner:octo-test-only@127.0.0.1:5460/octo_test'
touch .env.local
grep -v '^DATABASE_OWNER_URL=\|^OCTO_TEST_S3_URL=' .env.local > .env.local.tmp || true
echo "DATABASE_OWNER_URL=$url" >> .env.local.tmp
echo "OCTO_TEST_S3_URL=http://127.0.0.1:5461" >> .env.local.tmp
mv .env.local.tmp .env.local
chmod 600 .env.local
echo "Test database on 127.0.0.1:5460, test object storage on 127.0.0.1:5461 (written to .env.local)"
