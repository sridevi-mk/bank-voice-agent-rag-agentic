import { z } from 'zod';

export const confidenceSchema = z.number().min(0).max(1);
export const NEXT_ACTION_TYPES = [
  'ask_clarify',
  'execute_read',
  'execute_write',
  'unsupported',
  'fallback',
] as const;

export const intentSchema = z.object({
  intent: z.enum([
    'get_balance',
    'get_recent_transactions',
    'card_status',
    'transfer_funds',
    'block_card',
    'fraud_help',
    'support',
    'unknown',
    'clarify',
  ]),
  confidence: confidenceSchema,
  slots: z
    .object({
      account_id: z.string().trim().min(1).nullable().default(null),
      beneficiary: z.string().trim().min(1).nullable().default(null),
      amount: z
        .number()
        .positive()
        .nullable()
        .default(null),
      currency: z.string().trim().length(3).nullable().default(null),
      days: z.number().int().positive().nullable().default(null),
      count: z.number().int().positive().nullable().default(null),
      card_id: z.string().trim().min(1).nullable().default(null),
      issue_type: z.string().trim().min(1).nullable().default(null),
      topic: z.string().trim().min(1).nullable().default(null),
    })
    .default({
      account_id: null,
      beneficiary: null,
      amount: null,
      currency: null,
      days: null,
      count: null,
      card_id: null,
      issue_type: null,
      topic: null,
    }),
  missing_slots: z.array(z.string()).default([]),
  risk_hint: z.object({
    requires_confirmation: z.boolean().default(false),
    requires_challenge: z.boolean().default(false),
    reason: z.string().default(''),
  }),
  next_action: z.enum(NEXT_ACTION_TYPES).default('fallback'),
  reply_for_user: z.string().trim().min(1),
});

export type NextAction = (typeof NEXT_ACTION_TYPES)[number];
export type IntentResult = z.infer<typeof intentSchema>;
