import { PrismaClient } from '@prisma/client';

import { appConfig } from '../../config/env.js';

process.env.DATABASE_URL = appConfig.DATABASE_URL;

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: appConfig.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error', 'warn'],
  });

if (appConfig.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
