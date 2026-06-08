# Horizon AI

> Autonomous Multi-Agent Platform — the AI MiniApp of the Horizon SuperApp.

Horizon AI is **not** a chatbot. It is an autonomous agent that plans, executes, validates, and self-heals tasks. Every user request becomes a `Task` that runs through a deterministic pipeline:

```
Goal → Plan → Tool-Selection → Sandbox-Execution → Validation → Completion
```

## Architecture at a glance

- **Clean Architecture** + **Domain Driven Design** + **Hexagonal Ports & Adapters**
- **TypeScript** monorepo: `pnpm` workspaces + Turborepo + Biome
- **Frontend:** Next.js 15 (App Router, RSC, Streaming)
- **API:** Express 5 + Socket.io
- **Workers:** BullMQ-based agent runtime + sandbox orchestrator
- **DB:** PostgreSQL 16 + pgvector (Prisma)
- **Cache/Queue:** Redis 7 + BullMQ
- **Storage:** S3-compatible (MinIO locally)
- **Sandbox:** Docker (with abstract interface; Firecracker-ready)
- **AI Router:** OpenAI / Anthropic / Mistral / Ollama (local)

See [`docs/architecture.md`](docs/architecture.md) for the full design.

## Quickstart

```bash
# 1. Prerequisites: Node 22+, pnpm 9+, Docker, Docker Compose
nvm use
corepack enable && corepack prepare pnpm@9.12.0 --activate

# 2. Install dependencies
pnpm install

# 3. Copy environment template
cp .env.example .env

# 4. Start infrastructure (Postgres + pgvector, Redis, MinIO)
pnpm docker:up

# 5. Build the sandbox base image (one-time, ~5min)
pnpm sandbox:build

# 6. Run migrations + seed
pnpm db:migrate
pnpm db:seed

# 7. Start everything in dev mode
pnpm dev
```

| Service              | URL                       |
|----------------------|---------------------------|
| Web                  | http://localhost:3000     |
| API                  | http://localhost:4000     |
| Sandbox Orchestrator | http://localhost:4200     |
| MinIO Console        | http://localhost:9001     |
| Postgres             | localhost:5432            |
| Redis                | localhost:6379            |

## Monorepo layout

```
apps/
  web/                  Next.js 15 frontend
  api/                  Express + Socket.io gateway
  agent-worker/         BullMQ worker running the agent runtime
  sandbox-orchestrator/ Docker container pool manager
packages/
  domain/               DDD aggregates, value objects, events
  application/          Use cases & ports
  agent-runtime/        Orchestrator, plan-executor, step-runner
  agents/               9 specialized agents (Planner, Research, …)
  tool-framework/       Tool interface, registry, selector
  tools/                All tools by category
  sandbox/              SandboxProvider + DockerAdapter
  ai-router/            Multi-model router
  memory/               Session/Chat/Task/Knowledge memory
  horizon-context/      Cross-MiniApp context providers
  database/             Prisma schema & repositories
  auth/                 JWT, Argon2, RBAC, Policies
  storage/              FileStorage + S3 adapter
  queue/                BullMQ abstraction
  observability/        Pino + OpenTelemetry + Prometheus
  shared-types/         API DTOs + Zod schemas
  shared-utils/         Result<T,E>, IDs, helpers
  shared-config/        Typed env loading
  ui/                   shadcn/ui-based components
infra/
  docker/               Dockerfiles + sandbox base image
  k8s/                  Helm charts (production)
docs/                   Architecture docs, ADRs, runbooks
scripts/                CLI utilities
```

## Scripts

- `pnpm dev` — start everything (web + api + workers)
- `pnpm build` — build all packages
- `pnpm test` — run unit tests
- `pnpm test:integration` — run integration tests
- `pnpm test:e2e` — Playwright E2E
- `pnpm lint` / `pnpm lint:fix`
- `pnpm typecheck`
- `pnpm db:migrate` / `pnpm db:seed` / `pnpm db:studio`

## License

Proprietary — © Horizon SuperApp.
