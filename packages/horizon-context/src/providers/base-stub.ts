import type { ContextItem, ContextQuery, HorizonContextProvider } from '../provider.js';

/**
 * Base stub implementation for MiniApp providers. Concrete providers
 * should replace `fetch()` with their actual implementation once the
 * MiniApp's API is ready.
 */
export abstract class StubProvider implements HorizonContextProvider {
  abstract readonly id: string;
  abstract readonly displayName: string;
  abstract readonly description: string;
  abstract readonly capabilities: readonly string[];

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async fetch(_query: ContextQuery): Promise<ContextItem[]> {
    return [];
  }

  async healthCheck(): Promise<{ ok: boolean }> {
    return { ok: true };
  }
}
