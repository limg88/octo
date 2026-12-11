# The Linux of the stop tests S1 and S2 (docs/architettura-server.md §10): Node, Claude Code,
# what its sandbox needs, the sources of Octo and the interpreter Octo ships for Linux.
# Not the image of the server: that one comes with A2.
FROM node:24-bookworm-slim

# bubblewrap and socat are what the sandbox of Claude Code uses on Linux; ripgrep is its search;
# unzip opens the wheels of the interpreter Octo ships.
RUN apt-get update \
  && apt-get install -y --no-install-recommends bubblewrap socat ripgrep ca-certificates unzip \
  && rm -rf /var/lib/apt/lists/*

# Versions published at least 14 days before they were pinned here, as for every dependency.
ARG CLAUDE_CODE_VERSION=2.1.319
ARG PNPM_VERSION=12.10.1
RUN npm install -g "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" "pnpm@${PNPM_VERSION}"

# Never as root: Claude Code and its sandbox run as an ordinary user, as on the server.
RUN useradd --create-home --shell /bin/sh octo && mkdir /octo && chown octo:octo /octo
USER octo
WORKDIR /octo

COPY --chown=octo:octo package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=octo:octo packages/domain/package.json packages/domain/
COPY --chown=octo:octo packages/application/package.json packages/application/
COPY --chown=octo:octo packages/connectors/package.json packages/connectors/
COPY --chown=octo:octo packages/infrastructure/package.json packages/infrastructure/
COPY --chown=octo:octo apps/desktop/package.json apps/desktop/
# No install scripts: nothing of Electron is needed to run the tests of the packages.
RUN pnpm install --frozen-lockfile --ignore-scripts

COPY --chown=octo:octo . .
# The interpreter for calculations, for the processor of this image, with its pinned checksum.
RUN node apps/desktop/scripts/fetch-python.mjs

CMD ["pnpm", "test:recinto"]
