import type { User } from '@horizon/domain';
import type { UserId } from '@horizon/shared-utils';

export interface UserRepositoryPort {
  findById(id: UserId): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  save(user: User): Promise<void>;
  delete(id: UserId): Promise<void>;
}
