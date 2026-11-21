#!/bin/sh
# Claude Code paid by a person's subscription, for the stop tests only: the runner removes every
# CLAUDE* variable from a run, so the token of `claude setup-token` reaches it under another name.
# Never the credential of the server: there the provider is paid by use (OCTO_LLM_API_KEY).
CLAUDE_CODE_OAUTH_TOKEN="$OCTO_LLM_OAUTH_TOKEN" exec claude "$@"
