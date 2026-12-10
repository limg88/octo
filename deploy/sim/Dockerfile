# The fake sign-in of the simulation of an installation: Node and two files, no dependency.
# Never part of a real installation.
FROM node:24-bookworm-slim
WORKDIR /sim
COPY packages/infrastructure/test/support/fake-entra.ts packages/infrastructure/test/support/
COPY deploy/sim/entra.ts deploy/sim/
USER node
CMD ["node", "deploy/sim/entra.ts"]
