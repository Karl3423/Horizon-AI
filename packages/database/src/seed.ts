import { ulid } from 'ulid';
import { createPrisma, disconnectPrisma } from './client.js';

/**
 * Idempotent seed for local development.
 * Run via: `pnpm db:seed`
 */

async function main() {
  const prisma = createPrisma();
  console.info('Seeding database...');

  const adminEmail = 'admin@horizon.ai';
  const existing = await prisma.user.findUnique({ where: { email: adminEmail } });

  if (!existing) {
    await prisma.user.create({
      data: {
        id: `usr_${ulid()}`,
        email: adminEmail,
        hashedPassword: null,
        displayName: 'Horizon Admin',
        role: 'admin',
        emailVerified: true,
      },
    });
    console.info('Created admin user:', adminEmail);
  } else {
    console.info('Admin user already exists, skipping.');
  }

  await disconnectPrisma();
  console.info('Done.');
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
