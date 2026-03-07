import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { logger } from '../../logger.js';
import { appConfig } from '../../config/env.js';

export const AUDIT_EVENT_TYPES = [
  'turn_received',
  'intent_classified',
  'risk_assessed',
  'action_pending',
  'action_executed',
  'action_rejected',
  'error',
] as const;

export const AUDIT_OUTCOMES = ['started', 'success', 'failed', 'blocked', 'challenge_required', 'confirmed', 'rejected'] as const;

export const AUDIT_DECISIONS = [
  'received',
  'empty_transcript',
  'transcript_captured',
  'no_pending_action',
  'caller_cancelled',
  'challenge_failed',
  'challenge_retry',
  'challenge_prompt',
  'awaiting_confirmation',
  'evaluate',
  'complete',
  'fallback',
  'unsupported',
  'execute_write',
  'execute_read',
  'policy_block',
  'unsupported_write_intent',
  'pending_write_confirmation',
  'collect_slots',
  'balance_query',
  'transactions_query',
  'card_status_query',
  'support_response',
  'ask_clarify',
  'service_error',
  'unknown_error',
  'analysis_or_execution_error',
  'turn_processed',
  'intent_route',
  'write_confirmation',
  'known_intent',
  'auto_approve',
  'challenge',
  'block',
  'confirmed',
] as const;

export const AUDIT_INTENTS = [
  'get_balance',
  'get_recent_transactions',
  'card_status',
  'transfer_funds',
  'block_card',
  'support',
  'fraud_help',
  'unknown',
  'write_confirmation',
  'intent_route',
  'voice_turn',
  'fallback',
  'unsupported',
  'execute_write',
  'captured',
] as const;

export const AUDIT_EVENTS = {
  TURN_RECEIVED: AUDIT_EVENT_TYPES[0],
  INTENT_CLASSIFIED: AUDIT_EVENT_TYPES[1],
  RISK_ASSESSED: AUDIT_EVENT_TYPES[2],
  ACTION_PENDING: AUDIT_EVENT_TYPES[3],
  ACTION_EXECUTED: AUDIT_EVENT_TYPES[4],
  ACTION_REJECTED: AUDIT_EVENT_TYPES[5],
  ERROR: AUDIT_EVENT_TYPES[6],
} as const;
export const AUDIT_EVENT = AUDIT_EVENTS;

export const AUDIT_OUTCOME = {
  STARTED: AUDIT_OUTCOMES[0],
  SUCCESS: AUDIT_OUTCOMES[1],
  FAILED: AUDIT_OUTCOMES[2],
  BLOCKED: AUDIT_OUTCOMES[3],
  CHALLENGE_REQUIRED: AUDIT_OUTCOMES[4],
  CONFIRMED: AUDIT_OUTCOMES[5],
  REJECTED: AUDIT_OUTCOMES[6],
} as const;

export const AUDIT_DECISION = {
  RECEIVED: 'received',
  EMPTY_TRANSCRIPT: 'empty_transcript',
  TRANSCRIPT_CAPTURED: 'transcript_captured',
  NO_PENDING_ACTION: 'no_pending_action',
  CALLER_CANCELLED: 'caller_cancelled',
  CHALLENGE_FAILED: 'challenge_failed',
  CHALLENGE_RETRY: 'challenge_retry',
  CHALLENGE_PROMPT: 'challenge_prompt',
  AWAITING_CONFIRMATION: 'awaiting_confirmation',
  EVALUATE: 'evaluate',
  COMPLETE: 'complete',
  FALLBACK: 'fallback',
  UNSUPPORTED: 'unsupported',
  EXECUTE_WRITE: 'execute_write',
  EXECUTE_READ: 'execute_read',
  POLICY_BLOCK: 'policy_block',
  UNSUPPORTED_WRITE_INTENT: 'unsupported_write_intent',
  PENDING_WRITE_CONFIRMATION: 'pending_write_confirmation',
  COLLECT_SLOTS: 'collect_slots',
  BALANCE_QUERY: 'balance_query',
  TRANSACTIONS_QUERY: 'transactions_query',
  CARD_STATUS_QUERY: 'card_status_query',
  SUPPORT_RESPONSE: 'support_response',
  ASK_CLARIFY: 'ask_clarify',
  SERVICE_ERROR: 'service_error',
  UNKNOWN_ERROR: 'unknown_error',
  ANALYSIS_OR_EXECUTION_ERROR: 'analysis_or_execution_error',
  TURN_PROCESSED: 'turn_processed',
  INTENT_ROUTE: 'intent_route',
  WRITE_CONFIRMATION: 'write_confirmation',
  KNOWN_INTENT: 'known_intent',
  AUTO_APPROVE: 'auto_approve',
  CHALLENGE: 'challenge',
  BLOCK: 'block',
  CONFIRMED: 'confirmed',
} as const;

export const AUDIT_INTENT = {
  GET_BALANCE: AUDIT_INTENTS[0],
  GET_RECENT_TRANSACTIONS: AUDIT_INTENTS[1],
  CARD_STATUS: AUDIT_INTENTS[2],
  TRANSFER_FUNDS: AUDIT_INTENTS[3],
  BLOCK_CARD: AUDIT_INTENTS[4],
  SUPPORT: AUDIT_INTENTS[5],
  FRAUD_HELP: AUDIT_INTENTS[6],
  UNKNOWN: AUDIT_INTENTS[7],
  WRITE_CONFIRMATION: AUDIT_INTENTS[8],
  INTENT_ROUTE: AUDIT_INTENTS[9],
  VOICE_TURN: AUDIT_INTENTS[10],
  FALLBACK: AUDIT_INTENTS[11],
  UNSUPPORTED: AUDIT_INTENTS[12],
  EXECUTE_WRITE: AUDIT_INTENTS[13],
  CAPTURED: AUDIT_INTENTS[14],
} as const;

type AuditActor = 'caller' | 'system';
type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];
type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];
type AuditDecision = (typeof AUDIT_DECISIONS)[number];
type AuditIntent = (typeof AUDIT_INTENTS)[number];

type AuditEventInput = {
  sessionId: string;
  eventType: AuditEventType;
  actor: AuditActor;
  outcome: AuditOutcome;
  intent?: AuditIntent;
  decision?: AuditDecision | string;
  turnId?: string;
  details?: Record<string, unknown>;
};

const sanitizeTranscript = (value?: string): string => {
  if (!value) {
    return '';
  }

  return value
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[redacted-ssn]')
    .replace(/\+\d[\d -]{8,}\d/g, '[redacted-phone]')
    .replace(/\b\d{16}\b/g, '[redacted-card]')
    .trim();
};

const sanitizeValue = (value: unknown): unknown => {
  if (typeof value === 'string') {
    return sanitizeTranscript(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }

  if (value && typeof value === 'object') {
    return normalizeDetails(value as Record<string, unknown>);
  }

  return value;
};

const normalizeDetails = (details?: Record<string, unknown>): Record<string, unknown> => {
  if (!details) {
    return {};
  }

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    out[key] = sanitizeValue(value);
  }

  return out;
};

export const logAuditEvent = (event: AuditEventInput): void => {
  try {
    const safeEvent = {
      ...event,
      eventId: randomUUID(),
      eventVersion: 1,
      createdAt: new Date().toISOString(),
      details: normalizeDetails(event.details),
    };

    logger.info({ audit_event: safeEvent }, 'audit_event');

    if (!appConfig.AUDIT_LOG_PATH) {
      return;
    }

    const targetDir = dirname(appConfig.AUDIT_LOG_PATH);
    if (!existsSync(targetDir)) {
      mkdirSync(targetDir, { recursive: true });
    }

    writeFileSync(appConfig.AUDIT_LOG_PATH, `${JSON.stringify(safeEvent)}\n`, { flag: 'a' });
  } catch (error) {
    logger.warn(
      { err: (error as Error).message, sessionId: event.sessionId },
      'audit_event_write_failed',
    );
  }
};

export const auditSafeText = (input?: string): string => sanitizeTranscript(input || '');
