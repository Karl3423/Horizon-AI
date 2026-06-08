import { config as loadDotenv } from 'dotenv';
import { ConfigSchema, type Config } from './schema.js';

let cached: Config | null = null;

export interface LoadOptions {
  readonly path?: string;
  readonly override?: boolean;
  readonly source?: NodeJS.ProcessEnv;
}

export function loadConfig(opts: LoadOptions = {}): Config {
  if (cached && !opts.override) return cached;
  if (opts.path) loadDotenv({ path: opts.path, override: false });
  else loadDotenv({ override: false });

  const source = opts.source ?? process.env;
  const parsed = ConfigSchema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.errors.map(
      (e) => `  • ${e.path.join('.') || '(root)'}: ${e.message}`,
    );
    throw new Error(
      `Invalid environment configuration:\n${lines.join('\n')}\n\n` +
        `Check your .env file or environment variables.`,
    );
  }
  cached = parsed.data;
  return cached;
}

export function resetConfig(): void {
  cached = null;
}
