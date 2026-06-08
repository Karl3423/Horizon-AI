import type { PrismaClient } from '../client.js';

export class SessionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: {
    id: string;
    userId: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    expiresAt: Date;
  }) {
    return this.prisma.session.create({
      data: {
        id: data.id,
        userId: data.userId,
        ipAddress: data.ipAddress ?? null,
        userAgent: data.userAgent ?? null,
        expiresAt: data.expiresAt,
      },
    });
  }

  findActive(id: string, now: Date) {
    return this.prisma.session.findFirst({
      where: { id, revokedAt: null, expiresAt: { gt: now } },
    });
  }

  touch(id: string, at: Date) {
    return this.prisma.session.update({
      where: { id },
      data: { lastSeenAt: at },
    });
  }

  revoke(id: string, at: Date) {
    return this.prisma.session.update({
      where: { id },
      data: { revokedAt: at },
    });
  }

  revokeAllForUser(userId: string, at: Date) {
    return this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: at },
    });
  }
}

export class RefreshTokenRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: {
    id: string;
    userId: string;
    tokenHash: string;
    family: string;
    parentId?: string | null;
    expiresAt: Date;
    ipAddress?: string | null;
    userAgent?: string | null;
  }) {
    return this.prisma.refreshToken.create({
      data: {
        id: data.id,
        userId: data.userId,
        tokenHash: data.tokenHash,
        family: data.family,
        parentId: data.parentId ?? null,
        expiresAt: data.expiresAt,
        ipAddress: data.ipAddress ?? null,
        userAgent: data.userAgent ?? null,
      },
    });
  }

  findActiveByHash(tokenHash: string, now: Date) {
    return this.prisma.refreshToken.findFirst({
      where: { tokenHash, revokedAt: null, expiresAt: { gt: now } },
    });
  }

  revoke(id: string, at: Date) {
    return this.prisma.refreshToken.update({
      where: { id },
      data: { revokedAt: at },
    });
  }

  revokeFamily(family: string, at: Date) {
    return this.prisma.refreshToken.updateMany({
      where: { family, revokedAt: null },
      data: { revokedAt: at },
    });
  }
}
