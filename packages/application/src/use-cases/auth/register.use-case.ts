import { User } from '@horizon/domain';
import type { UserDto } from '@horizon/shared-types';
import {
  type AppError,
  ConflictError,
  type Result,
  err,
  ok,
  toAppError,
} from '@horizon/shared-utils';
import { userToDto } from '../../mappers/user.mapper.js';
import type { EventBusPort } from '../../ports/event-bus.port.js';
import type { PasswordHasherPort } from '../../ports/password.port.js';
import type { UserRepositoryPort } from '../../ports/user.port.js';
import type { UseCase } from '../../use-case.js';

export interface RegisterInput {
  readonly email: string;
  readonly password: string;
  readonly displayName?: string;
}

export class RegisterUserUseCase implements UseCase<RegisterInput, UserDto> {
  constructor(
    private readonly users: UserRepositoryPort,
    private readonly hasher: PasswordHasherPort,
    private readonly eventBus: EventBusPort,
  ) {}

  async execute(input: RegisterInput): Promise<Result<UserDto, AppError>> {
    try {
      const existing = await this.users.findByEmail(input.email);
      if (existing) return err(new ConflictError('Email already registered'));

      const hash = await this.hasher.hash(input.password);
      const user = User.register({
        email: input.email,
        hashedPassword: hash,
        displayName: input.displayName ?? null,
      });
      await this.users.save(user);
      await this.eventBus.publish(user.pullEvents());
      return ok(userToDto(user));
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
