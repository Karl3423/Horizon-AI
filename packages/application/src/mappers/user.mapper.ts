import type { User } from '@horizon/domain';
import type { UserDto } from '@horizon/shared-types';

export function userToDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email.value,
    displayName: user.displayName,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}
