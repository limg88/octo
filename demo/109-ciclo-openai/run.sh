#!/usr/bin/env bash
# Demo 109 (A14.1, docs/architettura-server.md §20): the loop of tools against a fake
# OpenAI-compatible server on this computer. No real model, no database, no Docker.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
node demo/109-ciclo-openai/demo.ts
