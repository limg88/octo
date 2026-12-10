#!/usr/bin/env bash
# Demo 125: the installation of the server of Octo, simulated (docs/installazione-server.md).
# From a clean clone of the commit checked out here, with nothing of this computer but Docker:
# installs with deploy/install.sh, makes a project and imports a folder, restarts, copies,
# loses everything, installs again, brings the copy back, updates. A fake sign-in and a fake
# provider stand for the organization's (deploy/compose.sim.yml): no model is called.
# Usage: bash demo/125-installazione-server/run.sh [--keep]
#   --keep  leaves the installation running at the end, to look at it in a browser
set -euo pipefail
REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
KEEP=${1:-}
PROJECT=octo-demo-125
WEB_PORT=18125
ENTRA_PORT=18126
WORK=$(mktemp -d "${TMPDIR:-/tmp}/octo-demo-125.XXXXXX")
CLONE="$WORK/octo"
export OCTO_ENV_FILE="$WORK/octo.env"
# Nothing of who runs the demo enters the installation: the provider is the fake one.
unset OCTO_LLM_API_KEY OCTO_LLM_OAUTH_TOKEN OCTO_LLM_BASE_URL

failed=0
check() {
  if [ "$2" = "$3" ]; then echo "   OK          $1"; else
    echo "   NON ATTESO  $1 (atteso «$3», trovato «$2»)"
    failed=$((failed + 1))
  fi
}
octo() { "$CLONE/deploy/octo.sh" "$@"; }
quiet() { "$@" >"$WORK/last.log" 2>&1 || { tail -20 "$WORK/last.log"; return 1; }; }
count() { octo compose exec -T db psql -U octo -d octo -Atc "select count(*) from $1" 2>/dev/null || echo none; }
state() { echo "$(count shared_project) progetti, $(count project_text) testi"; }

cleanup() {
  if [ "$KEEP" = --keep ]; then
    echo
    echo "Lasciata accesa: http://localhost:$WEB_PORT («Entra come Amministratore di prova»)."
    echo "Per toglierla: OCTO_ENV_FILE=$OCTO_ENV_FILE $CLONE/deploy/octo.sh compose down --volumes && rm -rf $WORK"
    return
  fi
  [ ! -f "$OCTO_ENV_FILE" ] || octo compose down --volumes >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

echo "== 1. Un server pulito: un clone del commit corrente, senza nient'altro"
git clone -q "file://$REPO" "$CLONE"
git -C "$CLONE" checkout -q "$(git -C "$REPO" rev-parse HEAD)"
check "il clone non ha dipendenze installate né file locali" \
  "$(ls "$CLONE" | grep -cE '^(node_modules|\.env\.local)$' || true)" 0

echo "== 2. Il primo lancio scrive il file di configurazione con i segreti e si ferma"
set +e
"$CLONE/deploy/install.sh" >"$WORK/first.log" 2>&1
first=$?
set -e
check "lo script si ferma e chiede di completare il file" "$first" 2
check "il file è leggibile solo dal proprietario" "$(stat -f %Lp "$OCTO_ENV_FILE" 2>/dev/null || stat -c %a "$OCTO_ENV_FILE")" 600
check "i quattro segreti sono stati generati" \
  "$(grep -cE '^(OCTO_DB_PASSWORD|OCTO_S3_SECRET_KEY|OCTO_MASTER_KEY|OCTO_PUBLISHER_KEY)=.{32,}' "$OCTO_ENV_FILE")" 4

echo "== 3. Completato il file (appendice della guida), lo stesso script installa"
cat >>"$OCTO_ENV_FILE" <<VALUES
OCTO_COMPOSE_FILES=compose.yml compose.sim.yml
COMPOSE_PROJECT_NAME=$PROJECT
OCTO_ENTRA_AUTHORITY=http://localhost:$ENTRA_PORT/11111111-2222-3333-4444-555555555555/v2.0
OCTO_ENTRA_TENANT_ID=11111111-2222-3333-4444-555555555555
OCTO_API_AUDIENCE=octo-api-sim
OCTO_WEB_CLIENT_ID=octo-web-sim
OCTO_WEB_API_SCOPE=api://octo-api-sim/octo.access
OCTO_PUBLIC_URL=http://localhost:$WEB_PORT
OCTO_PUBLISHED_ADDRESS=127.0.0.1:$WEB_PORT
OCTO_SIM_ENTRA_PORT=$ENTRA_PORT
OCTO_LLM_BASE_URL=http://provider:8080/v1
OCTO_ENGINE_ADMINS=sim-admin
OCTO_READINGS_CRON=0 0 1 1 *
OCTO_BACKUP_FOLDER=$WORK/copie
VALUES
"$CLONE/deploy/install.sh" 2>&1 | grep -E '^\s+\[|^octo: (all|[0-9])' || true
check "tutti i controlli dell'installazione passano" "$(octo check 2>&1 | tail -1)" "octo: all the controls passed"
check "server e worker non girano come root" \
  "$(octo compose exec -T server id -un)/$(octo compose exec -T worker id -un)" node/node
check "le tabelle sono alla versione di questo commit" "$(count kysely_migration | grep -c '^[1-9]')" 1

echo "== 4. Il primo progetto e l'import di una cartella, in sola lettura"
FOLDER="$WORK/Aurora"
mkdir -p "$FOLDER/_octo/riunioni/sal" "$FOLDER/_octo/testo"
printf '# SAL di novembre\n\nIl rilascio slitta di una settimana.\n' >"$FOLDER/_octo/riunioni/sal/report.md"
printf '## Pagina 2\n\nBudget di 90.000 euro.\n' >"$FOLDER/_octo/testo/offerta.docx.md"
printf 'originale di prova' >"$FOLDER/offerta.docx"
made=$(octo create-project --name Aurora --code PRJ000125 --owner admin@example.test 2>/dev/null | tail -1)
echo "   $made"
id=$(sed -E 's/.*id ([a-z0-9-]+),.*/\1/' <<<"$made")
octo import "$id" "$FOLDER" 2>/dev/null | grep -E 'Import|Testi|Nuovi|Originali' | sed 's/^/   /'
before=$(state)
check "il progetto e i suoi testi sono nel database" "$before" "1 progetti, 2 testi"

echo "== 5. Riavvio dei container: i dati restano"
quiet octo down
quiet octo up
check "dopo il riavvio" "$(state)" "$before"

echo "== 6. Una copia, poi il server perde tutto, si reinstalla e la copia torna"
quiet octo backup
copy=$(ls -d "$WORK"/copie/octo-* | tail -1)
check "la copia ha le sue tre parti e le loro somme" \
  "$(cd "$copy" && ls | tr '\n' ' ')" "MANIFEST SHA256SUMS data.tar.gz db.dump objects.tar.gz "
quiet octo compose down --volumes
quiet "$CLONE/deploy/install.sh"
check "l'installazione nuova è vuota" "$(state)" "0 progetti, 0 testi"
quiet octo restore "$copy" --yes
check "dopo il ripristino" "$(state)" "$before"

echo "== 7. Aggiornamento: copia, immagini di questa revisione, tabelle, controlli"
quiet octo update
check "dopo l'aggiornamento" "$(state)" "$before"
check "l'aggiornamento ha fatto la sua copia" "$(ls -d "$WORK"/copie/octo-* | wc -l | tr -d ' ')" 2

echo "== 8. I log"
logs=$(octo compose logs --no-color 2>&1)
secrets=0
for name in OCTO_DB_PASSWORD OCTO_S3_SECRET_KEY OCTO_MASTER_KEY OCTO_PUBLISHER_KEY; do
  secret=$(grep "^$name=" "$OCTO_ENV_FILE" | tail -1 | cut -d= -f2-)
  ! grep -qF -- "$secret" <<<"$logs" || secrets=$((secrets + 1))
done
check "nessun segreto del file di configurazione è nei log" "$secrets" 0
check "i controlli di salute non riempiono il log del server" "$(grep -c '"url":"/health"' <<<"$logs" || true)" 0
check "il worker dice che è pronto" "$(grep -c 'worker ready' <<<"$logs" | grep -c '^[1-9]')" 1

echo
if [ "$failed" -eq 0 ]; then echo "Tutto come atteso."; else
  echo "$failed controlli non attesi."
  exit 1
fi
