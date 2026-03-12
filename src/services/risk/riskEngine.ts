import { IntentResult } from '../../orchestrator/schemas/intent.js';
import { AUDIT_DECISION } from '../audit/auditLogger.js';

export const RISK_DECISION = {
  AUTO_APPROVE: AUDIT_DECISION.AUTO_APPROVE,
  CHALLENGE: AUDIT_DECISION.CHALLENGE,
  BLOCK: AUDIT_DECISION.BLOCK,
} as const;

export type RiskDecision = (typeof RISK_DECISION)[keyof typeof RISK_DECISION];

export type WriteRiskContext = {
  recentRiskedWrites?: number;
  lastRiskedWriteAt?: string | null;
  lastBeneficiary?: string | null;
  lastAmount?: number | null;
};

export type WriteRiskAssessment = {
  decision: RiskDecision;
  score: number;
  reason: string;
  challengeCode?: string;
};

const HIGH_RISK_THRESHOLD = 5000;
const CHALLENGE_THRESHOLD = 2000;
const SESSION_RISK_LIMIT = 5;
const RAPID_WRITE_WINDOW_MS = 45_000;
const BLACKLISTED_PHRASE = ['urgent', 'asap', 'instant'];
const RAPID_REPEATING_AMOUNT_DELTA = 0.25;
const RAPID_RETRY_SCORE_BONUS = 30;
const REPEATED_BENEFICIARY_SCORE_BONUS = 20;
const LOW_CONFIDENCE_THRESHOLD = 0.6;
const LOW_CONFIDENCE_BLOCK_THRESHOLD = 0.3;
const MAX_LOW_CONFIDENCE_SCORE = 95;

const defaultCode = '8392';

const containsHighRiskPhrase = (value?: string): boolean => {
  const normalized = (value ?? '').toLowerCase();
  return BLACKLISTED_PHRASE.some((phrase) => normalized.includes(phrase));
};

const normalizeBeneficiary = (beneficiary?: string | null): string | null => {
  const text = (beneficiary ?? '').trim().toLowerCase();
  if (!text) {
    return null;
  }

  return text.replace(/\s+/g, ' ');
};

const parseRiskTimestamp = (value?: string | null): number | null => {
  if (!value) {
    return null;
  }

  const millis = Date.parse(value);
  return Number.isNaN(millis) ? null : millis;
};

const isRapidRepeatWrite = (now: number, lastRiskedWriteAt?: string | null): boolean => {
  const parsedLast = parseRiskTimestamp(lastRiskedWriteAt);
  if (!parsedLast) {
    return false;
  }

  return now - parsedLast <= RAPID_WRITE_WINDOW_MS && now >= parsedLast;
};

const beneficiaryRepeated = (current?: string | null, previous?: string | null): boolean => {
  const currentNormalized = normalizeBeneficiary(current);
  const previousNormalized = normalizeBeneficiary(previous);
  return !!currentNormalized && !!previousNormalized && currentNormalized === previousNormalized;
};

const amountWithinSimilarBand = (current?: number | null, previous?: number | null): boolean => {
  const curr = typeof current === 'number' && Number.isFinite(current) ? current : null;
  const prev = typeof previous === 'number' && Number.isFinite(previous) ? previous : null;
  if (curr === null || prev === null || prev <= 0) {
    return false;
  }

  const diff = Math.abs(curr - prev) / prev;
  return diff <= RAPID_REPEATING_AMOUNT_DELTA;
};

export const assessWriteRisk = (analysis: IntentResult, context: WriteRiskContext = {}): WriteRiskAssessment => {
  const amount = analysis.slots.amount ?? 0;
  const beneficiary = analysis.slots.beneficiary ?? '';
  const recentRiskedWrites = context.recentRiskedWrites ?? 0;
  const now = Date.now();
  const rapidRepeat = isRapidRepeatWrite(now, context.lastRiskedWriteAt);
  const repeatedBeneficiary = beneficiaryRepeated(beneficiary, context.lastBeneficiary);
  const similarAmount = amountWithinSimilarBand(amount, context.lastAmount);
  const hasBeneficiary = normalizeBeneficiary(beneficiary) !== null;
  const confidence = analysis.confidence ?? 0;

  const scoreParts = {
    base: 15,
    confidencePenalty: 0,
    repetitionPenalty: 0,
    phrasePenalty: 0,
    highAmountPenalty: 0,
    sessionPenalty: 0,
  };

  if (analysis.intent === 'block_card') {
    if (recentRiskedWrites >= SESSION_RISK_LIMIT) {
      scoreParts.base = 95;
      return {
        decision: RISK_DECISION.BLOCK,
        score: 95,
        reason:
          'Too many write attempts in this session. Card block is temporarily blocked for security.',
      };
    }

    if (recentRiskedWrites >= Math.floor(SESSION_RISK_LIMIT / 2)) {
      scoreParts.base += RAPID_RETRY_SCORE_BONUS;
      return {
        decision: RISK_DECISION.CHALLENGE,
        score: Math.min(90, scoreParts.base),
        reason: 'Multiple recent write attempts require stronger verification.',
        challengeCode: defaultCode,
      };
    }

    return {
      decision: RISK_DECISION.AUTO_APPROVE,
      score: 20,
      reason: 'Card block request is low risk.',
    };
  }

  scoreParts.confidencePenalty =
    confidence < LOW_CONFIDENCE_THRESHOLD
      ? confidence < LOW_CONFIDENCE_BLOCK_THRESHOLD
        ? MAX_LOW_CONFIDENCE_SCORE
        : 25
      : 0;

  scoreParts.sessionPenalty =
    recentRiskedWrites >= Math.floor(SESSION_RISK_LIMIT * 0.6)
      ? 25
      : recentRiskedWrites >= Math.floor(SESSION_RISK_LIMIT * 0.4)
        ? 15
        : 0;

  scoreParts.repetitionPenalty = rapidRepeat ? RAPID_RETRY_SCORE_BONUS : 0;

  if (rapidRepeat && repeatedBeneficiary) {
    scoreParts.repetitionPenalty += REPEATED_BENEFICIARY_SCORE_BONUS;
    if (amount > 0 && (hasBeneficiary || similarAmount)) {
      scoreParts.repetitionPenalty += 10;
    }
  }

  if (containsHighRiskPhrase(beneficiary)) {
    scoreParts.phrasePenalty = 20;
  }

  if (amount >= CHALLENGE_THRESHOLD && amount < HIGH_RISK_THRESHOLD) {
    scoreParts.highAmountPenalty = Math.floor(amount / 400);
  }

  const score = Math.min(
    100,
    Math.max(
      0,
      scoreParts.base +
        scoreParts.confidencePenalty +
        scoreParts.repetitionPenalty +
        scoreParts.phrasePenalty +
        scoreParts.highAmountPenalty +
        scoreParts.sessionPenalty,
    ),
  );

  if (amount >= HIGH_RISK_THRESHOLD) {
    return {
      decision: RISK_DECISION.BLOCK,
      score: 100,
      reason: 'Transfer amount exceeds high-value policy.',
    };
  }

  if (score >= 95 || confidence < LOW_CONFIDENCE_BLOCK_THRESHOLD) {
    return {
      decision: RISK_DECISION.BLOCK,
      score,
      reason: 'Policy score is too high for safe automated execution.',
    };
  }

  if (
    score >= 70 ||
    amount >= CHALLENGE_THRESHOLD ||
    rapidRepeat ||
    repeatedBeneficiary ||
    containsHighRiskPhrase(beneficiary)
  ) {
    const reasons: string[] = [];
    if (score >= 70) {
      reasons.push('transaction risk score requires stronger verification');
    }
    if (rapidRepeat) {
      reasons.push('multiple quick write attempts');
    }
    if (repeatedBeneficiary) {
      reasons.push('repeated beneficiary pattern');
    }
    if (containsHighRiskPhrase(beneficiary)) {
      reasons.push('suspicious language');
    }

    return {
      decision: RISK_DECISION.CHALLENGE,
      score,
      reason: `Request requires challenge verification: ${reasons.join(', ')}.`,
      challengeCode: defaultCode,
    };
  }

  if (recentRiskedWrites >= Math.floor(SESSION_RISK_LIMIT * 0.5)) {
    return {
      decision: RISK_DECISION.CHALLENGE,
      score: score,
      reason:
        'This session has multiple write requests and requires additional verification before execution.',
      challengeCode: defaultCode,
    };
  }

  if (recentRiskedWrites >= SESSION_RISK_LIMIT) {
    return {
      decision: RISK_DECISION.BLOCK,
      score: 95,
      reason: 'You have too many high-risk operations in this session.',
    };
  }

  if (amount >= CHALLENGE_THRESHOLD || containsHighRiskPhrase(beneficiary)) {
    return {
      decision: RISK_DECISION.CHALLENGE,
      score: Math.min(90, 60 + Math.floor(amount / 200)),
      reason: 'Request requires stronger verification.',
      challengeCode: defaultCode,
    };
  }

  return {
    decision: RISK_DECISION.AUTO_APPROVE,
    score,
    reason: 'Low-risk policy profile.',
  };
};

export const isChallengeSatisfied = (transcript: string, challengeCode?: string): boolean => {
  const normalized = (transcript || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!challengeCode) {
    return false;
  }

  const plainCode = challengeCode.toLowerCase().replace(/[^a-z0-9]/g, '');
  return normalized.includes(`confirmcode${plainCode}`) || normalized.includes(plainCode);
};
