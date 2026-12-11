#!/usr/bin/env bash
# Octo on this host, for who runs it: installs it, says how it is, copies it and brings a copy
# back (docs/installazione-server.md). Everything it needs to know is in one file outside the
# repository, written from deploy/.env.example: OCTO_ENV_FILE, by default /etc/octo/octo.env.
# Usage: deploy/octo.sh <command>
#   install                  first installation and every later one: idempotent
#   update                   a copy first, then the images of this revision and their tables
#   check                    the list of controls of an installation
#   status | up | down       the containers
#   logs [service...]        what they wrote, with its time
#   backup [folder]          a copy of database, folders and originals (Octo stops meanwhile)
#   restore <folder> --yes   brings a copy back over what is there
#   create-project ...       a shared project (apps/server/src/create-project.ts)
#   import <project> <dir>   brings the folder of a project into it, read only
#   compose ...              any other command of docker compose, with the same files
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
ENV_FILE=${OCTO_ENV_FILE:-/etc/octo/octo.env}
EXAMPLE="$ROOT/deploy/.env.example"
DEFAULT_BACKUP_FOLDER=/var/backups/octo
MIN_COMPOSE_MAJOR=2
MIN_COMPOSE_MINOR=24
# What an installation cannot start without; the others have a default or switch a part off.
REQUIRED="OCTO_DB_PASSWORD OCTO_S3_SECRET_KEY OCTO_MASTER_KEY OCTO_ENTRA_AUTHORITY OCTO_ENTRA_TENANT_ID OCTO_API_AUDIENCE OCTO_WEB_CLIENT_ID OCTO_WEB_API_SCOPE OCTO_PUBLIC_URL OCTO_LLM_BASE_URL"
# Never looked for in the logs by name: their values are.
SECRETS="OCTO_DB_PASSWORD OCTO_S3_SECRET_KEY OCTO_MASTER_KEY OCTO_PUBLISHER_KEY OCTO_LLM_API_KEY OCTO_LLM_OAUTH_TOKEN"

say() { echo "octo: $*"; }
die() {
  echo "octo: $*" >&2
  exit 1
}

# The value of a line NAME=value of the file; the environment of who calls wins, as for compose.
value() {
  local name=$1
  if [ -n "${!name:-}" ]; then
    printf '%s' "${!name}"
  elif [ -f "$ENV_FILE" ]; then
    grep -E "^$name=" "$ENV_FILE" | tail -1 | cut -d= -f2- || true
  fi
}

revision() { git -C "$ROOT" describe --tags --always --dirty 2>/dev/null || echo local; }

compose() {
  local files=() name
  for name in $(value OCTO_COMPOSE_FILES); do files+=(-f "$ROOT/deploy/$name"); done
  [ ${#files[@]} -gt 0 ] || files=(-f "$ROOT/deploy/compose.yml")
  OCTO_IMAGE_TAG=${OCTO_IMAGE_TAG:-$(revision)} docker compose \
    -p "$(value COMPOSE_PROJECT_NAME | grep . || echo octo)" \
    --env-file "$ENV_FILE" "${files[@]}" "$@"
}

need_env_file() {
  [ -f "$ENV_FILE" ] || die "no $ENV_FILE: run 'deploy/octo.sh install' first"
}

prerequisites() {
  command -v docker >/dev/null || die "docker is not installed"
  docker info >/dev/null 2>&1 || die "docker does not answer: is it running, and may this user use it?"
  local version major minor
  version=$(docker compose version --short 2>/dev/null) || die "docker compose (v2) is not installed"
  version=${version#v}
  major=${version%%.*}
  minor=${version#*.}
  minor=${minor%%.*}
  if [ "$major" -lt "$MIN_COMPOSE_MAJOR" ] ||
    { [ "$major" -eq "$MIN_COMPOSE_MAJOR" ] && [ "$minor" -lt "$MIN_COMPOSE_MINOR" ]; }; then
    die "docker compose $version is too old: $MIN_COMPOSE_MAJOR.$MIN_COMPOSE_MINOR or later"
  fi
  command -v openssl >/dev/null || die "openssl is not installed"
}

# The file of the installation, from the example, with the secrets only this host knows.
write_env_file() {
  local folder
  folder=$(dirname "$ENV_FILE")
  mkdir -p "$folder"
  (
    umask 077
    sed \
      -e "s|^OCTO_DB_PASSWORD=$|OCTO_DB_PASSWORD=$(openssl rand -hex 24)|" \
      -e "s|^OCTO_S3_SECRET_KEY=$|OCTO_S3_SECRET_KEY=$(openssl rand -hex 24)|" \
      -e "s|^OCTO_MASTER_KEY=$|OCTO_MASTER_KEY=$(openssl rand -base64 32)|" \
      -e "s|^OCTO_PUBLISHER_KEY=$|OCTO_PUBLISHER_KEY=$(openssl rand -hex 32)|" \
      "$EXAMPLE" >"$ENV_FILE"
  )
  chmod 600 "$ENV_FILE"
}

missing_values() {
  local name
  for name in $REQUIRED; do
    [ -n "$(value "$name")" ] || printf '%s ' "$name"
  done
}

# With the reverse proxy shipped here: where it answers in TLS on this host, as curl is told.
proxy_answers() {
  local name port
  name=$(value OCTO_HOSTNAME)
  port=$(value OCTO_HTTPS_ADDRESS | grep . || echo 0.0.0.0:443)
  port=${port##*:}
  # The certificate is not judged here: a browser of the organization does that.
  curl -fsS -k -m 5 --resolve "$name:$port:127.0.0.1" "https://$name:$port/health"
}

published_address() { value OCTO_PUBLISHED_ADDRESS | grep . || echo 127.0.0.1:8080; }

install() {
  prerequisites
  if [ ! -f "$ENV_FILE" ]; then
    write_env_file
    say "written $ENV_FILE with new secrets."
    say "fill in what is empty there (sign-in, public address, provider of the model), then run this again."
    exit 2
  fi
  chmod 600 "$ENV_FILE"
  local missing
  missing=$(missing_values)
  [ -z "$missing" ] || die "empty in $ENV_FILE: $missing"
  say "building the images of $(revision)"
  compose build --quiet
  say "starting"
  compose up -d --wait --remove-orphans
  check
}

# One control of the list: what it is, and whether it passed.
failed=0
control() {
  local what=$1
  shift
  if "$@" >/dev/null 2>&1; then
    echo "  [ok]  $what"
  else
    echo "  [NO]  $what"
    failed=$((failed + 1))
  fi
}

in_server() { compose exec -T server node -e "$1"; }
no_secret_in_logs() {
  local logs name secret
  logs=$(compose logs --no-color 2>&1)
  for name in $SECRETS; do
    secret=$(value "$name")
    [ -z "$secret" ] || ! grep -qF -- "$secret" <<<"$logs" || return 1
  done
}
all_healthy() {
  local states
  states=$(compose ps --all --format '{{.Service}} {{.State}} {{.Health}}')
  [ -n "$states" ] && ! grep -vE ' running (healthy)?$' <<<"$states"
}

check() {
  need_env_file
  failed=0
  say "controls of the installation ($(revision))"
  control "every container runs, and those with a health check are healthy" all_healthy
  control "the server answers on $(published_address)" \
    curl -fsS -m 5 "http://$(published_address)/health"
  case " $(value OCTO_COMPOSE_FILES) " in
    *" compose.proxy.yml "*) control "the reverse proxy answers in TLS as $(value OCTO_HOSTNAME)" proxy_answers ;;
  esac
  control "the web app is told where to sign in" \
    in_server "fetch('http://127.0.0.1:8080/web-config').then(r=>r.json()).then(c=>process.exit(c.clientId?0:1))"
  control "the tables of the database are those of this version" \
    compose exec -T db psql -U octo -d octo -Atc 'select count(*) from kysely_migration'
  control "the sign-in of the organization is reached from the server" \
    in_server "fetch(process.env.OCTO_ENTRA_AUTHORITY+'/.well-known/openid-configuration').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
  control "the provider of the model answers the server with its models" \
    in_server "const k=process.env.OCTO_LLM_API_KEY||process.env.OCTO_LLM_OAUTH_TOKEN;fetch(process.env.OCTO_LLM_BASE_URL.replace(/\/$/,'')+'/models',{headers:k?{authorization:'Bearer '+k}:{}}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
  control "the storage of the originals answers the server" \
    in_server "fetch(process.env.OCTO_S3_URL).then(()=>process.exit(0),()=>process.exit(1))"
  control "no secret of $ENV_FILE is in the logs" no_secret_in_logs
  [ -n "$(value OCTO_ENGINE_ADMINS)" ] || echo "  [!!]  OCTO_ENGINE_ADMINS is empty: nobody can choose the model, and no question is answered"
  if [ "$failed" -gt 0 ]; then
    die "$failed control(s) failed: 'deploy/octo.sh logs' says more"
  fi
  say "all the controls passed"
}

checksums() {
  if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi
}

# The three parts of a copy, of the same moment: nobody writes while they are made. Leaves Octo
# stopped: who calls starts it again.
copy_to() {
  local dir=$1
  # A copy holds everything Octo knows: read by who made it and nobody else.
  umask 077
  mkdir -p "$dir"
  say "copying to $dir: Octo stops until the copy is made"
  compose stop worker server
  compose exec -T db pg_dump -U octo -d octo --format=custom >"$dir/db.dump"
  compose run --rm --no-deps -T --entrypoint tar server -C /data -czf - . >"$dir/data.tar.gz"
  compose stop objects
  compose run --rm --no-deps -T --entrypoint tar objects -C /data -czf - . >"$dir/objects.tar.gz"
  {
    echo "made: $(basename "$dir")"
    echo "revision: $(revision)"
    echo "tables: $(compose exec -T db psql -U octo -d octo -Atc \
      'select max(name) from kysely_migration')"
  } >"$dir/MANIFEST"
  (cd "$dir" && checksums db.dump data.tar.gz objects.tar.gz >SHA256SUMS)
  say "copy made: $dir ($(du -sh "$dir" | cut -f1)). The file $ENV_FILE is not in it: keep it elsewhere."
}

backup_folder() {
  local to=${1:-$(value OCTO_BACKUP_FOLDER)}
  echo "${to:-$DEFAULT_BACKUP_FOLDER}/octo-$(date -u +%Y%m%dT%H%M%SZ)"
}

backup() {
  need_env_file
  copy_to "$(backup_folder "${1:-}")"
  start_again
}

# Everything up again. A container that shares the network of the server (the fake sign-in of
# a simulation) is made again with it.
start_again() {
  compose up -d --wait --force-recreate --no-build server
  compose up -d --wait --no-build
}

restore() {
  need_env_file
  local dir=${1:-}
  [ -n "$dir" ] && [ -f "$dir/db.dump" ] || die "usage: deploy/octo.sh restore <folder of a copy> --yes"
  [ "${2:-}" = --yes ] || die "restore replaces database, folders and originals of this installation with those of $dir: add --yes"
  (cd "$dir" && checksums -c SHA256SUMS >/dev/null) || die "the copy in $dir is not whole: its checksums do not match"
  say "bringing back $dir ($(grep '^revision' "$dir/MANIFEST" || true))"
  # The images of the revision checked out here: those that will read what is brought back.
  compose build --quiet
  compose up -d --wait --no-build db
  compose stop worker server objects 2>/dev/null || true
  compose exec -T db dropdb -U octo --if-exists --force octo
  compose exec -T db createdb -U octo octo
  compose exec -T db pg_restore -U octo -d octo --no-owner --exit-on-error <"$dir/db.dump"
  compose run --rm --no-deps -T --entrypoint sh server \
    -c 'find /data -mindepth 1 -delete && tar -C /data -xzf -' <"$dir/data.tar.gz"
  compose run --rm --no-deps -T --entrypoint sh objects \
    -c 'find /data -mindepth 1 -delete && tar -C /data -xzf -' <"$dir/objects.tar.gz"
  start_again
  check
}

update() {
  need_env_file
  prerequisites
  local missing
  missing=$(missing_values)
  [ -z "$missing" ] || die "empty in $ENV_FILE: $missing"
  # The images first, while the version before still answers; then the copy, then the start.
  say "building the images of $(revision)"
  compose build --quiet
  say "a copy before the update: the tables of a newer version are not read by an older one"
  copy_to "$(backup_folder "${1:-}")"
  say "starting $(revision)"
  compose up -d --wait --force-recreate --remove-orphans
  check
}

import_folder() {
  need_env_file
  local project=${1:-} folder=${2:-}
  [ -n "$project" ] && [ -d "$folder" ] || die "usage: deploy/octo.sh import <project id> <folder> [--dry-run]"
  shift 2
  compose run --rm --no-deps -T -v "$(cd "$folder" && pwd):/import:ro" server \
    node apps/server/src/import-folder.ts --project "$project" --folder /import "$@"
}

command=${1:-}
[ -n "$command" ] || die "usage: deploy/octo.sh install|update|check|status|up|down|logs|backup|restore|create-project|import|compose"
shift
case "$command" in
  install) install ;;
  update) update "$@" ;;
  check) check ;;
  status) need_env_file && compose ps --all ;;
  up) need_env_file && compose up -d --wait --no-build ;;
  down) need_env_file && compose down ;;
  logs) need_env_file && compose logs --timestamps --tail "${OCTO_LOG_LINES:-200}" "$@" ;;
  backup) backup "$@" ;;
  restore) restore "$@" ;;
  create-project)
    need_env_file
    compose run --rm --no-deps -T server node apps/server/src/create-project.ts "$@"
    ;;
  import) import_folder "$@" ;;
  compose) need_env_file && compose "$@" ;;
  *) die "unknown command: $command" ;;
esac
