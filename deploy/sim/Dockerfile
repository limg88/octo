# The fake sign-in and the fake provider of the simulation of an installation: Node and four
# files, no dependency.
# Never part of a real installation.
FROM node:24-bookworm-slim
WORKDIR /sim
COPY packages/infrastructure/test/support/fake-entra.ts packages/infrastructure/test/support/fake-provider.ts packages/infrastructure/test/support/
COPY deploy/sim/entra.ts deploy/sim/provider.ts deploy/sim/
USER node
CMD ["node", "deploy/sim/entra.ts"]
