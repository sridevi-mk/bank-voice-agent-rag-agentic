import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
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

type AuditEventRecord = {
  eventId: string;
  eventVersion: number;
  createdAt: string;
  sessionId: string;
  eventType: AuditEventType;
  actor: AuditActor;
  outcome: AuditOutcome;
  intent?: AuditIntent;
  decision?: AuditDecision | string;
  turnId?: string;
  details?: Record<string, unknown>;
  sequence: number;
  previousEventHash: string | null;
  eventHash: string;
};

type AuditLogState = {
  initialized: boolean;
  sequence: number;
  previousEventHash: string | null;
};

const ZERO_HASH = '000000000000000000000000000000000000000000000000000000000000000000';
const auditState: AuditLogState = {
  initialized: false,
  sequence: 0,
  previousEventHash: null,
};

const normalizePath = (value?: string): string | null => {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const canonicalize = (value: unknown): string => {
  if (value === null || value === undefined) {
    return 'null';
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalize(item)).join(',')}]`;
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalize(item)}`);

    return `{${entries.join(',')}}`;
  }

  return JSON.stringify(String(value));
};

const removeUndefined = (value: unknown): unknown => {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => {
      const clean = removeUndefined(entry);
      return clean === undefined ? null : clean;
    });
  }

  if (typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const clean = removeUndefined(item);
      if (clean !== undefined) {
        cleaned[key] = clean;
      }
    }

    return cleaned;
  }

  return value;
};

const hashValue = (value: string): string => createHash('sha256').update(value).digest('hex');

const extractLastAuditRecord = (path: string): AuditEventRecord | null => {
  if (!existsSync(path)) {
    return null;
  }

  const raw = readFileSync(path, 'utf8');
  if (!raw.trim()) {
    return null;
  }

  const lines = raw.trim().split(/\r?\n/);
  const lastLine = lines.at(-1);
  if (!lastLine) {
    return null;
  }

  try {
    return JSON.parse(lastLine) as AuditEventRecord;
  } catch (error) {
    logger.warn(
      { err: (error as Error).message, path },
      'audit_invalid_log_last_line',
    );
    return null;
  }
};

const initializeAuditState = (): void => {
  if (auditState.initialized) {
    return;
  }

  auditState.initialized = true;
  const path = normalizePath(appConfig.AUDIT_LOG_PATH);
  if (!path) {
    return;
  }

  const targetDir = dirname(path);
  if (!existsSync(targetDir)) {
    return;
  }

  const lastRecord = extractLastAuditRecord(path);
  if (!lastRecord) {
    return;
  }

  if (typeof lastRecord.sequence === 'number' && lastRecord.sequence >= 0) {
    auditState.sequence = lastRecord.sequence;
  }

  if (typeof lastRecord.eventHash === 'string' && lastRecord.eventHash.length === 64) {
    auditState.previousEventHash = lastRecord.eventHash;
  } else {
    auditState.previousEventHash = ZERO_HASH;
  }
};

const redactAccountId = (value: string): string => value.replace(/\bacc-?\d+\b/gi, '[redacted-account]');

const auditEntryHashInput = (
  event: Omit<AuditEventRecord, 'eventHash' | 'previousEventHash'> & { previousEventHash: string | null },
  normalizeUndefinedValues = true,
) => {
  const baseEvent = normalizeUndefinedValues ? removeUndefined(event) : event;
  const normalizedEvent =
    baseEvent && typeof baseEvent === 'object' && !Array.isArray(baseEvent)
      ? (baseEvent as Record<string, unknown>)
      : {};

  return canonicalize({
    ...normalizedEvent,
    previousEventHash: event.previousEventHash ?? null,
  });
};

const sanitizeTranscript = (value?: string): string => {
  if (!value) {
    return '';
  }

  return redactAccountId(
    value
      .replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[redacted-ssn]')
      .replace(/\+\d[\d -]{8,}\d/g, '[redacted-phone]')
      .replace(/\b\d{16}\b/g, '[redacted-card]')
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]')
      .trim(),
  );
};

export const verifyAuditTrail = (path?: string): { valid: boolean; details: { total: number; lastSequence: number } } => {
  const targetPath = normalizePath(path ?? appConfig.AUDIT_LOG_PATH);
  if (!targetPath) {
    return { valid: true, details: { total: 0, lastSequence: 0 } };
  }

  if (!existsSync(targetPath)) {
    return { valid: true, details: { total: 0, lastSequence: 0 } };
  }

  const raw = readFileSync(targetPath, 'utf8');
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  let prev: string | null = null;
  let expectedSequence: number | null = null;
  let count = 0;
  let lastSequence = -1;

  for (const line of lines) {
    let parsed: AuditEventRecord;
    try {
      parsed = JSON.parse(line) as AuditEventRecord;
    } catch {
      const safeSequence = expectedSequence === null ? -1 : expectedSequence - 1;
      return { valid: false, details: { total: count, lastSequence: safeSequence } };
    }

    const recordForHash = {
      eventId: parsed.eventId,
      eventVersion: parsed.eventVersion,
      createdAt: parsed.createdAt,
      sessionId: parsed.sessionId,
      eventType: parsed.eventType,
      actor: parsed.actor,
      outcome: parsed.outcome,
      intent: parsed.intent,
      decision: parsed.decision,
      turnId: parsed.turnId,
      details: parsed.details,
      sequence: parsed.sequence,
    };

    const payload = auditEntryHashInput({
      ...recordForHash,
      previousEventHash: parsed.previousEventHash ?? null,
    });
    const computedHash = hashValue(payload);
    const legacyHash = hashValue(
      auditEntryHashInput(
        {
          ...recordForHash,
          previousEventHash: parsed.previousEventHash ?? null,
        },
        false,
      ),
    );
    const hashMatches = parsed.eventHash === computedHash || parsed.eventHash === legacyHash;

    if (!hashMatches) {
      const safeSequence = expectedSequence === null ? -1 : expectedSequence - 1;
      return { valid: false, details: { total: count, lastSequence: safeSequence } };
    }

    const sequence = parsed.sequence;
    if (typeof sequence !== 'number' || !Number.isInteger(sequence)) {
      const safeSequence = expectedSequence === null ? -1 : expectedSequence - 1;
      return { valid: false, details: { total: count, lastSequence: safeSequence } };
    }

    if (expectedSequence === null) {
      expectedSequence = sequence;
    } else if (sequence !== expectedSequence) {
      const safeSequence = expectedSequence === null ? -1 : expectedSequence - 1;
      return { valid: false, details: { total: count, lastSequence: safeSequence } };
    }

    if (prev !== null && parsed.previousEventHash !== prev) {
      const safeSequence = expectedSequence === null ? -1 : expectedSequence - 1;
      return { valid: false, details: { total: count, lastSequence: safeSequence } };
    }

    prev = parsed.eventHash;
    count += 1;
    expectedSequence += 1;
    lastSequence = sequence;
  }

  return { valid: true, details: { total: count, lastSequence: lastSequence } };
};

const appendAuditEntry = (entry: Omit<AuditEventRecord, 'eventHash'>): AuditEventRecord => {
  const path = normalizePath(appConfig.AUDIT_LOG_PATH);
  if (!path) {
    return {
      ...entry,
      eventHash: '',
      previousEventHash: null,
    };
  }

  const eventHash = hashValue(auditEntryHashInput({ ...entry }));
  const fullEvent: AuditEventRecord = {
    ...entry,
    eventHash,
    previousEventHash: entry.previousEventHash,
  };

  const targetDir = dirname(path);
  if (!existsSync(targetDir)) {
    mkdirSync(targetDir, { recursive: true });
  }

  writeFileSync(path, `${JSON.stringify(fullEvent)}\n`, { flag: 'a' });
  return fullEvent;
};

export const readAuditTrail = (path?: string): AuditEventRecord[] => {
  const targetPath = normalizePath(path ?? appConfig.AUDIT_LOG_PATH);
  if (!targetPath || !existsSync(targetPath)) {
    return [];
  }

  const raw = readFileSync(targetPath, 'utf8');
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return lines
    .map((line) => {
      try {
        return JSON.parse(line) as AuditEventRecord;
      } catch {
        return null;
      }
    })
    .filter((item): item is AuditEventRecord => item !== null);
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
    initializeAuditState();
    const path = normalizePath(appConfig.AUDIT_LOG_PATH);
    const nextSequence = path ? auditState.sequence + 1 : 0;

    const safeEvent = {
      ...event,
      eventId: randomUUID(),
      eventVersion: 1,
      createdAt: new Date().toISOString(),
      sequence: path ? nextSequence : 0,
      previousEventHash: path ? (auditState.previousEventHash ?? ZERO_HASH) : null,
      details: normalizeDetails(event.details),
    };

    logger.info({ audit_event: safeEvent }, 'audit_event');

    if (!path) {
      return;
    }

    const appended = appendAuditEntry(safeEvent);
    auditState.sequence = appended.sequence;
    auditState.previousEventHash = appended.eventHash;
  } catch (error) {
    logger.warn(
      { err: (error as Error).message, sessionId: event.sessionId },
      'audit_event_write_failed',
    );
  }
};

export const auditSafeText = (input?: string): string => sanitizeTranscript(input || '');
