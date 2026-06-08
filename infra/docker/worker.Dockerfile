FROM node:22-slim AS base
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json turbo.json ./
COPY apps/agent-worker/package.json apps/agent-worker/
COPY apps/sandbox-orchestrator/package.json apps/sandbox-orchestrator/
COPY packages packages
RUN pnpm install --frozen-lockfile --prod=false

FROM deps AS build
COPY . .
RUN pnpm --filter @horizon/agent-worker... build \
 && pnpm --filter @horizon/sandbox-orchestrator... build

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
COPY --from=build /repo .
CMD ["node", "apps/agent-worker/dist/index.js"]
