# ADR 0001 — Monorepo, Clean Architecture, DDD

## Status

Accepted.

## Context

Horizon AI must support millions of users, multiple deployable services
(API, web, agent worker, sandbox orchestrator), strict type safety, and a
fast feedback loop. The product surface (agents + tools + sandboxes +
multi-provider AI + real-time UI) is broad; without a clear architecture
it would calcify into a tangled monolith within months.

## Decision

* **pnpm + Turborepo** monorepo with strict TypeScript everywhere.
* **Clean Architecture** in four explicit layers: Domain → Application →
  Infrastructure → Presentation. The `application` layer is the public
  contract for the API and the worker; infrastructure depends inward only.
* **Hexagonal "ports & adapters"**: each external dependency
  (DB, cache, queue, storage, sandbox, AI) is fronted by a port and
  implemented by an adapter. Tests double the port.
* **DDD aggregates** for `User`, `Chat`, `Task`, `File`, `Memory`. Domain
  events are emitted and dispatched through the Redis-backed `EventBus`.
* **Result<T, E> + AppError hierarchy** instead of throwing for expected
  failures; only unexpected bugs throw.

## Consequences

* The Worker can be replaced (Temporal, custom scheduler) without
  touching domain code.
* New tools, new providers, new MiniApp context providers slot in via
  their respective registries.
* Cross-package strict TypeScript catches contract drift at PR time.
