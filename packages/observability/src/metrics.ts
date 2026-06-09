import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

export class MetricsRegistry {
  readonly registry = new Registry();

  readonly httpRequests = new Counter({
    name: 'horizon_http_requests_total',
    help: 'Total HTTP requests',
    labelNames: ['method', 'route', 'status'] as const,
    registers: [this.registry],
  });
  readonly httpDuration = new Histogram({
    name: 'horizon_http_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route'] as const,
    buckets: [0.005, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10],
    registers: [this.registry],
  });
  readonly tasksInFlight = new Gauge({
    name: 'horizon_tasks_in_flight',
    help: 'Tasks currently being executed by the agent runtime',
    registers: [this.registry],
  });
  readonly toolDuration = new Histogram({
    name: 'horizon_tool_duration_seconds',
    help: 'Tool execution duration in seconds',
    labelNames: ['tool', 'status'] as const,
    buckets: [0.01, 0.05, 0.1, 0.5, 1, 5, 15, 30, 60, 300],
    registers: [this.registry],
  });
  readonly aiTokens = new Counter({
    name: 'horizon_ai_tokens_total',
    help: 'AI tokens consumed',
    labelNames: ['provider', 'model', 'kind'] as const,
    registers: [this.registry],
  });
  readonly aiCostUsd = new Counter({
    name: 'horizon_ai_cost_usd_total',
    help: 'Estimated AI spend (USD)',
    labelNames: ['provider', 'model'] as const,
    registers: [this.registry],
  });
  readonly sandboxesActive = new Gauge({
    name: 'horizon_sandboxes_active',
    help: 'Active sandbox containers',
    registers: [this.registry],
  });

  constructor(opts: { collectDefault?: boolean } = {}) {
    if (opts.collectDefault !== false) {
      collectDefaultMetrics({ register: this.registry, prefix: 'horizon_node_' });
    }
  }

  async render(): Promise<string> {
    return this.registry.metrics();
  }
}
