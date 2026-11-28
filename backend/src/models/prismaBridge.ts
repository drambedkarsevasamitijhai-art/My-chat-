import { env } from '../config/env.ts';

/**
 * Prisma PostgreSQL Bridge
 *
 * When DATABASE_URL is configured (e.g., via docker-compose.yml or production
 * PostgreSQL), loads PrismaClient generated from prisma/schema.prisma.
 * Without DATABASE_URL, the backend runs cleanly on the persisted relational
 * ServerStore in models/store.ts without blocking Preview startup.
 */
export const databaseMode = env.databaseUrl ? 'postgresql' : 'embedded-file-store';

interface PrismaLikeClient {
  $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
  $disconnect: () => Promise<void>;
}

export async function checkDatabaseHealth(): Promise<{
  mode: string;
  healthy: boolean;
}> {
  if (!env.databaseUrl) {
    return { mode: 'embedded-file-store', healthy: true };
  }
  try {
    const mod = (await import('@prisma/client')) as unknown as {
      PrismaClient?: new () => PrismaLikeClient;
      default?: { PrismaClient?: new () => PrismaLikeClient };
    };
    const PrismaClientCtor = mod.PrismaClient || mod.default?.PrismaClient;
    if (!PrismaClientCtor) {
      return { mode: 'postgresql', healthy: false };
    }
    const prisma = new PrismaClientCtor();
    await prisma.$queryRaw`SELECT 1`;
    await prisma.$disconnect();
    return { mode: 'postgresql', healthy: true };
  } catch {
    return { mode: 'postgresql', healthy: false };
  }
}
