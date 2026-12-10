# The images of the server of Octo and of its worker: Node, the sources of the server and of the
# packages it uses, their dependencies. Node runs the TypeScript sources as they are; only the
# web app is built. The server (the last stage, built by default) serves the API and the web
# app and never runs the model; the worker (`--target worker`) is the only one that does.

# The root a calculation runs in, read-only inside gVisor: Python and openpyxl, nothing of Octo.
FROM python:3.12-slim AS calculations
# A version published at least 14 days before it was pinned here, as for every dependency.
ARG OPENPYXL_VERSION=3.1.5
RUN pip install --no-cache-dir "openpyxl==${OPENPYXL_VERSION}"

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

# The worker: no Claude Code since A14.9, the model is behind an OpenAI-compatible API. The
# sandbox of the calculations: gVisor's runsc from its signed repository, with the root of the
# calculations beside it. The sandbox runs only where deploy/compose.sandbox.yml gives the worker
# what runsc asks for; elsewhere every calculation is refused.
FROM runtime AS worker
# The release the hostile test of the sandbox was green with, published at least 14 days before
# it was pinned here: the channel of that day, not the latest.
ARG RUNSC_RELEASE=20261130
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
  && curl -fsSL https://gvisor.dev/archive.key | gpg --dearmor -o /usr/share/keyrings/gvisor-archive-keyring.gpg \
  && echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/gvisor-archive-keyring.gpg] https://storage.googleapis.com/gvisor/releases ${RUNSC_RELEASE} main" > /etc/apt/sources.list.d/gvisor.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends runsc \
  && apt-get purge -y curl gnupg && apt-get autoremove -y \
  && rm -rf /var/lib/apt/lists/*
COPY --from=calculations / /opt/octo/rootfs
COPY deploy/server/worker-sandbox.sh /usr/local/bin/octo-worker-sandbox
RUN mkdir -p /var/lib/octo/calcoli
# Never as root.
USER node
# Nothing listens on the worker: it touches a file while the database answers it.
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=4 CMD ["node", "apps/server/src/heartbeat.ts"]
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
