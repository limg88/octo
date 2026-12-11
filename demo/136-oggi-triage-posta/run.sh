#!/usr/bin/env bash
# Demo 136: the triage of the mail in «Oggi». A mail a colleague answered in full leaves the page,
# one answered in part stays, a mail in doubt is not the PM's, a mail marked done comes back only
# with a new mail, a mail of the PM waits from the day it asked an answer by, and a mail of a
# colleague closes an open point. Synthetic project «Aurora», fake Mail folder, fake Claude.
# KEEP=1 keeps the project and the app state of a previous run.
# `run.sh nuova` adds the later mail of step 5 while Octo is open, and opens nothing.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
work="$root/.tmp/demo-136"
cd "$root"

if [[ "${1:-}" == "nuova" ]]; then
  node demo/lib/fake-mail-triage.ts "$work/Aurora" "$work/Mail" nuova
  exit 0
fi

source "$root/demo/lib/project.sh"
pnpm install --frozen-lockfile >/dev/null
pnpm build >/dev/null
if [[ "${KEEP:-0}" != "1" || ! -d "$work/dati" ]]; then
  make_demo_project "$work"
  node demo/lib/fake-today.ts "$work/Aurora" "$work/Mail"
  node demo/lib/fake-mail-triage.ts "$work/Aurora" "$work/Mail"
fi

export OCTO_DATA_DIR="$work/dati"
export OCTO_MAIL_ROOT="$work/Mail"
export OCTO_DEMO_IDENTITY="Paola Verdi <pm@example.test>"
export OCTO_DEMO_PLAIN_SECRETS=1
export OCTO_CLAUDE_PATH="$root/demo/lib/fake-claude"

cat <<TXT
Progetto di prova: $work/Aurora
Apro Octo: segui demo/136-oggi-triage-posta/COPIONE.md. Chiudi la finestra per finire.
Al passo 5, in un altro terminale: bash demo/136-oggi-triage-posta/run.sh nuova
TXT
pnpm --filter @octo/desktop exec electron .
