import type { TokenPair } from '@horizon/shared-types';
import {
  type AppError,
  type Result,
  UnauthorizedError,
  type UserId,
  err,
  newNanoId,
  newSessionId,
  ok,
  toAppError,
} from '@horizon/shared-utils';
import type { ClockPort } from '../../ports/clock.port.js';
import type { TokenServicePort } from '../../ports/token.port.js';
import type { UserRepositoryPort } from '../../ports/user.port.js';
import type { UseCase } from '../../use-case.js';

export interface RefreshInput {
  readonly refreshToken: string;
}

export interface RefreshPersistencePort {
  findActiveRefreshToken(
    tokenHash: string,
    now: Date,
  ): Promise<{
    id: string;
    userId: string;
    family: string;
  } | null>;
  revokeRefreshToken(id: string, at: Date): Promise<void>;
  revokeFamily(family: string, at: Date): Promise<void>;
  createRefreshToken(input: {
    id: string;
    userId: string;
    tokenHash: string;
    family: string;
    parentId: string;
    expiresAt: Date;
  }): Promise<void>;
  createSession(input: {
    id: string;
    userId: string;
    expiresAt: Date;
  }): Promise<void>;
}

/**
 * Refresh-token rotation: each use creates a new token & invalidates the previous.
 * If a revoked token is presented, the entire family is revoked (token theft).
 */
export class RefreshTokenUseCase implements UseCase<RefreshInput, TokenPair> {
  constructor(
    private readonly users: UserRepositoryPort,
    private readonly tokens: TokenServicePort,
    private readonly clock: ClockPort,
    private readonly persistence: RefreshPersistencePort,
  ) {}

  async execute(input: RefreshInput): Promise<Result<TokenPair, AppError>> {
    try {
      const hash = await this.tokens.hashRefresh(input.refreshToken);
      const now = this.clock.now();
      const record = await this.persistence.findActiveRefreshToken(hash, now);
      if (!record) return err(new UnauthorizedError('Invalid refresh token'));

      const user = await this.users.findById(record.userId as UserId);
      if (!user || !user.isActive) {
        await this.persistence.revokeFamily(record.family, now);
        return err(new UnauthorizedError('User no longer active'));
      }

      await this.persistence.revokeRefreshToken(record.id, now);
      const newRefresh = await this.tokens.issueRefresh({
        userId: user.id,
        family: record.family,
      });
      const newRefreshId = newNanoId();
      await this.persistence.createRefreshToken({
        id: newRefreshId,
        userId: user.id,
        tokenHash: newRefresh.hash,
        family: record.family,
        parentId: record.id,
        expiresAt: newRefresh.expiresAt,
      });

      const sid = newSessionId();
      await this.persistence.createSession({
        id: sid,
        userId: user.id,
        expiresAt: new Date(this.clock.nowMs() + 30 * 24 * 3600_000),
      });
      const accessToken = await this.tokens.issueAccess({
        sub: user.id,
        role: user.role,
        sid,
      });

      return ok({
        accessToken,
        refreshToken: newRefresh.token,
        expiresIn: 900,
      });
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
