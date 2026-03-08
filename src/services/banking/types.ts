export type BankingErrorCode =
  | 'ACCOUNT_NOT_FOUND'
  | 'CARD_NOT_FOUND'
  | 'INSUFFICIENT_FUNDS'
  | 'INVALID_INPUT'
  | 'INTERNAL_ERROR';

export type AccountRecord = {
  id: string;
  name: string;
  balance: number;
  currency: string;
};

export type TransactionRecord = {
  id: string;
  accountId: string;
  type: 'debit' | 'credit';
  amount: number;
  currency: string;
  counterparty: string;
  notes: string;
  occurredAt: string;
};

export type CardRecord = {
  id: string;
  accountId: string;
  status: 'active' | 'blocked';
  nickname: string;
  last4: string;
};

export type BalanceResult = {
  accountId: string;
  accountName: string;
  available: number;
  currency: string;
  asOf: string;
};

export type TransactionsResult = {
  accountId: string;
  transactions: TransactionRecord[];
};

export type CardStatusResult = {
  cardId: string;
  status: CardRecord['status'];
  nickname: string;
  last4: string;
};

export type TransferInput = {
  sourceAccountId: string;
  beneficiary: string;
  amount: number;
  currency: string;
};

export type TransferResult = {
  transactionId: string;
  status: 'completed' | 'mock_completed';
  sourceAccountId: string;
  beneficiary: string;
  amount: number;
  currency: string;
};

export type BlockCardInput = {
  cardId: string;
};

export type BlockCardResult = {
  cardId: string;
  status: CardRecord['status'];
  nickname: string;
  last4: string;
};

export class BankingServiceError extends Error {
  public readonly code: BankingErrorCode;

  constructor(code: BankingErrorCode, message: string) {
    super(message);
    this.name = 'BankingServiceError';
    this.code = code;
  }
}

export interface BankingService {
  getBalance(input: { accountId: string }): Promise<BalanceResult>;
  getRecentTransactions(input: { accountId: string; days?: number; count?: number }): Promise<TransactionsResult>;
  getCardStatus(input: { cardId: string }): Promise<CardStatusResult>;
  transferFunds(input: TransferInput): Promise<TransferResult>;
  blockCard(input: BlockCardInput): Promise<BlockCardResult>;
}
