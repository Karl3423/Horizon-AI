import type { PrismaClient } from '../prisma/generated/client/index.js';

/**
 * Helpers for working with the pgvector `embedding` column on `memories`.
 * Prisma does not natively understand `vector(N)`, so we use $queryRaw.
 */

export interface MemoryRecord {
  readonly id: string;
  readonly userId: string;
  readonly type: string;
  readonly content: string;
  readonly metadata: Record<string, unknown> | null;
  readonly distance: number;
  readonly createdAt: Date;
}

export function toVectorLiteral(values: readonly number[]): string {
  return `[${values.join(',')}]`;
}

export async function upsertMemoryEmbedding(
  prisma: PrismaClient,
  id: string,
  embedding: readonly number[],
): Promise<void> {
  const literal = toVectorLiteral(embedding);
  await prisma.$executeRawUnsafe(
    `UPDATE "memories" SET "embedding" = $1::vector WHERE "id" = $2`,
    literal,
    id,
  );
}

export async function searchMemories(
  prisma: PrismaClient,
  params: {
    userId: string;
    queryEmbedding: readonly number[];
    types?: readonly string[];
    limit?: number;
    maxDistance?: number;
  },
): Promise<MemoryRecord[]> {
  const literal = toVectorLiteral(params.queryEmbedding);
  const limit = params.limit ?? 10;
  const types = params.types && params.types.length > 0 ? params.types : null;
  const maxDistance = params.maxDistance ?? 0.5;

  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      userId: string;
      type: string;
      content: string;
      metadata: Record<string, unknown> | null;
      distance: number;
      createdAt: Date;
    }>
  >(
    `SELECT "id", "userId", "type", "content", "metadata",
            ("embedding" <=> $1::vector) AS "distance", "createdAt"
       FROM "memories"
      WHERE "userId" = $2
        AND "embedding" IS NOT NULL
        ${types ? `AND "type"::text = ANY($3::text[])` : ''}
        AND ("embedding" <=> $1::vector) <= $${types ? 4 : 3}
      ORDER BY "embedding" <=> $1::vector
      LIMIT $${types ? 5 : 4}`,
    literal,
    params.userId,
    ...(types ? [types, maxDistance, limit] : [maxDistance, limit]),
  );

  return rows;
}
