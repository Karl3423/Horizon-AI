import { describe, it, expect } from 'vitest';

/**
 * Integration tests using Testcontainers require Docker. They are gated
 * by HORIZON_INTEGRATION=1 so the default test run remains fast and
 * Docker-free.
 */
const enabled = process.env.HORIZON_INTEGRATION === '1';

describe.skipIf(!enabled)('database integration', () => {
  it('connects to a fresh Postgres + pgvector container', async () => {
    const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
    const container = await new PostgreSqlContainer('pgvector/pgvector:pg16')
      .withDatabase('horizon')
      .withUsername('horizon')
      .withPassword('horizon')
      .start();
    try {
      expect(container.getConnectionUri()).toMatch(/^postgresql:\/\//);
    } finally {
      await container.stop();
    }
  }, 120_000);
});
