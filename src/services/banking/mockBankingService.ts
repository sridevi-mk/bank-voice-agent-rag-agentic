import {
  BankingService,
  BankingServiceError,
  BalanceResult,
  TransactionRecord,
  TransactionsResult,
  CardStatusResult,
  TransferInput,
  TransferResult,
  BlockCardInput,
  BlockCardResult,
} from './types.js';

const seedData = {
  accounts: [
    {
      id: 'acc-001',
      name: 'Primary Checking',
      balance: 2450.75,
      currency: 'USD',
    },
    {
      id: 'acc-002',
      name: 'Savings Account',
      balance: 5200.0,
      currency: 'USD',
    },
  ] as Array<{ id: string; name: string; balance: number; currency: string }>,
  cards: [
    {
      id: 'card-001',
      accountId: 'acc-001',
      status: 'active' as const,
      nickname: 'main card',
      last4: '1122',
    },
    {
      id: 'card-002',
      accountId: 'acc-001',
      status: 'blocked' as const,
      nickname: 'travel card',
      last4: '3344',
    },
  ],
  transactions: [
    {
      id: 'txn-001',
      accountId: 'acc-001',
      type: 'debit',
      amount: 25.0,
      currency: 'USD',
      counterparty: 'Coffee shop',
      notes: 'card_purchase',
      occurredAt: new Date(Date.now() - 10 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'txn-002',
      accountId: 'acc-001',
      type: 'credit',
      amount: 500.0,
      currency: 'USD',
      counterparty: 'Payroll',
      notes: 'salary',
      occurredAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    },
  ] as TransactionRecord[],
};

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

const safeToFixed = (value: number): number => Math.round(value * 100) / 100;

export class MockBankingService implements BankingService {
  private readonly data = {
    accounts: [...seedData.accounts],
    cards: [...seedData.cards],
    transactions: [...seedData.transactions],
  };

  async getBalance(input: { accountId: string }): Promise<BalanceResult> {
    const normalizedAccountId = input.accountId?.trim();
    if (!normalizedAccountId) {
      throw new BankingServiceError('INVALID_INPUT', 'Account id is required');
    }

    const account = this.data.accounts.find((item) => item.id === normalizedAccountId);
    if (!account) {
      throw new BankingServiceError('ACCOUNT_NOT_FOUND', 'Account not found');
    }

    return {
      accountId: account.id,
      accountName: account.name,
      available: account.balance,
      currency: account.currency,
      asOf: new Date().toISOString(),
    };
  }

  async getRecentTransactions(input: { accountId: string; days?: number; count?: number }): Promise<TransactionsResult> {
    const normalizedAccountId = input.accountId?.trim();
    if (!normalizedAccountId) {
      throw new BankingServiceError('INVALID_INPUT', 'Account id is required');
    }

    const account = this.data.accounts.find((item) => item.id === normalizedAccountId);
    if (!account) {
      throw new BankingServiceError('ACCOUNT_NOT_FOUND', 'Account not found');
    }

    let filtered = this.data.transactions.filter((item) => item.accountId === account.id);

    if (input.days) {
      const cutoff = Date.now() - input.days * 24 * 60 * 60 * 1000;
      filtered = filtered.filter((item) => new Date(item.occurredAt).getTime() >= cutoff);
    }

    const ordered = filtered.sort(
      (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
    );
    const limit = input.count ?? 5;

    return {
      accountId: normalizedAccountId,
      transactions: clone(ordered.slice(0, limit)),
    };
  }

  async getCardStatus(input: { cardId: string }): Promise<CardStatusResult> {
    const normalizedCardId = input.cardId?.trim();
    if (!normalizedCardId) {
      throw new BankingServiceError('INVALID_INPUT', 'Card id is required');
    }

    const card = this.data.cards.find((item) => item.id === normalizedCardId);
    if (!card) {
      throw new BankingServiceError('CARD_NOT_FOUND', 'Card not found');
    }

    return {
      cardId: card.id,
      status: card.status,
      nickname: card.nickname,
      last4: card.last4,
    };
  }

  async transferFunds(input: TransferInput): Promise<TransferResult> {
    const sourceAccountId = input.sourceAccountId?.trim();
    const beneficiary = input.beneficiary?.trim();
    const amount = safeToFixed(input.amount);
    const currency = input.currency?.trim()?.toUpperCase() ?? 'USD';

    if (!sourceAccountId || !beneficiary || Number.isNaN(amount) || amount <= 0) {
      throw new BankingServiceError('INVALID_INPUT', 'Invalid transfer request');
    }

    const account = this.data.accounts.find((item) => item.id === sourceAccountId);
    if (!account) {
      throw new BankingServiceError('ACCOUNT_NOT_FOUND', 'Source account not found');
    }

    if (account.currency.toUpperCase() !== currency) {
      throw new BankingServiceError('INVALID_INPUT', 'Currency does not match source account');
    }

    if (account.balance < amount) {
      throw new BankingServiceError('INSUFFICIENT_FUNDS', 'Insufficient funds for transfer');
    }

    account.balance = safeToFixed(account.balance - amount);

    const txId = `txn-${Date.now()}`;
    const transaction: TransactionRecord = {
      id: txId,
      accountId: sourceAccountId,
      type: 'debit',
      amount,
      currency,
      counterparty: beneficiary,
      notes: 'mock_transfer',
      occurredAt: new Date().toISOString(),
    };
    this.data.transactions.push(transaction);

    return {
      transactionId: txId,
      status: 'mock_completed',
      sourceAccountId,
      beneficiary,
      amount,
      currency,
    };
  }

  async blockCard(input: BlockCardInput): Promise<BlockCardResult> {
    const normalizedCardId = input.cardId?.trim();
    if (!normalizedCardId) {
      throw new BankingServiceError('INVALID_INPUT', 'Card id is required');
    }

    const card = this.data.cards.find((item) => item.id === normalizedCardId);
    if (!card) {
      throw new BankingServiceError('CARD_NOT_FOUND', 'Card not found');
    }

    card.status = 'blocked';

    return {
      cardId: card.id,
      status: card.status,
      nickname: card.nickname,
      last4: card.last4,
    };
  }
}

export const mockBankingService = new MockBankingService();
