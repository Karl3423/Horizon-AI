# ADR 0003 — Multi-Provider AI Router

## Status

Accepted.

## Context

Different tasks benefit from different LLM families (reasoning →
Claude/GPT, coding → Claude/GPT, summarisation → Mistral, cheap → local
Ollama, vision → GPT-4o/Claude). We need to:

1. Choose the right model per task.
2. Survive provider outages.
3. Stay within cost budgets.

## Decision

`AIRouter` is a single typed entry-point with:

* **Routing policies** mapped to ordered provider chains.
* **Capability filtering** (vision, function-calling, embedding) per provider.
* **Per-provider circuit breaker** to skip degraded providers.
* **Token + cost accounting** exposed via Prometheus.

Provider adapters are: OpenAI, Anthropic, Mistral, Ollama. Adding a new
one is a single `ModelProvider` implementation.

## Consequences

* Workloads degrade gracefully across providers.
* Local-first mode (`localFirst: true`) prefers Ollama for privacy-
  sensitive use cases.
* Per-task overrides (`modelHint`) flow through the same code path.
