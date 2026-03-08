import { BankingService } from './types.js';
import { dbBankingService } from './dbBankingService.js';

export const bankingService: BankingService = dbBankingService;
