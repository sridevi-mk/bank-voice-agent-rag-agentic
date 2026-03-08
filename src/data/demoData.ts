import { Prisma, PrismaClient } from '@prisma/client';

type DemoDataReadWriteClient = PrismaClient | Prisma.TransactionClient;

const ensureSqliteSchema = async (prisma: DemoDataReadWriteClient): Promise<void> => {
  await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON');
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "BankAccount" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "name" TEXT NOT NULL,
      "balance" REAL NOT NULL DEFAULT 0,
      "currency" TEXT NOT NULL DEFAULT 'USD',
      "isActive" INTEGER NOT NULL DEFAULT 1,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "BankCard" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "accountId" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'active',
      "nickname" TEXT NOT NULL,
      "last4" TEXT NOT NULL,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "BankCard_accountId_fkey" FOREIGN KEY ("accountId")
        REFERENCES "BankAccount" ("id") ON DELETE CASCADE
    )
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "BankTransaction" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "accountId" TEXT NOT NULL,
      "type" TEXT NOT NULL,
      "amount" REAL NOT NULL,
      "currency" TEXT NOT NULL,
      "counterparty" TEXT NOT NULL,
      "notes" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'completed',
      "occurredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "BankTransaction_accountId_fkey" FOREIGN KEY ("accountId")
        REFERENCES "BankAccount" ("id") ON DELETE CASCADE
    )
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "ChatTurn" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "sessionId" TEXT NOT NULL,
      "intent" TEXT NOT NULL,
      "transcript" TEXT NOT NULL,
      "reply" TEXT NOT NULL,
      "role" TEXT NOT NULL,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "BankTransaction_accountId_occurredAt_idx"
    ON "BankTransaction" ("accountId", "occurredAt")
  `);
};

const getNow = (): Date => new Date();

export const seedDemoData = async (prisma: DemoDataReadWriteClient): Promise<void> => {
  await ensureSqliteSchema(prisma);

  const accOne = await prisma.bankAccount.upsert({
    where: { id: 'acc-001' },
    create: {
      id: 'acc-001',
      name: 'Primary Checking',
      balance: 2450.75,
      currency: 'USD',
      isActive: true,
    },
    update: {
      name: 'Primary Checking',
      balance: 2450.75,
      currency: 'USD',
      isActive: true,
    },
  });

  const accTwo = await prisma.bankAccount.upsert({
    where: { id: 'acc-002' },
    create: {
      id: 'acc-002',
      name: 'Savings Account',
      balance: 5200,
      currency: 'USD',
      isActive: true,
    },
    update: {
      name: 'Savings Account',
      balance: 5200,
      currency: 'USD',
      isActive: true,
    },
  });

  await prisma.bankCard.upsert({
    where: { id: 'card-001' },
    create: {
      id: 'card-001',
      accountId: accOne.id,
      status: 'active',
      nickname: 'main card',
      last4: '1122',
    },
    update: {
      status: 'active',
      accountId: accOne.id,
      nickname: 'main card',
      last4: '1122',
    },
  });

  await prisma.bankCard.upsert({
    where: { id: 'card-002' },
    create: {
      id: 'card-002',
      accountId: accOne.id,
      status: 'blocked',
      nickname: 'travel card',
      last4: '3344',
    },
    update: {
      status: 'blocked',
      accountId: accOne.id,
      nickname: 'travel card',
      last4: '3344',
    },
  });

  await prisma.bankTransaction.upsert({
    where: { id: 'txn-001' },
    create: {
      id: 'txn-001',
      accountId: accOne.id,
      type: 'DEBIT',
      amount: 25.0,
      currency: 'USD',
      counterparty: 'Coffee shop',
      notes: 'card_purchase',
      status: 'completed',
      occurredAt: new Date(getNow().getTime() - 10 * 60 * 60 * 1000),
    },
    update: {
      accountId: accOne.id,
      type: 'DEBIT',
      amount: 25.0,
      currency: 'USD',
      counterparty: 'Coffee shop',
      notes: 'card_purchase',
      status: 'completed',
      occurredAt: new Date(getNow().getTime() - 10 * 60 * 60 * 1000),
    },
  });

  await prisma.bankTransaction.upsert({
    where: { id: 'txn-002' },
    create: {
      id: 'txn-002',
      accountId: accOne.id,
      type: 'CREDIT',
      amount: 500.0,
      currency: 'USD',
      counterparty: 'Payroll',
      notes: 'salary',
      status: 'completed',
      occurredAt: new Date(getNow().getTime() - 2 * 24 * 60 * 60 * 1000),
    },
    update: {
      accountId: accOne.id,
      type: 'CREDIT',
      amount: 500.0,
      currency: 'USD',
      counterparty: 'Payroll',
      notes: 'salary',
      status: 'completed',
      occurredAt: new Date(getNow().getTime() - 2 * 24 * 60 * 60 * 1000),
    },
  });

  await prisma.bankTransaction.upsert({
    where: { id: 'txn-003' },
    create: {
      id: 'txn-003',
      accountId: accTwo.id,
      type: 'CREDIT',
      amount: 1200.0,
      currency: 'USD',
      counterparty: 'Interest payout',
      notes: 'interest',
      status: 'completed',
      occurredAt: new Date(getNow().getTime() - 5 * 24 * 60 * 60 * 1000),
    },
    update: {
      accountId: accTwo.id,
      type: 'CREDIT',
      amount: 1200.0,
      currency: 'USD',
      counterparty: 'Interest payout',
      notes: 'interest',
      status: 'completed',
      occurredAt: new Date(getNow().getTime() - 5 * 24 * 60 * 60 * 1000),
    },
  });
};

export const resetDemoData = async (prisma: PrismaClient): Promise<void> => {
  await prisma.$transaction(async (transactionalClient: Prisma.TransactionClient) => {
    await transactionalClient.chatTurn.deleteMany();
    await transactionalClient.bankTransaction.deleteMany();
    await transactionalClient.bankCard.deleteMany();
    await transactionalClient.bankAccount.deleteMany();

    await seedDemoData(transactionalClient);
  });
};
