#!/bin/sh
# Claude Code paid by a person's subscription, for the local trial of the worker only
# (deploy/prove/brainy-galley.ts --worker). A run of the worker is given the paths of the system
# and the key of the provider, nothing else: so the trial hands the token of `claude setup-token`
# to the worker as that key, and here it becomes what Claude Code signs in with.
# Never the credential of the server: there the provider is paid by use (OCTO_LLM_API_KEY).
CLAUDE_CODE_OAUTH_TOKEN="$ANTHROPIC_API_KEY"
unset ANTHROPIC_API_KEY
export CLAUDE_CODE_OAUTH_TOKEN
exec claude "$@"
