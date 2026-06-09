import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { type Config, ConfigSchema } from './schema.js';

let cached: Config | null = null;

export interface LoadOptions {
  readonly path?: string;
  readonly override?: boolean;
  readonly source?: NodeJS.ProcessEnv;
}

/**
 * Walk up from the current working directory to locate the nearest `.env`.
 * In the Turborepo setup tasks run with cwd set to the individual package
 * directory (e.g. `apps/api`), which does not contain a `.env`. The monorepo
 * root `.env` therefore has to be discovered explicitly.
 */
function findEnvFile(): string | undefined {
  let dir = process.cwd();
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const candidate = resolve(dir, '.env');
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

export function loadConfig(opts: LoadOptions = {}): Config {
  if (cached && !opts.override) return cached;
  const envPath = opts.path ?? findEnvFile();
  if (envPath) loadDotenv({ path: envPath, override: false });
  else loadDotenv({ override: false });

  const source = opts.source ?? process.env;
  const parsed = ConfigSchema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.errors.map(
      (e) => `  • ${e.path.join('.') || '(root)'}: ${e.message}`,
    );
    throw new Error(
      `Invalid environment configuration:\n${lines.join('\n')}\n\nCheck your .env file or environment variables.`,
    );
  }
  cached = parsed.data;
  return cached;
}

export function resetConfig(): void {
  cached = null;
}
