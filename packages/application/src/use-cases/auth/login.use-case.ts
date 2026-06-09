import type { AuthResponse } from '@horizon/shared-types';
import {
  type AppError,
  type Result,
  UnauthorizedError,
  err,
  newNanoId,
  newSessionId,
  ok,
  toAppError,
} from '@horizon/shared-utils';
import { hours } from '@horizon/shared-utils';
import { userToDto } from '../../mappers/user.mapper.js';
import type { ClockPort } from '../../ports/clock.port.js';
import type { PasswordHasherPort } from '../../ports/password.port.js';
import type { TokenServicePort } from '../../ports/token.port.js';
import type { UserRepositoryPort } from '../../ports/user.port.js';
import type { UseCase } from '../../use-case.js';

export interface LoginInput {
  readonly email: string;
  readonly password: string;
  readonly ipAddress?: string;
  readonly userAgent?: string;
}

export interface SessionPersistencePort {
  createSession(input: {
    id: string;
    userId: string;
    expiresAt: Date;
    ipAddress?: string | null;
    userAgent?: string | null;
  }): Promise<void>;

  createRefreshToken(input: {
    id: string;
    userId: string;
    tokenHash: string;
    family: string;
    expiresAt: Date;
  }): Promise<void>;
}

export class LoginUseCase implements UseCase<LoginInput, AuthResponse> {
  constructor(
    private readonly users: UserRepositoryPort,
    private readonly hasher: PasswordHasherPort,
    private readonly tokens: TokenServicePort,
    private readonly clock: ClockPort,
    private readonly persistence: SessionPersistencePort,
  ) {}

  async execute(input: LoginInput): Promise<Result<AuthResponse, AppError>> {
    try {
      const user = await this.users.findByEmail(input.email);
      if (!user || !user.hashedPassword || !user.isActive) {
        return err(new UnauthorizedError('Invalid credentials'));
      }
      const valid = await this.hasher.verify(input.password, user.hashedPassword);
      if (!valid) return err(new UnauthorizedError('Invalid credentials'));

      const sid = newSessionId();
      const sessionExpires = new Date(this.clock.nowMs() + hours(24 * 30));
      await this.persistence.createSession({
        id: sid,
        userId: user.id,
        expiresAt: sessionExpires,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      });

      const accessToken = await this.tokens.issueAccess({
        sub: user.id,
        role: user.role,
        sid,
      });
      const family = newNanoId(24);
      const refresh = await this.tokens.issueRefresh({ userId: user.id, family });
      await this.persistence.createRefreshToken({
        id: newNanoId(),
        userId: user.id,
        tokenHash: refresh.hash,
        family,
        expiresAt: refresh.expiresAt,
      });

      return ok({
        user: userToDto(user),
        tokens: {
          accessToken,
          refreshToken: refresh.token,
          expiresIn: 900,
        },
      });
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
