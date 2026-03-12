import {
  BankingService,
  BankingServiceError,
  BalanceResult,
  TransactionsResult,
  CardStatusResult,
  TransferInput,
  TransferResult,
  BlockCardInput,
  BlockCardResult,
  CardRecord,
  TransactionRecord,
} from './types.js';
import { prisma } from './dbClient.js';

const safeToFixed = (value: number): number => Math.round(value * 100) / 100;

const normalizeCurrency = (value: string | undefined): string => (value || 'USD').trim().toUpperCase();

const mapCurrency = (value: string): string =>
  ['USD', 'EUR', 'GBP'].includes(value.toUpperCase()) ? value.toUpperCase() : 'USD';

const toTxType = (value: string): 'debit' | 'credit' => (value === 'CREDIT' ? 'credit' : 'debit');

const mapCardStatus = (value: string): CardRecord['status'] => (value === 'blocked' ? 'blocked' : 'active');

const normalizeAccountLookupCandidates = (value: string): string[] => {
  const raw = value.trim();
  const compact = raw.replace(/\s+/g, '');
  const normalized = compact.toLowerCase();
  if (!normalized) {
    return [];
  }

  const candidates = new Set<string>();
  candidates.add(compact);
  candidates.add(compact.toUpperCase());
  candidates.add(normalized);

  if (/^acc-?\d+$/.test(normalized)) {
    const stripped = normalized.replace(/^acc-?/, '');
    candidates.add(stripped);
    candidates.add(stripped.toUpperCase());
  } else if (/^\d+$/.test(normalized)) {
    candidates.add(`acc-${normalized}`);
    candidates.add(`acc-${normalized.toUpperCase()}`);
  }

  return Array.from(candidates).filter((candidate) => candidate.length > 0);
};

const findAccountByLegacyAwareId = async (
  candidates: string[],
): Promise<Awaited<ReturnType<typeof prisma.bankAccount.findUnique>>> => {
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }

    const account = await prisma.bankAccount.findUnique({
      where: { id: candidate },
    });

    if (account) {
      return account;
    }
  }

  return null;
};

export class DbBankingService implements BankingService {
  async getBalance(input: { accountId: string }): Promise<BalanceResult> {
    const normalizedAccountId = input.accountId?.trim();
    if (!normalizedAccountId) {
      throw new BankingServiceError('INVALID_INPUT', 'Account id is required');
    }

    const candidates = normalizeAccountLookupCandidates(normalizedAccountId);
    const account = await findAccountByLegacyAwareId(candidates);

    if (!account) {
      throw new BankingServiceError('ACCOUNT_NOT_FOUND', 'Account id not found');
    }

    return {
      accountId: account.id,
      accountName: account.name,
      available: safeToFixed(account.balance),
      currency: account.currency,
      asOf: new Date().toISOString(),
    };
  }

  async getRecentTransactions(input: { accountId: string; days?: number; count?: number }): Promise<TransactionsResult> {
    const normalizedAccountId = input.accountId?.trim();
    if (!normalizedAccountId) {
      throw new BankingServiceError('INVALID_INPUT', 'Account id is required');
    }

    const candidates = normalizeAccountLookupCandidates(normalizedAccountId);
    const account = await findAccountByLegacyAwareId(candidates);
    if (!account) {
      throw new BankingServiceError('ACCOUNT_NOT_FOUND', 'Account not found');
    }

    const count = input.count ?? 5;
    const take = Math.max(Math.min(count, 50), 1);
    const days = input.days && input.days > 0 ? input.days : undefined;

    const transactions = await prisma.bankTransaction.findMany({
      where: {
        accountId: account.id,
        ...(days
          ? {
              occurredAt: {
                gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000),
              },
            }
          : {}),
      },
      orderBy: { occurredAt: 'desc' },
      take,
    });

    const mapped: TransactionRecord[] = transactions.map((transaction) => ({
      id: transaction.id,
      accountId: transaction.accountId,
      type: toTxType(transaction.type),
      amount: safeToFixed(transaction.amount),
      currency: transaction.currency,
      counterparty: transaction.counterparty,
      notes: transaction.notes,
      occurredAt: transaction.occurredAt.toISOString(),
    }));

    return {
      accountId: account.id,
      transactions: mapped,
    };
  }

  async getCardStatus(input: { cardId: string }): Promise<CardStatusResult> {
    const normalizedCardId = input.cardId?.trim();
    if (!normalizedCardId) {
      throw new BankingServiceError('INVALID_INPUT', 'Card id is required');
    }

    const card = await prisma.bankCard.findUnique({
      where: { id: normalizedCardId },
    });
    if (!card) {
      throw new BankingServiceError('CARD_NOT_FOUND', 'Card not found');
    }

    return {
      cardId: card.id,
      status: mapCardStatus(card.status),
      nickname: card.nickname,
      last4: card.last4,
    };
  }

  async transferFunds(input: TransferInput): Promise<TransferResult> {
    const sourceAccountId = input.sourceAccountId?.trim();
    const beneficiary = input.beneficiary?.trim();
    const requestedCurrency = normalizeCurrency(input.currency);
    const amount = safeToFixed(input.amount ?? 0);

    if (!sourceAccountId || !beneficiary || Number.isNaN(amount) || amount <= 0) {
      throw new BankingServiceError('INVALID_INPUT', 'Invalid transfer request');
    }

    const normalizedCurrency = mapCurrency(requestedCurrency);
    const transaction = await prisma.$transaction(async (client) => {
      const candidates = normalizeAccountLookupCandidates(sourceAccountId);
      let account = null;
      for (const candidate of candidates) {
        account = await client.bankAccount.findUnique({
          where: { id: candidate },
        });
        if (account) {
          break;
        }
      }

      if (!account) {
        throw new BankingServiceError('ACCOUNT_NOT_FOUND', 'Source account not found');
      }

      if (account.currency !== normalizedCurrency) {
        throw new BankingServiceError('INVALID_INPUT', 'Currency does not match source account');
      }

      if (account.balance < amount) {
        throw new BankingServiceError('INSUFFICIENT_FUNDS', 'Insufficient funds for transfer');
      }

      await client.bankAccount.update({
        where: { id: account.id },
        data: { balance: { decrement: amount } },
      });

      return client.bankTransaction.create({
      data: {
        accountId: account.id,
        type: 'DEBIT',
        amount,
        currency: normalizedCurrency,
        counterparty: beneficiary,
        notes: 'db_transfer',
        status: 'completed',
      },
    });
    });

    return {
      transactionId: transaction.id,
      status: 'completed',
      sourceAccountId,
      beneficiary,
      amount,
      currency: normalizedCurrency,
    };
  }

  async blockCard(input: BlockCardInput): Promise<BlockCardResult> {
    const normalizedCardId = input.cardId?.trim();
    if (!normalizedCardId) {
      throw new BankingServiceError('INVALID_INPUT', 'Card id is required');
    }

    const card = await prisma.bankCard.findUnique({
      where: { id: normalizedCardId },
    });
    if (!card) {
      throw new BankingServiceError('CARD_NOT_FOUND', 'Card not found');
    }

    const updated = await prisma.bankCard.update({
      where: { id: normalizedCardId },
      data: { status: 'blocked' },
    });

    return {
      cardId: updated.id,
      status: mapCardStatus(updated.status),
      nickname: updated.nickname,
      last4: updated.last4,
    };
  }
}

export const dbBankingService = new DbBankingService();
