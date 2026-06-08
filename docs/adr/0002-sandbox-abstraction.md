# ADR 0002 — Sandbox Abstraction (Docker today, Firecracker tomorrow)

## Status

Accepted.

## Context

Tools run untrusted code and untrusted I/O on behalf of users. We need
isolation, resource limits, network policy, and short-lived workspaces.
Docker is the practical default; Firecracker MicroVMs are the long-term
target for hard multitenancy.

## Decision

Introduce a `SandboxProvider` interface decoupled from implementation
details. The default is `DockerSandboxProvider` (`dockerode`) with:

* `ReadOnlyRootfs: true`, tmpfs-backed `/workspace`, ephemeral container.
* CPU / memory / PID / disk limits + execution timeout.
* Network profile: `none` (default) · `egress-allowlist` · `full`.
* `AutoRemove: true` so leaked containers self-destruct.

A `SandboxPool` reuses sandboxes per profile inside a single Plan to
amortise cold-start cost.

## Consequences

* No agent or tool ever depends on Docker directly — they call the
  `Sandbox` interface (`exec`, `writeFile`, `readFile`, `streamLogs`).
* Migrating to Firecracker is a new `FirecrackerSandboxProvider` and a
  feature-flagged container image. No tool needs to change.
