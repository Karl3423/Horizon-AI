# Horizon AI — Architecture

> Horizon AI is an **autonomous agent platform**, not a chatbot. Every user
> request becomes a `Task`. A `Task` follows the workflow
> **Goal → Plan → Tool-Selection → Sandbox-Execution → Validation → Completion**.

## High-level layout

```
┌──────────────────────────────────────────────────────────────────────────┐
│                                  Web (Next.js 15)                        │
│  Chat · Tasks · Files · xterm log viewer · Streaming via Socket.io       │
└──────────────────────────────────────────────────────────────────────────┘
                  ▲                                       │
                  │ REST + WS                             │
┌──────────────────────────────────────────────────────────────────────────┐
│                       API (Express 5 + Socket.io)                        │
│  AuthZ · Rate-limit · OpenAPI · Use cases · WS bridge                    │
└──────────────────────────────────────────────────────────────────────────┘
       │            │              │                 │
       ▼            ▼              ▼                 ▼
   Postgres      Redis         S3 / MinIO       BullMQ Queue
   + pgvector  Pub/Sub                          (agent-tasks)
                Streams                              │
                                                     ▼
                                ┌───────────────────────────────────┐
                                │     Agent Worker (Node 22)        │
                                │  AgentOrchestrator → PlanExecutor │
                                │  9 Agents · Tool Registry         │
                                │  AI Router (OAI/Anth/Mistral/Olla)│
                                │  Sandbox Pool (Docker)            │
                                └───────────────────────────────────┘
                                                     │
                                                     ▼
                                ┌───────────────────────────────────┐
                                │  Sandboxes (ephemeral Docker)     │
                                │  Python 3.12, Node 22, FFmpeg,    │
                                │  ImageMagick, LibreOffice, Git    │
                                └───────────────────────────────────┘
```

## Layered Architecture

| Layer            | Package(s)                                            | Role                                                       |
| ---------------- | ----------------------------------------------------- | ---------------------------------------------------------- |
| Domain           | `@horizon/domain`                                     | Aggregates, value objects, domain events                   |
| Application      | `@horizon/application`                                | Use cases + ports (no infra deps)                          |
| Infrastructure   | `@horizon/database`, `@horizon/queue`, `@horizon/storage`, `@horizon/auth`, `@horizon/sandbox`, `@horizon/ai-router`, `@horizon/observability` | Adapters & external systems |
| Presentation     | `apps/api`, `apps/web`, `apps/agent-worker`           | Entry-points                                               |
| Tools / Agents   | `@horizon/tools`, `@horizon/agents`, `@horizon/agent-runtime`, `@horizon/tool-framework`, `@horizon/memory`, `@horizon/horizon-context` | Tooling, agents and orchestration |

## Task lifecycle

1. **POST `/api/v1/chats/:id/messages`** persists the user message and creates a `Task` (`pending`).
2. API enqueues a BullMQ job `agent-tasks:execute` keyed by `taskId`.
3. Worker picks up the job → `AgentOrchestrator.runTask`:
   * **Planner** → asks the AI Router (reasoning policy) to produce a structured plan referencing only registered tools.
   * **PlanExecutor** iterates steps; each tool runs inside a sandbox if required.
   * On failure the **SelfHealingPolicy** decides between `retry`, `replan`, `skip`, `abort`.
   * **Validator** scores the final result against the original goal.
4. Status transitions emit domain events on Redis Pub/Sub. Live logs flow on Redis Streams. The API's Socket.io gateway bridges both into the browser.

## Sandboxes

The sandbox layer is **abstract** (`SandboxProvider` interface):

* `docker.provider.ts` — production V1 (read-only rootfs, cgroup limits, network profile, auto-removal).
* `noop.provider.ts` — host-based provider for unit tests only.
* `firecracker.provider.ts` — slot reserved for the future MicroVM provider; nothing else changes.

## AI Router

`@horizon/ai-router` resolves a chain of providers per routing policy
(`reasoning`, `coding`, `summarization`, `vision`, `embedding`, `cheap`).
Each provider has its own circuit breaker. Fallback is automatic.

## Memory

* **Session memory** (Redis): rolling chat context.
* **Long-term memory** (Postgres + pgvector): RAG with embeddings + lexical reranker.
* **Memory tool** lets the agent recall/remember/forget explicitly.

## Horizon Context Providers

`@horizon/horizon-context` defines a tiny `HorizonContextProvider` contract.
A `HorizonContextRegistry` fans out queries across 10 default MiniApp stubs
(Messenger, Calendar, Notes, Photos, Tasks, Finance, Health, Smart-Home,
Travel, Workspace, Email) with per-provider timeouts and TTL caching.
