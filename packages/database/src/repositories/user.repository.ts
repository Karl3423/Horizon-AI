import type { PrismaClient } from '../client.js';

export class UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  }

  create(data: {
    id: string;
    email: string;
    hashedPassword: string | null;
    displayName?: string | null;
    role?: 'user' | 'admin' | 'system';
  }) {
    return this.prisma.user.create({
      data: {
        id: data.id,
        email: data.email.toLowerCase(),
        hashedPassword: data.hashedPassword,
        displayName: data.displayName ?? null,
        role: data.role ?? 'user',
      },
    });
  }

  updateProfile(id: string, data: { displayName?: string | null }) {
    return this.prisma.user.update({
      where: { id },
      data,
    });
  }

  setPassword(id: string, hashedPassword: string) {
    return this.prisma.user.update({
      where: { id },
      data: { hashedPassword },
    });
  }

  deactivate(id: string) {
    return this.prisma.user.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
