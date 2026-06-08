import { z } from 'zod';

/**
 * Centralized, typed configuration. Every service imports `loadConfig()`
 * once at boot and crashes on invalid env (fail fast).
 */

const port = z.coerce.number().int().positive().max(65535);
const positiveInt = z.coerce.number().int().nonnegative();
const bool = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => (typeof v === 'boolean' ? v : v === 'true' || v === '1'));

const emptyToUndef = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.unknown(),
);
const optionalUrl = emptyToUndef.pipe(z.string().url().optional());
const optionalStr = emptyToUndef.pipe(z.string().min(1).optional());

export const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  APP_URL: z.string().url().default('http://localhost:3000'),
  API_URL: z.string().url().default('http://localhost:4000'),
  PORT_API: port.default(4000),
  PORT_WEB: port.default(3000),
  PORT_WORKER: port.default(4100),
  PORT_SANDBOX_ORCH: port.default(4200),

  DATABASE_URL: z.string().min(1),
  SHADOW_DATABASE_URL: optionalStr,

  REDIS_URL: z.string().min(1),
  REDIS_QUEUE_DB: positiveInt.default(1),
  REDIS_CACHE_DB: positiveInt.default(2),
  REDIS_SESSION_DB: positiveInt.default(3),

  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().default('eu-central-1'),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_FORCE_PATH_STYLE: bool.default(true),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: positiveInt.default(900),
  JWT_REFRESH_TTL: positiveInt.default(2_592_000),
  COOKIE_DOMAIN: z.string().default('localhost'),
  COOKIE_SECURE: bool.default(false),

  OPENAI_API_KEY: optionalStr,
  ANTHROPIC_API_KEY: optionalStr,
  MISTRAL_API_KEY: optionalStr,
  OLLAMA_HOST: optionalUrl,

  TAVILY_API_KEY: optionalStr,
  SERPER_API_KEY: optionalStr,

  SANDBOX_PROVIDER: z.enum(['docker', 'firecracker', 'noop']).default('docker'),
  SANDBOX_BASE_IMAGE: z.string().default('horizon-sandbox-base:latest'),
  SANDBOX_WORKSPACE_ROOT: z.string().default('/tmp/horizon'),
  WORKSPACE_ROOT: z.string().default('/tmp/horizon-workspaces'),
  SANDBOX_DEFAULT_TIMEOUT_MS: positiveInt.default(60_000),
  SANDBOX_DEFAULT_MEMORY_MB: positiveInt.default(1024),
  SANDBOX_DEFAULT_CPU: z.coerce.number().positive().default(1),
  DOCKER_HOST: optionalStr,

  OTEL_EXPORTER_OTLP_ENDPOINT: optionalUrl,
  OTEL_SERVICE_NAME: z.string().default('horizon-ai'),
  METRICS_ENABLED: bool.default(true),

  RATE_LIMIT_ANON_PER_MINUTE: positiveInt.default(30),
  RATE_LIMIT_USER_PER_MINUTE: positiveInt.default(120),
  RATE_LIMIT_PREMIUM_PER_MINUTE: positiveInt.default(600),
});

export type Config = z.infer<typeof ConfigSchema>;
