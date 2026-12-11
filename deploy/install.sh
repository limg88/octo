#!/usr/bin/env bash
# Installs Octo on this host, or brings an installation to the revision of this repository:
# idempotent, run it again after every change (docs/installazione-server.md).
# The first time it writes the file of the installation with new secrets and stops: fill in
# what is empty there, then run it again.
#   sudo deploy/install.sh                       the file is /etc/octo/octo.env
#   OCTO_ENV_FILE=<file> deploy/install.sh       the file is elsewhere
set -euo pipefail
exec "$(dirname "${BASH_SOURCE[0]}")/octo.sh" install "$@"
