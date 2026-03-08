import { PrismaClient } from '@prisma/client';
import { isAbsolute, resolve } from 'node:path';
import { seedDemoData } from '../src/data/demoData.js';

const normalizeDatabaseUrl = () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || !databaseUrl.startsWith('file:')) {
    return;
  }

  const filePath = databaseUrl.slice('file:'.length);
  if (!filePath) {
    return;
  }

  if (!isAbsolute(filePath) && !filePath.startsWith('/')) {
    process.env.DATABASE_URL = `file:${resolve(process.cwd(), filePath)}`;
  }
};

normalizeDatabaseUrl();

const prisma = new PrismaClient();

seedDemoData(prisma)
  .then(async () => {
    await prisma.$disconnect();
    console.log('Database seeded.');
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
