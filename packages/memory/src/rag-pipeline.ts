import type { AIRouter } from '@horizon/ai-router';
import type { MemoryRepositoryPort, MemorySearchResult } from '@horizon/application';
import type { MemoryType } from '@horizon/domain';
import type { UserId } from '@horizon/shared-utils';
import { rerank } from './reranker.js';

export interface RagQuery {
  readonly userId: UserId;
  readonly query: string;
  readonly types?: readonly MemoryType[];
  readonly limit?: number;
  readonly maxDistance?: number;
}

export interface RagHit {
  readonly id: string;
  readonly content: string;
  readonly score: number;
  readonly type: MemoryType;
}

/**
 * Retrieval Augmented Generation pipeline:
 *  1. embed query (via AI router)
 *  2. ANN search in pgvector
 *  3. lexical rerank
 */
export class RagPipeline {
  constructor(
    private readonly memory: MemoryRepositoryPort,
    private readonly aiRouter: AIRouter,
  ) {}

  async retrieve(input: RagQuery): Promise<RagHit[]> {
    const embeddings = await this.aiRouter.embed({ policy: 'embedding' }, { input: [input.query] });
    const queryVec = embeddings[0];
    if (!queryVec) return [];

    const results: MemorySearchResult[] = await this.memory.search({
      userId: input.userId,
      embedding: queryVec,
      ...(input.types && { types: input.types }),
      ...(input.limit && { limit: input.limit }),
      ...(input.maxDistance && { maxDistance: input.maxDistance }),
    });

    const hits = results.map((r) => ({
      id: r.memory.id,
      content: r.memory.content,
      text: r.memory.content,
      score: 1 - r.score, // convert cosine distance → similarity
      type: r.memory.type,
    }));
    return rerank(input.query, hits).map(({ text: _text, ...hit }) => hit);
  }
}
