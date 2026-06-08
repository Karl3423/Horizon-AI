import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { Resource } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import { trace, type Tracer } from '@opentelemetry/api';

export interface TracingOptions {
  readonly serviceName: string;
  readonly otlpEndpoint?: string;
}

let sdk: NodeSDK | null = null;

export function startTracing(opts: TracingOptions): void {
  if (sdk) return;
  sdk = new NodeSDK({
    resource: new Resource({ [ATTR_SERVICE_NAME]: opts.serviceName }),
    ...(opts.otlpEndpoint && {
      traceExporter: new OTLPTraceExporter({ url: `${opts.otlpEndpoint}/v1/traces` }),
    }),
  });
  sdk.start();
}

export async function stopTracing(): Promise<void> {
  if (sdk) {
    await sdk.shutdown();
    sdk = null;
  }
}

export function getTracer(name: string): Tracer {
  return trace.getTracer(name);
}
