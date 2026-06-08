# Quickstart

## Prerequisites

- Node.js 22+
- pnpm 9+
- Docker (Compose v2)

## 1 — Clone & install

```bash
git clone <repo>
cd horizon-ai
cp .env.example .env
pnpm install
```

## 2 — Start the local infra

```bash
pnpm docker:up                  # Postgres+pgvector · Redis · MinIO
pnpm sandbox:build              # builds horizon-sandbox-base:latest
```

## 3 — Database

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:seed                    # creates admin user
```

## 4 — Dev servers

```bash
pnpm --filter @horizon/api dev          # http://localhost:4000
pnpm --filter @horizon/agent-worker dev
pnpm --filter @horizon/web dev          # http://localhost:3000
```

Open <http://localhost:3000>.

## 5 — Verify

```bash
curl -fsSL http://localhost:4000/api/v1/health/ready
curl -fsSL http://localhost:4000/openapi.json | jq .info
```

## Environment variables

See [`.env.example`](../.env.example) for the full list. The most important:

| Variable                  | Description                                |
| ------------------------- | ------------------------------------------ |
| `DATABASE_URL`            | Postgres connection string                 |
| `REDIS_URL`               | Redis connection string                    |
| `S3_*`                    | S3 / MinIO config                          |
| `JWT_*`                   | JWT signing material                       |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `MISTRAL_API_KEY` / `OLLAMA_HOST` | At least one AI provider |
| `SANDBOX_PROVIDER`        | `docker` (default) · `noop` (tests)        |
| `TAVILY_API_KEY` / `SERPER_API_KEY` | Web search providers              |
