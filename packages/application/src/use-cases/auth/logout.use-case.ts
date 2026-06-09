import { type AppError, type Result, err, ok, toAppError } from '@horizon/shared-utils';
import type { ClockPort } from '../../ports/clock.port.js';
import type { TokenServicePort } from '../../ports/token.port.js';
import type { UseCase } from '../../use-case.js';

export interface LogoutInput {
  readonly refreshToken?: string;
  readonly sessionId?: string;
}

export interface LogoutPersistencePort {
  revokeRefreshTokenByHash(hash: string, at: Date): Promise<void>;
  revokeSession(id: string, at: Date): Promise<void>;
}

export class LogoutUseCase implements UseCase<LogoutInput, { ok: true }> {
  constructor(
    private readonly tokens: TokenServicePort,
    private readonly clock: ClockPort,
    private readonly persistence: LogoutPersistencePort,
  ) {}

  async execute(input: LogoutInput): Promise<Result<{ ok: true }, AppError>> {
    try {
      const now = this.clock.now();
      if (input.refreshToken) {
        const hash = await this.tokens.hashRefresh(input.refreshToken);
        await this.persistence.revokeRefreshTokenByHash(hash, now);
      }
      if (input.sessionId) {
        await this.persistence.revokeSession(input.sessionId, now);
      }
      return ok({ ok: true });
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
