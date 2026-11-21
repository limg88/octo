# The images of the server of Octo and of its worker: Node, the sources of the server and of the
# packages it uses, their dependencies. Node runs the TypeScript sources as they are; only the
# web app is built. The server (the last stage, built by default) serves the API and the web
# app and never runs the model; the worker (`--target worker`) is the only one that does.

FROM node:24-bookworm-slim AS base
# A version published at least 14 days before it was pinned here, as for every dependency.
ARG PNPM_VERSION=12.10.1
RUN npm install -g "pnpm@${PNPM_VERSION}"
WORKDIR /octo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/domain/package.json packages/domain/
COPY packages/application/package.json packages/application/
COPY packages/connectors/package.json packages/connectors/
COPY packages/infrastructure/package.json packages/infrastructure/
COPY packages/persistence/package.json packages/persistence/
COPY packages/ui/package.json packages/ui/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY apps/desktop/package.json apps/desktop/

# The web app, built once: the server only serves its files.
FROM base AS web
RUN pnpm install --frozen-lockfile --ignore-scripts --filter "@octo/web..."
COPY tsconfig.base.json ./
COPY packages/domain/src packages/domain/src
COPY packages/application/src packages/application/src
COPY packages/ui/src packages/ui/src
COPY apps/web apps/web
RUN pnpm --filter @octo/web build

FROM base AS runtime
# Only what the server needs to run: nothing of the desktop app, no tools, no install scripts.
RUN pnpm install --frozen-lockfile --ignore-scripts --prod --filter "@octo/server..."
COPY packages/domain/src packages/domain/src
COPY packages/application/src packages/application/src
COPY packages/connectors/src packages/connectors/src
COPY packages/infrastructure/src packages/infrastructure/src
COPY packages/persistence/src packages/persistence/src
COPY apps/server/src apps/server/src
# The kinds of deliverable Octo ships: the server writes those that need no calculation.
COPY apps/desktop/resources/catalogo apps/desktop/resources/catalogo
# The folders of the projects and what is of each person: a volume, shared by server and worker.
RUN mkdir /data && chown node:node /data
VOLUME /data
ENV NODE_ENV=production OCTO_DATA_FOLDER=/data

# The worker: Claude Code and its search (ripgrep). No sandbox and no interpreter: on the server
# the model reads and never computes (docs/prove-arresto.md, S2).
FROM runtime AS worker
RUN apt-get update \
  && apt-get install -y --no-install-recommends ripgrep ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# A version published at least 14 days before it was pinned here: the one of the stop tests.
ARG CLAUDE_CODE_VERSION=2.1.319
RUN npm install -g "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}"
# Never as root.
USER node
CMD ["node", "apps/server/src/worker.ts"]

# The remote reader of the company system (`--target remote`): for a host inside the network the
# warehouse is reached from. It runs once and ends: the host starts it at its hours.
FROM runtime AS remote
USER node
CMD ["node", "apps/server/src/remote.ts"]

FROM runtime
COPY --from=web /octo/apps/web/dist apps/web/dist
# Never as root.
USER node
ENV OCTO_WEB_FOLDER=/octo/apps/web/dist
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=6 CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/server/src/main.ts"]
