import { BankingServiceError } from '../services/banking/types.js';
import { bankingService } from '../services/banking/index.js';
import { IntentResult, NextAction } from '../orchestrator/schemas/intent.js';
import { analyzeVoiceRequest } from '../orchestrator/voiceOrchestrator.js';
import { extractTranscriptFromTwilio } from '../services/stt/twilio.js';
import { buildTwiml, buildTwimlGreeting } from '../services/tts/twiml.js';
import { RiskDecision, assessWriteRisk, isChallengeSatisfied } from '../services/risk/riskEngine.js';
import {
  clearPendingWriteAction,
  getPendingWriteAction,
  getSessionKey,
  getSession,
  touchSession,
  setPendingWriteAction,
} from '../state/sessionState.js';
import { TimeoutError, withTimeout } from '../utils/withTimeout.js';
import {
  AUDIT_DECISION,
  AUDIT_EVENT,
  AUDIT_INTENT,
  AUDIT_OUTCOME,
  auditSafeText,
  logAuditEvent,
} from '../services/audit/auditLogger.js';
import { appConfig } from '../config/env.js';
import { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'node:crypto';
import { OpenAI } from 'openai';

type TwilioInboundBody = {
  SpeechResult?: string;
  Confidence?: string;
  CallSid?: string;
  From?: string;
};

type ResponsePlan = {
  speakText: string;
  continueConversation: boolean;
};

function sanitizeForTwiml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const askForInput = () =>
  buildTwimlGreeting(
    'Welcome to the bank voice agent. What would you like to do?',
    appConfig.APP_WEBHOOK_BASE_URL,
  );

const toMoney = (amount: number, currency: string): string => `${currency.toUpperCase()} ${amount.toFixed(2)}`;

const isAffirmative = (transcript: string): boolean => {
  const value = transcript.toLowerCase().trim();
  const positives = ['yes', 'y', 'yeah', 'yep', 'confirm', 'confirmed', 'please do', 'proceed', 'go ahead', 'do it'];
  return positives.some((token) => value === token || value.startsWith(`${token} `));
};

const isNegative = (transcript: string): boolean => {
  const value = transcript.toLowerCase().trim();
  const negatives = ['no', 'n', 'cancel', 'deny', 'stop', 'not now', 'never mind'];
  return negatives.some((token) => value === token || value.startsWith(`${token} `));
};

const sanitizeReplyText = (value: string | undefined | null): string | null => {
  if (!value) {
    return null;
  }

  const text = value.trim();
  if (!text) {
    return null;
  }

  const lowered = text.toLowerCase();
  if (lowered.includes('$x') || lowered.includes('perform another action')) {
    return null;
  }

  return text;
};

const sanitizeAgentReply = (value: string): string => {
  if (!value) {
    return 'I am unable to complete that request right now. Please try again.';
  }

  const trimmed = value.trim();
  const hasInvalidTemplate = /\$x/i.test(trimmed);
  const hasTrailingQuestion = /would you like to perform another action\??/i.test(trimmed);

  if (hasInvalidTemplate || hasTrailingQuestion) {
    return 'I am unable to complete that request right now. Please try again.';
  }

  return trimmed;
};

const normalizeAccountId = (value: string | null | undefined): string | null => {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const compact = trimmed.toLowerCase().replace(/\s+/g, '');
  const normalized = compact.startsWith('acc') ? compact.replace(/^acc-?/i, 'acc-') : compact;

  return /^\d{3,}$/.test(compact) ? `acc-${compact}` : /^\d+$/.test(compact) ? `acc-${compact}` : normalized;
};

const extractAccountIdFromTranscript = (transcript: string): string | null => {
  const normalized = transcript
    .toLowerCase()
    .replace(/\ba\s+c\s+c\b/g, 'acc')
    .replace(/\s+/g, ' ')
    .trim();

  const directMatch = normalized.match(/\bacc[-\s]*\d+\b/);
  if (directMatch) {
    return normalizeAccountId(directMatch[0]);
  }

  const withLabel = normalized.match(
    /\b(?:account|account number|account no|acc|acct)\s*(?:number|no|:|is|:)?\s*(\d{3,})\b/,
  );

  if (withLabel?.[1]) {
    return `acc-${withLabel[1]}`;
  }

  return null;
};

const enrichKnownSlots = (transcript: string, analysis: IntentResult): void => {
  const text = transcript.toLowerCase();

  if (!analysis.slots.account_id) {
    const accountMatch = extractAccountIdFromTranscript(text);
    if (accountMatch) {
      analysis.slots.account_id = accountMatch;
    }
  }

  if (!analysis.slots.card_id) {
    const cardMatch = text.match(/\bcard-\d{3}\b/);
    if (cardMatch) {
      analysis.slots.card_id = cardMatch[0];
    }
  }

  if (!analysis.slots.currency) {
    if (text.includes('eur')) {
      analysis.slots.currency = 'EUR';
    } else if (text.includes('gbp')) {
      analysis.slots.currency = 'GBP';
    } else if (text.includes('usd')) {
      analysis.slots.currency = 'USD';
    }
  }

  if (analysis.intent === 'transfer_funds' && analysis.slots.amount == null) {
    const amountMatch = text.match(/(?:transfer|send)\s+([0-9]+(?:\.[0-9]{1,2})?)/);
    if (amountMatch) {
      const amount = Number(amountMatch[1]);
      if (!Number.isNaN(amount) && amount > 0) {
        analysis.slots.amount = amount;
      }
    }
  }

  if (analysis.intent === 'transfer_funds' && !analysis.slots.beneficiary) {
    const beneficiaryMatch = text.match(
      /(?:to|for)\s+([a-z][a-z0-9\-\s]{1,30}?)(?:\s+(?:from|as|$)|\s+to\b|\s+account\b|\.)/i,
    );
    if (beneficiaryMatch) {
      const value = beneficiaryMatch[1].trim();
      if (value) {
        analysis.slots.beneficiary = value;
      }
    }
  }
};

const challengePrompt = (intent: string, attempts: number, maxAttempts: number): string => {
  const remaining = Math.max(maxAttempts - attempts, 0);
  const noun = intent === 'transfer_funds' ? 'transfer' : 'action';
  const suffix = remaining === 1 ? '' : 's';

  return `This is a high-risk ${noun} and requires challenge verification. Please say: confirm code 8392. You have ${remaining} attempt${suffix} left.`;
};

const buildDateTimeAnswer = (): string => {
  const now = new Date();
  const date = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(now);
  const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(now);
  return `Today's date is ${date}, and the current time is ${time}.`;
};

const extractGeneralKnowledgeAnswer = (transcript: string): string | null => {
  const normalized = transcript.toLowerCase();
  if (normalized.includes('current date') || normalized.includes('today') && normalized.includes('date')) {
    return buildDateTimeAnswer();
  }

  if (normalized.includes('current time') || normalized.includes('what time') || normalized.includes('time now')) {
    return buildDateTimeAnswer();
  }

  if (
    normalized.includes('day') &&
    (normalized.includes('today') || normalized.includes('tomorrow') || normalized.includes('yesterday'))
  ) {
    return buildDateTimeAnswer();
  }

  return null;
};

const isLikelyKnowledgeQuery = (transcript: string): boolean => {
  const normalized = transcript.toLowerCase();
  const keywords = [
    'what',
    'who',
    'how',
    'where',
    'when',
    'which',
    'why',
    'define',
    'meaning',
    'capital',
    'history',
    'explain',
    'weather',
    'currency',
    'capital of',
    'population',
    'language',
    'current',
  ];

  return keywords.some((keyword) => normalized.includes(keyword));
};

const isInvestmentAdviceQuery = (transcript: string): boolean => {
  const normalized = transcript.toLowerCase();
  const patterns = [
    'investment',
    'invest',
    'stock',
    'stocks',
    'crypto',
    'trading',
    'portfolio',
    'mutual',
    'etf',
    'bond',
    'bonds',
    'fund',
    'funds',
    'market',
    'advisor',
    'advice',
    'recommend',
    'should i',
    'should we',
    'how to buy',
  ];

  return patterns.some((pattern) => normalized.includes(pattern));
};

const answerGeneralKnowledge = async (transcript: string): Promise<string | null> => {
  const localAnswer = extractGeneralKnowledgeAnswer(transcript);
  if (localAnswer) {
    return localAnswer;
  }

  if (!appConfig.OLLAMA_BASE_URL && !appConfig.OPENAI_API_KEY) {
    return null;
  }

  if (!isLikelyKnowledgeQuery(transcript)) {
    return null;
  }

  if (appConfig.OPENAI_API_KEY) {
    try {
      const client = new OpenAI({ apiKey: appConfig.OPENAI_API_KEY });
      const response = await client.chat.completions.create({
        model: 'gpt-4o-mini',
        temperature: 0,
        max_tokens: 128,
        messages: [
          {
            role: 'system',
            content:
              'You are a concise general knowledge assistant. Answer clearly in one to three short sentences. Do not provide financial transaction actions.',
          },
          { role: 'user', content: `Answer this question: ${transcript}` },
        ],
      });

      const content = response.choices[0]?.message?.content?.trim();
      if (content) {
        return content;
      }
    } catch (_error) {
      // Continue to Ollama fallback if OpenAI fails in local/test environments.
    }
  }

  try {
    const response = await fetch(`${appConfig.OLLAMA_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: appConfig.OLLAMA_MODEL,
        stream: false,
        messages: [
          {
            role: 'system',
            content:
              'You are a concise general knowledge assistant. Answer clearly in one to three short sentences. Do not provide banking transaction actions.',
          },
          { role: 'user', content: `Answer this question: ${transcript}` },
        ],
      }),
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as { message?: { content?: string }; response?: string };
    const content = (payload.message?.content || payload.response || '').trim();
    return content || null;
  } catch (_error) {
    return null;
  }
};

type TurnAudit = Omit<Parameters<typeof logAuditEvent>[0], 'sessionId'>;

const emitAudit = (
  sessionId: string,
  event: TurnAudit,
  turnId?: string,
): void => {
  const details = event.details ?? {};
  logAuditEvent({
    sessionId,
    ...event,
    details: {
      ...details,
      ...(turnId ? { turnId } : {}),
    },
  });
};

const auditIntentByOrchestratorIntent: Record<
  IntentResult['intent'],
  typeof AUDIT_INTENT[keyof typeof AUDIT_INTENT]
> = {
  get_balance: AUDIT_INTENT.GET_BALANCE,
  get_recent_transactions: AUDIT_INTENT.GET_RECENT_TRANSACTIONS,
  card_status: AUDIT_INTENT.CARD_STATUS,
  transfer_funds: AUDIT_INTENT.TRANSFER_FUNDS,
  block_card: AUDIT_INTENT.BLOCK_CARD,
  support: AUDIT_INTENT.SUPPORT,
  fraud_help: AUDIT_INTENT.FRAUD_HELP,
  unknown: AUDIT_INTENT.UNKNOWN,
  clarify: AUDIT_INTENT.UNKNOWN,
};

const missingForIntent = (analysis: IntentResult): string[] => {
  const missing = new Set<string>(analysis.missing_slots ?? []);

  if (analysis.intent === 'get_balance') {
    if (!analysis.slots.account_id) {
      missing.add('account_id');
    }
  }

  if (analysis.intent === 'get_recent_transactions') {
    if (!analysis.slots.account_id) {
      missing.add('account_id');
    }
  }

  if (analysis.intent === 'card_status') {
    if (!analysis.slots.card_id) {
      missing.add('card_id');
    }
  }

  if (analysis.intent === 'transfer_funds') {
    if (!analysis.slots.account_id) {
      missing.add('account_id');
    }
    if (!analysis.slots.beneficiary) {
      missing.add('beneficiary');
    }
    if (!analysis.slots.amount) {
      missing.add('amount');
    }
  }

  if (analysis.intent === 'block_card') {
    if (!analysis.slots.card_id) {
      missing.add('card_id');
    }
  }

  return [...missing];
};

const storePendingWriteAction = (
  analysis: IntentResult,
  sessionKey: string,
  riskDecision: RiskDecision,
): boolean => {
  if (analysis.intent === 'transfer_funds') {
    setPendingWriteAction(sessionKey, {
      intent: 'transfer_funds',
      sourceAccountId: analysis.slots.account_id || '',
      beneficiary: analysis.slots.beneficiary || '',
      amount: analysis.slots.amount || 0,
      currency: analysis.slots.currency || 'USD',
      requiresChallenge: riskDecision === AUDIT_DECISION.CHALLENGE,
      challengeCode: riskDecision === AUDIT_DECISION.CHALLENGE ? '8392' : undefined,
      challengeAttempts: 0,
      challengeMaxAttempts: 2,
    });
    return true;
  }

  if (analysis.intent === 'block_card') {
    setPendingWriteAction(sessionKey, {
      intent: 'block_card',
      cardId: analysis.slots.card_id || '',
      requiresChallenge: riskDecision === AUDIT_DECISION.CHALLENGE,
      challengeCode: riskDecision === AUDIT_DECISION.CHALLENGE ? '8392' : undefined,
      challengeAttempts: 0,
      challengeMaxAttempts: 2,
    });
    return true;
  }

  return false;
};

const intentDecisionByNextAction: Record<NextAction, typeof AUDIT_DECISION[keyof typeof AUDIT_DECISION]> = {
  ask_clarify: AUDIT_DECISION.ASK_CLARIFY,
  execute_read: AUDIT_DECISION.COMPLETE,
  execute_write: AUDIT_DECISION.EXECUTE_WRITE,
  unsupported: AUDIT_DECISION.UNSUPPORTED,
  fallback: AUDIT_DECISION.FALLBACK,
};

const resolveAuditIntent = (intent: IntentResult['intent']): typeof AUDIT_INTENT[keyof typeof AUDIT_INTENT] =>
  auditIntentByOrchestratorIntent[intent];

const missingPrompt = (analysis: IntentResult, missing: string[]): string => {
  const primary = missing[0];

  if (analysis.intent === 'get_balance') {
    return 'I need the account id to check balance.';
  }

  if (analysis.intent === 'get_recent_transactions') {
    return 'I need the account id for recent transactions.';
  }

  if (analysis.intent === 'card_status') {
    return 'I need the card id to check card status.';
  }

  if (analysis.intent === 'transfer_funds' && primary === 'amount') {
    return 'Please tell me the transfer amount.';
  }

  if (analysis.intent === 'transfer_funds' && primary === 'beneficiary') {
    return 'Please tell me the beneficiary name.';
  }

  if (analysis.intent === 'transfer_funds' && primary === 'account_id') {
    return 'Please tell me the source account id.';
  }

  if (analysis.intent === 'block_card') {
    return 'Please tell me the card id to block.';
  }

  return 'I need a little more detail to continue.';
};

const buildConfirmationPrompt = (analysis: IntentResult): ResponsePlan => {
  if (analysis.intent === 'transfer_funds') {
    const amount = analysis.slots.amount || 0;
    const currency = analysis.slots.currency || 'USD';
    return {
      speakText: `You are about to transfer ${toMoney(amount, currency)} to ${analysis.slots.beneficiary}. Say confirm to proceed or cancel to stop.`,
      continueConversation: true,
    };
  }

  if (analysis.intent === 'block_card') {
    return {
      speakText: `You are about to block card ${analysis.slots.card_id}. Say confirm to proceed or cancel to stop.`,
      continueConversation: true,
    };
  }

  return {
    speakText: 'This action requires confirmation. Say confirm to proceed or cancel to stop.',
    continueConversation: true,
  };
};

const handleWriteConfirmation = async (
  sessionKey: string,
  transcript: string,
  turnId: string,
): Promise<ResponsePlan> => {
  const pending = getPendingWriteAction(sessionKey);
  const sanitizedTranscript = auditSafeText(transcript);

  emitAudit(sessionKey, {
    eventType: AUDIT_EVENT.TURN_RECEIVED,
    actor: 'caller',
    outcome: AUDIT_OUTCOME.STARTED,
    intent: AUDIT_INTENT.WRITE_CONFIRMATION,
    decision: AUDIT_DECISION.RECEIVED,
    details: { transcript: sanitizedTranscript },
  }, turnId);

  if (!pending) {
    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ACTION_REJECTED,
      actor: 'system',
      outcome: AUDIT_OUTCOME.FAILED,
      intent: AUDIT_INTENT.CAPTURED,
      decision: AUDIT_DECISION.NO_PENDING_ACTION,
      details: { transcript: sanitizedTranscript },
    }, turnId);
    return {
      speakText: 'No pending action found. What would you like to do?',
      continueConversation: true,
    };
  }

  if (isNegative(transcript)) {
    clearPendingWriteAction(sessionKey);
    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ACTION_REJECTED,
      actor: 'system',
      outcome: AUDIT_OUTCOME.REJECTED,
      intent: pending.intent,
      decision: AUDIT_DECISION.CALLER_CANCELLED,
      details: { transcript: sanitizedTranscript },
    }, turnId);
    return {
      speakText: 'Action canceled. What would you like to do next?',
      continueConversation: true,
    };
  }

  if (pending.requiresChallenge) {
    const nextAttempts = (pending.challengeAttempts ?? 0) + 1;
    const maxAttempts = pending.challengeMaxAttempts ?? 2;

    if (!isChallengeSatisfied(transcript, pending.challengeCode)) {
      if (nextAttempts >= maxAttempts) {
        clearPendingWriteAction(sessionKey);
        emitAudit(sessionKey, {
          eventType: AUDIT_EVENT.ACTION_REJECTED,
          actor: 'system',
          outcome: AUDIT_OUTCOME.BLOCKED,
          intent: pending.intent,
          decision: AUDIT_DECISION.CHALLENGE_FAILED,
          details: {
            attempts: nextAttempts,
            maxAttempts,
            transcript: sanitizedTranscript,
          },
        }, turnId);
        return {
          speakText: 'Challenge verification failed. This action is blocked for now. Please contact support.',
          continueConversation: true,
        };
      }

      const state = getSession(sessionKey);
      state.pendingWrite = {
        ...state.pendingWrite,
        ...pending,
        challengeAttempts: nextAttempts,
      };

      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ACTION_PENDING,
        actor: 'system',
        outcome: AUDIT_OUTCOME.CHALLENGE_REQUIRED,
        intent: pending.intent,
        decision: AUDIT_DECISION.CHALLENGE_RETRY,
        details: {
          attempts: nextAttempts,
          maxAttempts,
          transcript: sanitizedTranscript,
        },
      }, turnId);

      return {
        speakText: challengePrompt(pending.intent, nextAttempts, maxAttempts),
        continueConversation: true,
      };
    }
  }

  if (!isAffirmative(transcript)) {
    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ACTION_PENDING,
      actor: 'system',
      outcome: AUDIT_OUTCOME.STARTED,
      intent: pending.intent,
      decision: AUDIT_DECISION.AWAITING_CONFIRMATION,
      details: { transcript: sanitizedTranscript },
    }, turnId);
    return {
      speakText: 'I heard a write action waiting for confirmation. Say confirm to proceed or cancel to stop.',
      continueConversation: true,
    };
  }

  try {
    if (pending.intent === 'transfer_funds') {
      const result = await withTimeout(
        () =>
          bankingService.transferFunds({
            sourceAccountId: pending.sourceAccountId,
            beneficiary: pending.beneficiary,
            amount: pending.amount,
            currency: pending.currency,
          }),
        {
          timeoutMs: appConfig.BANKING_SERVICE_TIMEOUT_MS,
          operation: 'transfer_funds',
        },
      );

      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ACTION_EXECUTED,
        actor: 'system',
        outcome: AUDIT_OUTCOME.CONFIRMED,
        intent: pending.intent,
        decision: AUDIT_DECISION.CONFIRMED,
        details: {
          transactionId: result.transactionId,
          amount: pending.amount,
          currency: pending.currency,
          beneficiary: pending.beneficiary,
        },
      }, turnId);

      clearPendingWriteAction(sessionKey);
      return {
        speakText: `Transfer completed. ${toMoney(result.amount, result.currency)} sent to ${result.beneficiary}. Reference ${result.transactionId}.`,
        continueConversation: true,
      };
    }

    const result = await withTimeout(
      () =>
        bankingService.blockCard({
          cardId: pending.cardId,
        }),
      {
        timeoutMs: appConfig.BANKING_SERVICE_TIMEOUT_MS,
        operation: 'block_card',
      },
    );

      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ACTION_EXECUTED,
        actor: 'system',
        outcome: AUDIT_OUTCOME.CONFIRMED,
        intent: pending.intent,
        decision: AUDIT_DECISION.CONFIRMED,
        details: {
          cardId: pending.cardId,
          status: result.status,
        },
      }, turnId);

    clearPendingWriteAction(sessionKey);
    return {
      speakText: `Card ${result.last4} is now ${result.status}.`,
      continueConversation: true,
    };
  } catch (error) {
    clearPendingWriteAction(sessionKey);
    if (error instanceof TimeoutError) {
      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ERROR,
        actor: 'system',
        outcome: AUDIT_OUTCOME.FAILED,
        intent: pending.intent,
        decision: AUDIT_DECISION.SERVICE_ERROR,
        details: {
          error: error.message,
          timeoutMs: error.timeoutMs,
          operation: error.operation,
        },
      }, turnId);
      return {
        speakText: 'Unable to complete action due a service timeout. Please try again.',
        continueConversation: true,
      };
    }

    if (error instanceof BankingServiceError) {
      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ACTION_REJECTED,
        actor: 'system',
        outcome: AUDIT_OUTCOME.FAILED,
        intent: pending.intent,
        decision: AUDIT_DECISION.SERVICE_ERROR,
        details: { error: error.message },
      }, turnId);
      return {
        speakText: `Unable to complete action. ${error.message}.`,
        continueConversation: true,
      };
    }

    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ERROR,
      actor: 'system',
      outcome: AUDIT_OUTCOME.FAILED,
      intent: pending.intent,
      decision: AUDIT_DECISION.UNKNOWN_ERROR,
      details: { error: (error as Error).message },
    }, turnId);

    return {
      speakText: 'Unable to complete action due a service issue. Please try again later.',
      continueConversation: true,
    };
  }
};

const runReadAction = async (
  analysis: IntentResult,
  sessionKey: string,
  turnId: string,
): Promise<ResponsePlan> => {
  if (analysis.intent === 'get_balance') {
    const accountId = normalizeAccountId(analysis.slots.account_id);
    try {
      const balance = await withTimeout(
        () => bankingService.getBalance({ accountId: accountId ?? '' }),
        {
          timeoutMs: appConfig.BANKING_SERVICE_TIMEOUT_MS,
          operation: 'get_balance',
        },
      );
      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ACTION_EXECUTED,
        actor: 'system',
        outcome: AUDIT_OUTCOME.SUCCESS,
        intent: resolveAuditIntent(analysis.intent),
        decision: AUDIT_DECISION.BALANCE_QUERY,
        details: { accountId, currency: balance.currency },
      }, turnId);
      return {
        speakText: `Account ${balance.accountName}, available balance is ${toMoney(balance.available, balance.currency)} as of ${new Date(
          balance.asOf,
        ).toLocaleTimeString('en-US')}.`,
        continueConversation: true,
      };
    } catch (error) {
      if (error instanceof BankingServiceError) {
        if (error.code === 'ACCOUNT_NOT_FOUND') {
          return {
            speakText: 'Invalid account number. Please provide a valid account id.',
            continueConversation: true,
          };
        }

        return {
          speakText: `Unable to fetch balance. ${error.message}`,
          continueConversation: true,
        };
      }

      throw error;
    }
  }

  if (analysis.intent === 'get_recent_transactions') {
    const accountId = normalizeAccountId(analysis.slots.account_id) ?? '';
    const days = analysis.slots.days ?? undefined;
    const count = analysis.slots.count ?? 5;

    const data = await withTimeout(
      () => bankingService.getRecentTransactions({ accountId, days, count }),
      {
        timeoutMs: appConfig.BANKING_SERVICE_TIMEOUT_MS,
        operation: 'get_recent_transactions',
      },
    );
    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ACTION_EXECUTED,
      actor: 'system',
      outcome: AUDIT_OUTCOME.SUCCESS,
      intent: resolveAuditIntent(analysis.intent),
      decision: AUDIT_DECISION.TRANSACTIONS_QUERY,
      details: { accountId, days, returned: data.transactions.length },
    }, turnId);
    if (data.transactions.length === 0) {
      return {
        speakText: 'No recent transactions found for that account.',
        continueConversation: true,
      };
    }

    const first = data.transactions[0];
    const second = data.transactions[1];

    const summary = `I found ${data.transactions.length} transaction(s). First: ${first.type} ${toMoney(first.amount, first.currency)} with ${first.counterparty}.`;

    if (!second) {
      return {
        speakText: summary,
        continueConversation: true,
      };
    }

    return {
      speakText: `${summary} Next: ${second.type} ${toMoney(second.amount, second.currency)} with ${second.counterparty}.`,
      continueConversation: true,
    };
  }

  if (analysis.intent === 'card_status') {
    const cardId = analysis.slots.card_id?.trim() ?? '';
    const cardStatus = await withTimeout(
      () => bankingService.getCardStatus({ cardId }),
      {
        timeoutMs: appConfig.BANKING_SERVICE_TIMEOUT_MS,
        operation: 'get_card_status',
      },
    );
    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ACTION_EXECUTED,
      actor: 'system',
      outcome: AUDIT_OUTCOME.SUCCESS,
      intent: resolveAuditIntent(analysis.intent),
      decision: AUDIT_DECISION.CARD_STATUS_QUERY,
      details: { cardId, status: cardStatus.status },
    }, turnId);
    return {
      speakText: `Card ${cardStatus.last4} (${cardStatus.nickname}) is currently ${cardStatus.status}.`,
      continueConversation: true,
    };
  }

  if (analysis.intent === 'support' || analysis.intent === 'fraud_help') {
    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ACTION_EXECUTED,
      actor: 'system',
      outcome: AUDIT_OUTCOME.SUCCESS,
      intent: resolveAuditIntent(analysis.intent),
      decision: AUDIT_DECISION.SUPPORT_RESPONSE,
    }, turnId);
    return {
      speakText: analysis.reply_for_user || 'I will route you to support.',
      continueConversation: true,
    };
  }

  return {
    speakText: 'I am ready for the next step.',
    continueConversation: true,
  };
};

const isNonBankingIntent = (intent: IntentResult['intent']): boolean => {
  return intent === 'unknown' || intent === 'clarify';
};

const routeIntent = async (
  analysis: IntentResult,
  sessionKey: string,
  turnId: string,
  transcript: string,
): Promise<ResponsePlan> => {
  enrichKnownSlots(transcript, analysis);
  const resolvedMissing = missingForIntent(analysis);
  analysis.missing_slots = resolvedMissing;

  if (resolvedMissing.length === 0) {
    if (analysis.intent === 'get_balance' || analysis.intent === 'get_recent_transactions' || analysis.intent === 'card_status') {
      analysis.next_action = 'execute_read';
    }
    if (analysis.intent === 'transfer_funds' || analysis.intent === 'block_card') {
      analysis.next_action = 'execute_write';
    }
  } else {
    analysis.next_action = 'ask_clarify';
  }

  if (analysis.next_action === 'ask_clarify') {
    if (isNonBankingIntent(analysis.intent)) {
      if (isInvestmentAdviceQuery(transcript)) {
        emitAudit(sessionKey, {
          eventType: AUDIT_EVENT.ACTION_REJECTED,
          actor: 'system',
          outcome: AUDIT_OUTCOME.FAILED,
          intent: resolveAuditIntent(analysis.intent),
          decision: AUDIT_DECISION.UNSUPPORTED,
          details: { blockedCategory: 'investment_advice_guardrail', transcript },
        }, turnId);
        return {
          speakText:
            'I can only assist with banking account and card operations. I cannot provide investment advice.',
          continueConversation: true,
        };
      }

      const knowledgeAnswer = await answerGeneralKnowledge(transcript);
      if (knowledgeAnswer) {
        emitAudit(sessionKey, {
          eventType: AUDIT_EVENT.ACTION_EXECUTED,
          actor: 'system',
          outcome: AUDIT_OUTCOME.SUCCESS,
          intent: resolveAuditIntent(analysis.intent),
          decision: AUDIT_DECISION.SUPPORT_RESPONSE,
          details: { topic: 'general_knowledge', transcript },
        }, turnId);
        return {
          speakText: knowledgeAnswer,
          continueConversation: true,
        };
      }
    }

    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ACTION_PENDING,
      actor: 'system',
      outcome: AUDIT_OUTCOME.STARTED,
      intent: resolveAuditIntent(analysis.intent),
      decision: AUDIT_DECISION.ASK_CLARIFY,
      details: { missingSlots: analysis.missing_slots },
    }, turnId);
    return {
      speakText: analysis.reply_for_user || 'I need a little more detail. Please try again.',
      continueConversation: true,
    };
  }

  if (analysis.next_action === 'fallback' || analysis.next_action === 'unsupported') {
    if (isInvestmentAdviceQuery(transcript)) {
      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ACTION_REJECTED,
        actor: 'system',
        outcome: AUDIT_OUTCOME.FAILED,
        intent: resolveAuditIntent(analysis.intent),
        decision: AUDIT_DECISION.UNSUPPORTED,
        details: { blockedCategory: 'investment_advice_guardrail', transcript },
      }, turnId);

      return {
        speakText:
          'I can only assist with banking account and card operations. I cannot provide investment advice.',
        continueConversation: true,
      };
    }

    const knowledgeAnswer = await answerGeneralKnowledge(transcript);
    if (knowledgeAnswer) {
      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ACTION_EXECUTED,
        actor: 'system',
        outcome: AUDIT_OUTCOME.SUCCESS,
        intent: resolveAuditIntent(analysis.intent),
        decision: AUDIT_DECISION.SUPPORT_RESPONSE,
        details: { topic: 'general_knowledge', transcript },
      }, turnId);
      return {
        speakText: knowledgeAnswer,
        continueConversation: true,
      };
    }

    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ACTION_REJECTED,
      actor: 'system',
      outcome: AUDIT_OUTCOME.FAILED,
      intent: resolveAuditIntent(analysis.intent),
      decision: analysis.next_action === 'fallback' ? AUDIT_DECISION.FALLBACK : AUDIT_DECISION.UNSUPPORTED,
      details: { reply: analysis.reply_for_user },
    }, turnId);
    const text = 'I did not understand that. Try saying balance, transactions, transfer funds, block card, or support.';
    const safeReply = sanitizeReplyText(analysis.reply_for_user) ?? text;
    return {
      speakText: safeReply,
      continueConversation: true,
    };
  }

  if (analysis.next_action === 'execute_write') {
    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.RISK_ASSESSED,
      actor: 'system',
      outcome: AUDIT_OUTCOME.STARTED,
      intent: resolveAuditIntent(analysis.intent),
      decision: AUDIT_DECISION.EVALUATE,
      details: {
        amount: analysis.slots.amount,
        beneficiary: analysis.slots.beneficiary,
        confidence: analysis.confidence,
      },
    }, turnId);

    const riskAssessment = assessWriteRisk(analysis);
    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.RISK_ASSESSED,
      actor: 'system',
      outcome:
        riskAssessment.decision === AUDIT_DECISION.BLOCK
          ? AUDIT_OUTCOME.BLOCKED
          : AUDIT_OUTCOME.SUCCESS,
      intent: resolveAuditIntent(analysis.intent),
      decision:
        riskAssessment.decision === AUDIT_DECISION.CHALLENGE
          ? AUDIT_DECISION.CHALLENGE
          : riskAssessment.decision === AUDIT_DECISION.BLOCK
            ? AUDIT_DECISION.BLOCK
            : AUDIT_DECISION.AUTO_APPROVE,
      details: {
        reason: riskAssessment.reason,
        score: riskAssessment.score,
      },
    }, turnId);

    if (riskAssessment.decision === AUDIT_DECISION.BLOCK) {
      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ACTION_REJECTED,
        actor: 'system',
        outcome: AUDIT_OUTCOME.BLOCKED,
        intent: resolveAuditIntent(analysis.intent),
        decision: AUDIT_DECISION.POLICY_BLOCK,
        details: { reason: riskAssessment.reason },
      }, turnId);
      return {
        speakText: `This action is blocked for policy reasons: ${riskAssessment.reason}`,
        continueConversation: true,
      };
    }

    if (!storePendingWriteAction(analysis, sessionKey, riskAssessment.decision)) {
      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ACTION_REJECTED,
        actor: 'system',
        outcome: AUDIT_OUTCOME.FAILED,
        intent: resolveAuditIntent(analysis.intent),
        decision: AUDIT_DECISION.UNSUPPORTED_WRITE_INTENT,
      }, turnId);
      return {
        speakText: 'I can only handle balance, transactions, transfer, block card, and support requests.',
        continueConversation: true,
      };
    }

    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ACTION_PENDING,
      actor: 'system',
      outcome: AUDIT_OUTCOME.STARTED,
      intent: resolveAuditIntent(analysis.intent),
      decision: AUDIT_DECISION.PENDING_WRITE_CONFIRMATION,
      details: { requiresChallenge: riskAssessment.decision === AUDIT_DECISION.CHALLENGE },
    }, turnId);

    if (riskAssessment.decision === AUDIT_DECISION.CHALLENGE) {
      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ACTION_PENDING,
        actor: 'system',
        outcome: AUDIT_OUTCOME.CHALLENGE_REQUIRED,
        intent: resolveAuditIntent(analysis.intent),
        decision: AUDIT_DECISION.CHALLENGE_PROMPT,
      }, turnId);
      return {
        speakText: challengePrompt(analysis.intent, 0, 2),
        continueConversation: true,
      };
    }

    return buildConfirmationPrompt(analysis);
  }

  const missing = missingForIntent(analysis);
  if (missing.length > 0) {
    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ACTION_PENDING,
      actor: 'system',
      outcome: AUDIT_OUTCOME.STARTED,
      intent: resolveAuditIntent(analysis.intent),
      decision: AUDIT_DECISION.COLLECT_SLOTS,
      details: { missing },
    }, turnId);
    return {
      speakText: missingPrompt(analysis, missing),
      continueConversation: true,
    };
  }

  try {
    return await runReadAction(analysis, sessionKey, turnId);
  } catch (error) {
    if (error instanceof TimeoutError) {
      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ERROR,
        actor: 'system',
        outcome: AUDIT_OUTCOME.FAILED,
        intent: resolveAuditIntent(analysis.intent),
        decision: AUDIT_DECISION.SERVICE_ERROR,
        details: {
          error: error.message,
          timeoutMs: error.timeoutMs,
          operation: error.operation,
        },
      }, turnId);
      return {
        speakText: 'I am unable to complete that request due a service timeout. Please try again.',
        continueConversation: true,
      };
    }

    if (error instanceof BankingServiceError) {
      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.ERROR,
        actor: 'system',
        outcome: AUDIT_OUTCOME.FAILED,
        intent: resolveAuditIntent(analysis.intent),
        decision: AUDIT_DECISION.SERVICE_ERROR,
        details: { error: error.message },
      }, turnId);
      return {
        speakText: `Could not complete that request. ${error.message}.`,
        continueConversation: true,
      };
    }

    emitAudit(sessionKey, {
      eventType: AUDIT_EVENT.ERROR,
      actor: 'system',
      outcome: AUDIT_OUTCOME.FAILED,
      intent: resolveAuditIntent(analysis.intent),
      decision: AUDIT_DECISION.UNKNOWN_ERROR,
      details: { error: (error as Error).message },
    }, turnId);

    return {
      speakText: 'The service is temporarily unavailable for that request.',
      continueConversation: true,
    };
  }
};

export const registerVoiceRoutes: FastifyPluginAsync = async (app) => {
  app.post('/voice/inbound', async (_request, reply) => {
    reply.header('Content-Type', 'text/xml');
    return askForInput();
  });

  app.get('/voice/inbound', async (_request, reply) => {
    reply.header('Content-Type', 'text/xml');
    return askForInput();
  });

  app.post('/voice/turn', async (request, reply) => {
  try {
      const body = request.body as TwilioInboundBody | undefined;
      const transcript = extractTranscriptFromTwilio(body);
      const sessionKey = getSessionKey(body?.CallSid, body?.From);
      touchSession(sessionKey, { lastIntent: 'voice_turn_request' });
      const turnId = randomUUID();
      const sanitizedTranscript = auditSafeText(transcript ?? '');

      if (!transcript) {
        emitAudit(sessionKey, {
          eventType: AUDIT_EVENT.TURN_RECEIVED,
          actor: 'caller',
          outcome: AUDIT_OUTCOME.FAILED,
          intent: AUDIT_INTENT.UNKNOWN,
          decision: AUDIT_DECISION.EMPTY_TRANSCRIPT,
        }, turnId);
        reply.header('Content-Type', 'text/xml');
        return buildTwiml(
          'I did not catch that. Please speak again.',
          `${appConfig.APP_WEBHOOK_BASE_URL}/voice/inbound`,
          true,
        );
      }

      emitAudit(sessionKey, {
        eventType: AUDIT_EVENT.TURN_RECEIVED,
        actor: 'caller',
        outcome: AUDIT_OUTCOME.SUCCESS,
        intent: AUDIT_INTENT.CAPTURED,
        decision: AUDIT_DECISION.TRANSCRIPT_CAPTURED,
        details: { transcript: sanitizedTranscript },
      }, turnId);

      const pending = getPendingWriteAction(sessionKey);
      let responsePlan: ResponsePlan;

      try {
        if (pending) {
          responsePlan = await handleWriteConfirmation(sessionKey, transcript, turnId);
        } else {
        const analysis = await withTimeout(
          () => analyzeVoiceRequest({ transcript }),
            {
              timeoutMs: appConfig.AI_ANALYSIS_TIMEOUT_MS,
              operation: 'analyze_voice_request',
            },
          );
          emitAudit(sessionKey, {
            eventType: AUDIT_EVENT.INTENT_CLASSIFIED,
            actor: 'system',
            outcome: AUDIT_OUTCOME.SUCCESS,
            intent: resolveAuditIntent(analysis.intent),
            decision: intentDecisionByNextAction[analysis.next_action],
            details: { confidence: analysis.confidence, slots: analysis.slots },
          }, turnId);
          if (analysis.next_action === 'execute_write') {
            const state = getSession(sessionKey);
            state.recentRiskedWrites = (state.recentRiskedWrites ?? 0) + 1;
            touchSession(sessionKey, { lastIntent: analysis.intent, recentRiskedWrites: state.recentRiskedWrites });
          } else {
            touchSession(sessionKey, { lastIntent: analysis.intent });
          }

          responsePlan = await routeIntent(analysis, sessionKey, turnId, transcript);
        }

        touchSession(sessionKey);
        emitAudit(sessionKey, {
          eventType: AUDIT_EVENT.TURN_RECEIVED,
          actor: 'system',
          outcome: AUDIT_OUTCOME.SUCCESS,
          intent: pending ? AUDIT_INTENT.WRITE_CONFIRMATION : AUDIT_INTENT.INTENT_ROUTE,
          decision: AUDIT_DECISION.TURN_PROCESSED,
        }, turnId);
      } catch (error) {
        const safeErrorMessage = error instanceof Error ? error.message : 'unknown_error';
        const isTimeout = error instanceof TimeoutError;

        emitAudit(sessionKey, {
          eventType: AUDIT_EVENT.ERROR,
          actor: 'system',
          outcome: AUDIT_OUTCOME.FAILED,
          intent: AUDIT_INTENT.VOICE_TURN,
          decision: AUDIT_DECISION.ANALYSIS_OR_EXECUTION_ERROR,
          details: {
            transcript: sanitizedTranscript,
            error: isTimeout ? 'analysis_timeout' : safeErrorMessage,
          },
        }, turnId);

        if (isTimeout) {
          responsePlan = {
            speakText: 'I am unable to process that right now. The system did not respond in time.',
            continueConversation: true,
          };
          touchSession(sessionKey);
          return buildTwiml(
            sanitizeForTwiml(responsePlan.speakText),
            `${appConfig.APP_WEBHOOK_BASE_URL}/voice/inbound`,
            responsePlan.continueConversation,
          );
        }

        responsePlan = {
          speakText: 'I am unable to process that right now. Please try again.',
          continueConversation: true,
        };
      }

      reply.header('Content-Type', 'text/xml');
      return buildTwiml(
        sanitizeForTwiml(sanitizeAgentReply(responsePlan.speakText)),
        `${appConfig.APP_WEBHOOK_BASE_URL}/voice/inbound`,
        responsePlan.continueConversation,
      );
    } catch {
      reply.header('Content-Type', 'text/xml');
      return buildTwiml(
        'I am unable to process that right now. Please try again.',
        `${appConfig.APP_WEBHOOK_BASE_URL}/voice/inbound`,
        true,
      );
    }
  });
};



