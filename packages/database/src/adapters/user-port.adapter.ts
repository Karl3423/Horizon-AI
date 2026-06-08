import type { UserRepositoryPort } from '@horizon/application';
import { User } from '@horizon/domain';
import { Email } from '@horizon/domain';
import type { UserId } from '@horizon/shared-utils';
import type { PrismaClient } from '../client.js';

type Role = 'user' | 'admin' | 'system';

export class UserPortAdapter implements UserRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: UserId): Promise<User | null> {
    const row = await this.prisma.user.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    return row ? toDomain(row) : null;
  }

  async save(user: User): Promise<void> {
    const data = {
      email: user.email.value,
      hashedPassword: user.hashedPassword,
      displayName: user.displayName,
      role: user.role as Role,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
    };
    await this.prisma.user.upsert({
      where: { id: user.id },
      create: { id: user.id, ...data, createdAt: user.createdAt },
      update: data,
    });
  }

  async delete(id: UserId): Promise<void> {
    await this.prisma.user.delete({ where: { id } });
  }
}

function toDomain(row: {
  id: string;
  email: string;
  hashedPassword: string | null;
  displayName: string | null;
  role: string;
  isActive: boolean;
  emailVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}): User {
  return User.restore(row.id as UserId, {
    email: Email.create(row.email),
    hashedPassword: row.hashedPassword,
    displayName: row.displayName,
    role: row.role as Role,
    isActive: row.isActive,
    emailVerified: row.emailVerified,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}
