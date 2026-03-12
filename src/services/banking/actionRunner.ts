import { bankingService } from './index.js';
import { appConfig } from '../../config/env.js';
import { withTimeout } from '../../utils/withTimeout.js';

export type BalanceActionInput = {
  accountId: string;
};

export type TransactionsActionInput = {
  accountId: string;
  days?: number;
  count?: number;
};

export type CardStatusActionInput = {
  cardId: string;
};

export type TransferActionInput = {
  sourceAccountId: string;
  beneficiary: string;
  amount: number;
  currency: string;
};

export type BlockCardActionInput = {
  cardId: string;
};

export const executeBalanceLookup = async (input: BalanceActionInput) => {
  return withTimeout(() => bankingService.getBalance(input), {
    timeoutMs: appConfig.BANKING_SERVICE_TIMEOUT_MS,
    operation: 'get_balance',
  });
};

export const executeTransactionLookup = async (input: TransactionsActionInput) => {
  return withTimeout(() => bankingService.getRecentTransactions(input), {
    timeoutMs: appConfig.BANKING_SERVICE_TIMEOUT_MS,
    operation: 'get_recent_transactions',
  });
};

export const executeCardStatusLookup = async (input: CardStatusActionInput) => {
  return withTimeout(() => bankingService.getCardStatus(input), {
    timeoutMs: appConfig.BANKING_SERVICE_TIMEOUT_MS,
    operation: 'get_card_status',
  });
};

export const executeTransfer = async (input: TransferActionInput) => {
  return withTimeout(() => bankingService.transferFunds(input), {
    timeoutMs: appConfig.BANKING_SERVICE_TIMEOUT_MS,
    operation: 'transfer_funds',
  });
};

export const executeCardBlock = async (input: BlockCardActionInput) => {
  return withTimeout(() => bankingService.blockCard(input), {
    timeoutMs: appConfig.BANKING_SERVICE_TIMEOUT_MS,
    operation: 'block_card',
  });
};
