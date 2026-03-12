import { IntentResult } from './schemas/intent.js';

export type AgentTool =
  | 'get_balance'
  | 'get_recent_transactions'
  | 'card_status'
  | 'transfer_funds'
  | 'block_card'
  | 'support';

export type PlanKind =
  | 'execute'
  | 'clarify'
  | 'knowledge'
  | 'blocked';

export type PlanPolicy = {
  kind: PlanKind;
  intent: IntentResult['intent'];
  tool?: AgentTool;
  requiredSlots: string[];
  guardrail?: string;
};

export type ExecutionNextAction = 'ask_clarify' | 'execute_read' | 'execute_write' | 'fallback';

export type AgentExecutionContract = {
  plan: PlanPolicy;
  requiredSlots: string[];
  requiredByPlan: string[];
  nextAction: ExecutionNextAction;
  selectedTool: AgentTool | null;
};

const investmentPatterns = [
  'investment',
  'invest',
  'stock',
  'crypto',
  'trading',
  'portfolio',
  'market',
  'advisor',
  'recommend',
  'should i',
  'should we',
];

const isInvestmentAdviceQuery = (transcript: string): boolean => {
  const normalized = transcript.toLowerCase();
  return investmentPatterns.some((pattern) => normalized.includes(pattern));
};

const requiredSlotsByIntent: Record<IntentResult['intent'], string[]> = {
  get_balance: ['account_id'],
  get_recent_transactions: ['account_id'],
  card_status: ['card_id'],
  transfer_funds: ['account_id', 'beneficiary', 'amount'],
  block_card: ['card_id'],
  fraud_help: [],
  support: [],
  unknown: [],
  clarify: [],
};

export const buildAgentPlan = (analysis: IntentResult, transcript: string): PlanPolicy => {
  if (isInvestmentAdviceQuery(transcript) && (analysis.intent === 'unknown' || analysis.intent === 'clarify')) {
    return {
      kind: 'blocked',
      intent: analysis.intent,
      guardrail: 'investment_advice_forbidden',
      requiredSlots: [],
    };
  }

  if (analysis.intent === 'get_balance' || analysis.intent === 'get_recent_transactions' || analysis.intent === 'card_status') {
    return {
      kind: 'execute',
      intent: analysis.intent,
      tool: analysis.intent,
      requiredSlots: requiredSlotsByIntent[analysis.intent],
    };
  }

  if (analysis.intent === 'transfer_funds' || analysis.intent === 'block_card') {
    return {
      kind: 'execute',
      intent: analysis.intent,
      tool: analysis.intent,
      requiredSlots: requiredSlotsByIntent[analysis.intent],
    };
  }

  if (analysis.intent === 'support' || analysis.intent === 'fraud_help') {
    return {
      kind: 'execute',
      intent: analysis.intent,
      tool: 'support',
      requiredSlots: requiredSlotsByIntent[analysis.intent],
    };
  }

  if (analysis.intent === 'unknown') {
    return {
      kind: 'knowledge',
      intent: analysis.intent,
      requiredSlots: [],
    };
  }

  if (analysis.next_action === 'ask_clarify') {
    return {
      kind: 'clarify',
      intent: analysis.intent,
      requiredSlots: requiredSlotsByIntent[analysis.intent] ?? [],
    };
  }

  return {
    kind: 'knowledge',
    intent: analysis.intent,
    requiredSlots: requiredSlotsByIntent[analysis.intent] ?? [],
  };
};

export const buildExecutionContract = (
  analysis: IntentResult,
  resolvedMissingSlots: string[],
  transcript: string,
): AgentExecutionContract => {
  const plan = buildAgentPlan(analysis, transcript);
  const requiredSlots = [...new Set([...resolvedMissingSlots])];

  if (requiredSlots.length > 0) {
    return {
      plan,
      requiredSlots,
      requiredByPlan: plan.requiredSlots,
      nextAction: 'ask_clarify',
      selectedTool: null,
    };
  }

  if (plan.kind === 'execute') {
    const selectedTool = plan.tool ?? null;
    if (selectedTool && ['get_balance', 'get_recent_transactions', 'card_status'].includes(selectedTool)) {
      return {
        plan,
        requiredSlots,
        requiredByPlan: plan.requiredSlots,
        nextAction: 'execute_read',
        selectedTool,
      };
    }

    if (selectedTool && ['transfer_funds', 'block_card'].includes(selectedTool)) {
      return {
        plan,
        requiredSlots,
        requiredByPlan: plan.requiredSlots,
        nextAction: 'execute_write',
        selectedTool,
      };
    }
  }

  if (plan.kind === 'clarify') {
    return {
      plan,
      requiredSlots,
      requiredByPlan: plan.requiredSlots,
      nextAction: 'ask_clarify',
      selectedTool: null,
    };
  }

  return {
    plan,
    requiredSlots,
    requiredByPlan: plan.requiredSlots,
    nextAction: 'fallback',
    selectedTool: null,
  };
};
