import { PrismaClient } from '../prisma/generated/client/index.js';

export { PrismaClient };
export type { Prisma } from '../prisma/generated/client/index.js';

let cached: PrismaClient | null = null;

export interface CreateClientOptions {
  readonly databaseUrl?: string;
  readonly logQueries?: boolean;
}

export function createPrisma(opts: CreateClientOptions = {}): PrismaClient {
  return new PrismaClient({
    ...(opts.databaseUrl && {
      datasources: { db: { url: opts.databaseUrl } },
    }),
    log: opts.logQueries
      ? [{ emit: 'event', level: 'query' }, 'warn', 'error']
      : ['warn', 'error'],
  });
}

/**
 * Singleton accessor for app code. In tests, prefer `createPrisma()`.
 */
export function getPrisma(): PrismaClient {
  if (!cached) cached = createPrisma();
  return cached;
}

export async function disconnectPrisma(): Promise<void> {
  if (cached) {
    await cached.$disconnect();
    cached = null;
  }
}
