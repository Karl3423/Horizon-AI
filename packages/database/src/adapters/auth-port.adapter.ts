import type {
  LogoutPersistencePort,
  RefreshPersistencePort,
  SessionPersistencePort,
} from '@horizon/application';
import type { PrismaClient } from '../client.js';

/**
 * Bridges the persistence helpers expected by the auth use cases
 * onto the Prisma session/refresh tables.
 */
export class AuthPortAdapter
  implements SessionPersistencePort, RefreshPersistencePort, LogoutPersistencePort
{
  constructor(private readonly prisma: PrismaClient) {}

  async createSession(input: {
    id: string;
    userId: string;
    expiresAt: Date;
    ipAddress?: string | null;
    userAgent?: string | null;
  }): Promise<void> {
    await this.prisma.session.create({
      data: {
        id: input.id,
        userId: input.userId,
        expiresAt: input.expiresAt,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  }

  async createRefreshToken(input: {
    id: string;
    userId: string;
    tokenHash: string;
    family: string;
    expiresAt: Date;
    parentId?: string;
  }): Promise<void> {
    await this.prisma.refreshToken.create({
      data: {
        id: input.id,
        userId: input.userId,
        tokenHash: input.tokenHash,
        family: input.family,
        parentId: input.parentId ?? null,
        expiresAt: input.expiresAt,
      },
    });
  }

  async findActiveRefreshToken(
    tokenHash: string,
    now: Date,
  ): Promise<{ id: string; userId: string; family: string } | null> {
    const row = await this.prisma.refreshToken.findFirst({
      where: { tokenHash, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true, userId: true, family: true },
    });
    return row ?? null;
  }

  async revokeRefreshToken(id: string, at: Date): Promise<void> {
    await this.prisma.refreshToken.update({ where: { id }, data: { revokedAt: at } });
  }

  async revokeFamily(family: string, at: Date): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { family, revokedAt: null },
      data: { revokedAt: at },
    });
  }

  async revokeRefreshTokenByHash(hash: string, at: Date): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hash, revokedAt: null },
      data: { revokedAt: at },
    });
  }

  async revokeSession(id: string, at: Date): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: at },
    });
  }
}
