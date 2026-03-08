import { OpenAI } from 'openai';
import { appConfig } from '../config/env.js';
import { orchestrationPrompt } from './prompts/system.js';
import { IntentResult, intentSchema } from './schemas/intent.js';

type OrchestratorDependency = {
  transcript: string;
};

const extractAccountIdFromTranscript = (transcript: string): string | null => {
  const normalized = transcript
    .toLowerCase()
    .replace(/\ba\s+c\s+c\b/g, 'acc')
    .replace(/\s+/g, ' ')
    .trim();

  const directMatch = normalized.match(/\bacc[-\s]*\d+\b/);
  if (directMatch) {
    const compact = directMatch[0].replace(/\s+/g, '').toLowerCase();
    return compact.startsWith('acc') ? compact.replace(/^acc-?/i, 'acc-') : compact;
  }

  const withLabel = normalized.match(/\b(?:account|account number|account no|acc|acct)\s*(?:number|no|:|is|:)?\s*(\d{3,})\b/);
  if (withLabel?.[1]) {
    return `acc-${withLabel[1]}`;
  }

  return null;
};

const fallbackResult = (transcript: string): IntentResult => {
  const text = transcript.toLowerCase();
  const accountIdMatch = extractAccountIdFromTranscript(text);
  const cardIdMatch = text.match(/\bcard-\d{3}\b/);
  const amountMatch = text.match(/(?:^|\s)(\d+(?:\.\d{1,2})?)(?=\s|$)/);
  const amountParsed = amountMatch ? Number(amountMatch[1]) : null;
  const beneficiaryMatch = text.match(/(?:to|for)\s+([a-z][a-z0-9\-\s]{1,30}?)(?:\s+(?:from|for|as|$)|\.|$)/);

  if (text.includes('balance')) {
    return {
      intent: 'get_balance',
      confidence: 0.78,
      slots: {
        account_id: accountIdMatch?.[0] ?? null,
        beneficiary: null,
        amount: null,
        currency: null,
        days: null,
        count: null,
        card_id: null,
        issue_type: null,
        topic: null,
      },
      missing_slots: [],
      risk_hint: { requires_confirmation: false, requires_challenge: false, reason: '' },
      next_action: 'execute_read',
      reply_for_user: accountIdMatch ? 'I can help with your balance request.' : 'I can check your balance. Which account do you want to check?',
    };
  }

  if (text.includes('transaction') || text.includes('statement')) {
    return {
      intent: 'get_recent_transactions',
      confidence: 0.74,
      slots: {
        account_id: accountIdMatch?.[0] ?? null,
        beneficiary: null,
        amount: null,
        currency: null,
        days: null,
        count: null,
        card_id: null,
        issue_type: null,
        topic: null,
      },
      missing_slots: accountIdMatch ? [] : ['account_id'],
      risk_hint: { requires_confirmation: false, requires_challenge: false, reason: '' },
      next_action: 'ask_clarify',
      reply_for_user: accountIdMatch ? 'I will check recent transactions for that account.' : 'I can help with recent transactions. Which account should I check?',
    };
  }

  if (text.includes('transfer') || text.includes('send')) {
    return {
      intent: 'transfer_funds',
      confidence: 0.86,
      slots: {
        account_id: accountIdMatch?.[0] ?? null,
        beneficiary: beneficiaryMatch?.[1]?.trim() || null,
        amount: amountParsed && amountParsed > 0 ? amountParsed : null,
        currency: 'USD',
        days: null,
        count: null,
        card_id: null,
        issue_type: null,
        topic: null,
      },
      missing_slots: [
        ...(!amountParsed || amountParsed <= 0 ? ['amount'] : []),
        ...(beneficiaryMatch?.[1] ? [] : ['beneficiary']),
        ...(!accountIdMatch ? ['account_id'] : []),
      ],
      risk_hint: { requires_confirmation: true, requires_challenge: true, reason: 'Write action' },
      next_action: 'ask_clarify',
      reply_for_user:
        accountIdMatch && beneficiaryMatch?.[1] && amountParsed && amountParsed > 0
          ? 'I have your transfer details. Please confirm to proceed.'
          : 'I can prepare a transfer. What amount and beneficiary should I use?',
    };
  }

  if (text.includes('block') && text.includes('card')) {
    return {
      intent: 'block_card',
      confidence: 0.85,
      slots: {
        account_id: null,
        beneficiary: null,
        amount: null,
        currency: null,
        days: null,
        count: null,
        card_id: cardIdMatch?.[0] ?? null,
        issue_type: null,
        topic: null,
      },
      missing_slots: cardIdMatch ? [] : ['card_id'],
      risk_hint: { requires_confirmation: true, requires_challenge: false, reason: 'Write action' },
      next_action: 'ask_clarify',
      reply_for_user: cardIdMatch ? 'I can help block that card. Please confirm.' : 'I can help block a card. Which card should I block?',
    };
  }

  if (text.includes('help') || text.includes('support') || text.includes('agent')) {
    return {
      intent: 'support',
      confidence: 0.74,
      slots: { account_id: null, beneficiary: null, amount: null, currency: null, days: null, count: null, card_id: null, issue_type: null, topic: 'general' },
      missing_slots: [],
      risk_hint: { requires_confirmation: false, requires_challenge: false, reason: '' },
      next_action: 'execute_read',
      reply_for_user: 'I can route you to support. A live representative is available in business hours.',
    };
  }

  return {
    intent: 'unknown',
    confidence: 0.32,
    slots: { account_id: null, beneficiary: null, amount: null, currency: null, days: null, count: null, card_id: null, issue_type: null, topic: null },
    missing_slots: [],
    risk_hint: { requires_confirmation: false, requires_challenge: false, reason: 'Unrecognized intent' },
    next_action: 'fallback',
    reply_for_user: 'I did not understand that. Please say your intent clearly, for example: check balance or transfer funds.',
  };
};

const parseStructuredOutput = (raw: string): IntentResult | null => {
  try {
    const rawText = raw.trim();
    const start = rawText.indexOf('{');
    const end = rawText.lastIndexOf('}');
    const candidate = start >= 0 && end > start ? rawText.slice(start, end + 1) : rawText;
    const parsed = intentSchema.safeParse(JSON.parse(candidate));

    if (!parsed.success) {
      return null;
    }

    return parsed.data;
  } catch {
    return null;
  }
};

type OllamaResultLike = {
  intent?: unknown;
  confidence?: unknown;
  slots?: unknown;
  missing_slots?: unknown;
  risk_hint?: unknown;
  next_action?: unknown;
  reply_for_user?: unknown;
};

type OllamaChatResponse = {
  message?: {
    content?: string;
  };
  response?: string;
};

const normalizeIntent = (value: unknown): IntentResult['intent'] => {
  if (typeof value !== 'string') {
    return 'unknown';
  }

  const normalized = value.toLowerCase().trim();
  const aliases: Record<string, IntentResult['intent']> = {
    balance_inquiry: 'get_balance',
    check_balance: 'get_balance',
    transactions: 'get_recent_transactions',
    transfer: 'transfer_funds',
  };

  if (normalized in aliases) {
    return aliases[normalized];
  }

  return (['get_balance', 'get_recent_transactions', 'card_status', 'transfer_funds', 'block_card', 'fraud_help', 'support', 'unknown', 'clarify'] as const).includes(normalized as IntentResult['intent'])
    ? (normalized as IntentResult['intent'])
    : 'unknown';
};

const normalizeSlots = (rawSlots: unknown): IntentResult['slots'] => {
  const slots = (rawSlots && typeof rawSlots === 'object' ? rawSlots : {}) as Record<string, unknown>;

  const normalizeString = (value: unknown): string | null => {
    if (typeof value !== 'string') {
      return null;
    }
    const text = value.trim();
    return text.length > 0 ? text : null;
  };

  const normalizeNumber = (value: unknown): number | null => {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      return value;
    }
    if (typeof value === 'string') {
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }
    return null;
  };

  const currency = normalizeString(slots.currency);
  const topic = normalizeString(slots.topic);

  return {
    account_id:
      normalizeString(slots.account_id) ||
      normalizeString(slots.account) ||
      normalizeString(slots.account_number) ||
      normalizeString(slots.account_type) ||
      null,
    beneficiary:
      normalizeString(slots.beneficiary) ||
      normalizeString(slots.payee) ||
      normalizeString(slots.beneficiary_name) ||
      null,
    amount: normalizeNumber(slots.amount),
    currency: currency === null ? null : currency.toUpperCase(),
    days: normalizeNumber(slots.days),
    count: normalizeNumber(slots.count),
    card_id: normalizeString(slots.card_id) || null,
    issue_type: normalizeString(slots.issue_type) || null,
    topic: topic || null,
  };
};

const normalizeMissingSlots = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((item) => (typeof item === 'string' ? item.trim().toLowerCase() : ''))
    .filter(Boolean)
    .map((item) => {
      if (item === 'account_number' || item === 'account_type' || item === 'account') {
        return 'account_id';
      }
      if (item === 'beneficiary_name') {
        return 'beneficiary';
      }
      return item;
    });
};

const normalizeRiskHint = (raw: unknown): IntentResult['risk_hint'] => {
  if (!raw || typeof raw !== 'object') {
    return {
      requires_confirmation: false,
      requires_challenge: false,
      reason: '',
    };
  }

  const candidate = raw as { requires_confirmation?: unknown; requires_challenge?: unknown; reason?: unknown };

  return {
    requires_confirmation: typeof candidate.requires_confirmation === 'boolean' ? candidate.requires_confirmation : false,
    requires_challenge: typeof candidate.requires_challenge === 'boolean' ? candidate.requires_challenge : false,
    reason: typeof candidate.reason === 'string' ? candidate.reason : '',
  };
};

const normalizeNextAction = (raw: unknown): IntentResult['next_action'] => {
  if (typeof raw !== 'string') {
    return 'fallback';
  }

  const action = raw.trim().toLowerCase();
  if (action === 'ask_clarify' || action === 'execute_read' || action === 'execute_write' || action === 'unsupported' || action === 'fallback') {
    return action as IntentResult['next_action'];
  }
  if (action.includes('clarif')) {
    return 'ask_clarify';
  }
  if (action.includes('read') || action.includes('check') || action.includes('info')) {
    return 'execute_read';
  }
  if (action.includes('write') || action.includes('execute')) {
    return 'execute_write';
  }

  return 'fallback';
};

const parseOllamaOutput = (raw: string): IntentResult | null => {
  let payload: OllamaResultLike;
  try {
    payload = JSON.parse(raw) as OllamaResultLike;
  } catch {
    return null;
  }

  const candidate = {
    intent: normalizeIntent(payload.intent),
    confidence: typeof payload.confidence === 'number' ? payload.confidence : 0.75,
    slots: normalizeSlots(payload.slots),
    missing_slots: normalizeMissingSlots(payload.missing_slots),
    risk_hint: normalizeRiskHint(payload.risk_hint),
    next_action: normalizeNextAction(payload.next_action),
    reply_for_user: typeof payload.reply_for_user === 'string' && payload.reply_for_user.trim() ? payload.reply_for_user.trim() : 'I can help with that request.',
  };

  const parsed = intentSchema.safeParse(candidate);
  if (!parsed.success) {
    return null;
  }

  return parsed.data;
};

const inferWithOllama = async (transcript: string): Promise<IntentResult | null> => {
  const response = await fetch(`${appConfig.OLLAMA_BASE_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: appConfig.OLLAMA_MODEL,
      stream: false,
      format: 'json',
      messages: [
        {
          role: 'system',
          content: `${orchestrationPrompt}\nReturn only JSON keys intent, confidence, slots, missing_slots, risk_hint, next_action, reply_for_user.`,
        },
        {
          role: 'user',
          content: `Classify this transcript: ${transcript}`,
        },
      ],
      options: {
        temperature: 0,
      },
    }),
  });

  if (!response.ok) {
    return null;
  }

  const payload = (await response.json()) as OllamaChatResponse;
  const raw = (payload.message?.content || payload.response || '').trim();

  if (!raw) {
    return null;
  }

  return parseStructuredOutput(raw) || parseOllamaOutput(raw);
};

const inferWithOpenAI = async (transcript: string): Promise<IntentResult | null> => {
  const client = new OpenAI({ apiKey: appConfig.OPENAI_API_KEY! });

  const completion = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    temperature: 0,
    messages: [
      {
        role: 'system',
        content: orchestrationPrompt,
      },
      {
        role: 'user',
        content: `Classify this transcript: ${transcript}`,
      },
    ],
    response_format: { type: 'json_object' },
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) {
    return null;
  }

  return parseStructuredOutput(raw);
};

export const analyzeVoiceRequest = async ({ transcript }: OrchestratorDependency): Promise<IntentResult> => {
  const normalized = transcript.trim();
  if (!normalized) {
    return {
      intent: 'clarify',
      confidence: 0.0,
      slots: {
        account_id: null,
        beneficiary: null,
        amount: null,
        currency: null,
        days: null,
        count: null,
        card_id: null,
        issue_type: null,
        topic: null,
      },
      missing_slots: ['input'],
      risk_hint: { requires_confirmation: false, requires_challenge: false, reason: 'No transcript' },
      next_action: 'ask_clarify',
      reply_for_user: 'I did not get that. Please say it again.',
    };
  }

  const localFallback = fallbackResult(normalized);
  if (localFallback.intent !== 'unknown' && localFallback.confidence >= 0.7) {
    return localFallback;
  }

  try {
    if (appConfig.OPENAI_API_KEY) {
      const openAIResult = await inferWithOpenAI(normalized);
      if (openAIResult) {
        return openAIResult;
      }
    }

    const ollamaResult = await inferWithOllama(normalized);
    if (ollamaResult) {
      return ollamaResult;
    }

    return fallbackResult(normalized);
  } catch {
    return fallbackResult(normalized);
  }
};
