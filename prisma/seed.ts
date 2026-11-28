import { hashPassword } from '../backend/src/utils/password.ts';

/**
 * PostgreSQL Seed Script (Prisma ORM)
 * Run after applying Prisma migrations against PostgreSQL:
 *   npx prisma migrate deploy && npm run prisma:seed
 */
async function main() {
  const mod = (await import('@prisma/client')) as unknown as {
    PrismaClient?: new () => Record<string, any>;
    default?: { PrismaClient?: new () => Record<string, any> };
  };
  const PrismaClientCtor = mod.PrismaClient || mod.default?.PrismaClient;
  if (!PrismaClientCtor) {
    throw new Error(
      'PrismaClient has not been generated yet. Run Prisma client generation against your PostgreSQL schema first.'
    );
  }

  const prisma = new PrismaClientCtor();
  try {
    const demoHash = await hashPassword('VerveDemo@2026');
    const recoveryHash = await hashPassword('VC-DEMO-2026-REC1');

    const ananya = await prisma.user.upsert({
      where: { chatIdLower: 'ananya_m' },
      update: {},
      create: {
        fullName: 'Ananya Mehta',
        mobileNumber: '+91 98201 44120',
        normalizedMobile: '+919820144120',
        chatId: 'ananya_m',
        chatIdLower: 'ananya_m',
        passwordHash: demoHash,
        recoveryCodeHash: recoveryHash,
        avatarUrl: '/src/assets/images/avatar_ananya_1795852303571.jpg',
        about: 'Product designer · Coffee & quiet sketches',
        privateSettings: { create: {} },
      },
    });

    const kabir = await prisma.user.upsert({
      where: { chatIdLower: 'kabir_s' },
      update: {},
      create: {
        fullName: 'Kabir Sharma',
        mobileNumber: '+91 98202 55231',
        normalizedMobile: '+919820255231',
        chatId: 'kabir_s',
        chatIdLower: 'kabir_s',
        passwordHash: demoHash,
        recoveryCodeHash: recoveryHash,
        avatarUrl: '/src/assets/images/avatar_kabir_1795852304049.jpg',
        about: 'Systems engineer · Weekend cyclist',
        privateSettings: { create: {} },
      },
    });

    const [userAId, userBId] = [ananya.id, kabir.id].sort();
    await prisma.friendship.upsert({
      where: { userAId_userBId: { userAId, userBId } },
      update: {},
      create: { userAId, userBId },
    });

    console.log('Seeded PostgreSQL users:', ananya.chatId, kabir.chatId);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
