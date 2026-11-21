# The image of the server of Octo: Node, the sources of the server and of the packages it uses,
# and their dependencies. Node runs the TypeScript sources as they are: there is no build step.
FROM node:24-bookworm-slim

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
COPY apps/server/package.json apps/server/
COPY apps/desktop/package.json apps/desktop/
# Only what the server needs to run: nothing of the desktop app, no tools, no install scripts.
RUN pnpm install --frozen-lockfile --ignore-scripts --prod --filter "@octo/server..."

COPY packages/domain/src packages/domain/src
COPY packages/application/src packages/application/src
COPY packages/connectors/src packages/connectors/src
COPY packages/infrastructure/src packages/infrastructure/src
COPY packages/persistence/src packages/persistence/src
COPY apps/server/src apps/server/src

# Never as root.
USER node
ENV NODE_ENV=production
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=6 CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/server/src/main.ts"]
