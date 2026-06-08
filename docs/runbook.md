# Operational Runbook

## Common alerts

### `horizon_tasks_in_flight` stuck > 30 minutes

Likely a stalled job. Inspect:

```bash
docker exec -it horizon-redis redis-cli
> LRANGE bull:agent-tasks:active 0 -1
> XLEN horizon:logs:task:<taskId>
```

Recover:

```bash
# Force-fail the job
pnpm --filter @horizon/queue exec node -e \
  "import('@horizon/queue').then(async ({getQueueRedis, createQueue, QUEUE_NAMES}) => { const r = getQueueRedis(process.env.REDIS_URL, 1); const q = createQueue(QUEUE_NAMES.agentTasks, r); const j = await q.getJob('<taskId>'); await j?.moveToFailed(new Error('manual'), 'manual', true); process.exit(0); })"
```

### `horizon_sandboxes_active` growing without bound

Possible Docker leak. Inspect:

```bash
docker ps --filter label=horizon.kind=sandbox
docker container prune --force --filter label=horizon.kind=sandbox
```

Then check the worker logs for ungraceful shutdowns.

### AI provider circuit-breaker open

Inspect `/metrics`:

```
horizon_ai_tokens_total{provider="openai"}
```

* The router will automatically fall back to the next provider.
* When the breaker opens, `horizon_ai_cost_usd_total` for that provider stops increasing.

## Deploys

* `apps/api`, `apps/web`, `apps/agent-worker` are independent containers.
* Roll the worker last so the API can drain queued jobs.
* `apps/web` is stateless and safe to roll first.

## DR

* **Postgres**: standard PITR via your managed service.
* **Redis**: queues are recoverable but in-flight logs are best-effort.
* **MinIO/S3**: enable bucket versioning + lifecycle policies.

## Secrets rotation

1. Generate new `JWT_ACCESS_SECRET` (≥ 32 bytes).
2. Roll deployment with new value.
3. Old refresh tokens remain valid until family TTL expires (default 30 days).
