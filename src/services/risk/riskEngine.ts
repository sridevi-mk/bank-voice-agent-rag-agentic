import { IntentResult } from '../../orchestrator/schemas/intent.js';
import { AUDIT_DECISION } from '../audit/auditLogger.js';

export const RISK_DECISION = {
  AUTO_APPROVE: AUDIT_DECISION.AUTO_APPROVE,
  CHALLENGE: AUDIT_DECISION.CHALLENGE,
  BLOCK: AUDIT_DECISION.BLOCK,
} as const;

export type RiskDecision = (typeof RISK_DECISION)[keyof typeof RISK_DECISION];

export type WriteRiskAssessment = {
  decision: RiskDecision;
  score: number;
  reason: string;
  challengeCode?: string;
};

const HIGH_RISK_THRESHOLD = 5000;
const CHALLENGE_THRESHOLD = 2000;
const BLACKLISTED_PHRASE = ['urgent', 'asap', 'instant'];

const defaultCode = '8392';

const containsHighRiskPhrase = (value?: string): boolean => {
  const normalized = (value ?? '').toLowerCase();
  return BLACKLISTED_PHRASE.some((phrase) => normalized.includes(phrase));
};

export const assessWriteRisk = (analysis: IntentResult): WriteRiskAssessment => {
  const amount = analysis.slots.amount ?? 0;
  const beneficiary = analysis.slots.beneficiary ?? '';

  if (amount >= HIGH_RISK_THRESHOLD) {
    return {
      decision: RISK_DECISION.BLOCK,
      score: 95,
      reason: 'Transfer amount exceeds high-value policy.',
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
    score: 20,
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
