const DANGEROUS_ACTION_TOKENS = [
  'transfer',
  'send',
  'pay',
  'paying',
  'card',
  'block',
  'unlock',
  'reset',
  'edit',
  'change',
  'close',
  'open',
  'enable',
  'disable',
];

const isAllowedRagIntent = (text: string): boolean => {
  const lowered = text.toLowerCase();
  return !DANGEROUS_ACTION_TOKENS.some((token) => lowered.includes(token));
};

export const validateReadOnlyResponse = (text: string): { allowed: boolean; reason?: string } => {
  if (isAllowedRagIntent(text)) {
    return { allowed: true };
  }
  return { allowed: false, reason: 'RAG/explainer paths are read-only and cannot suggest action verbs.' };
};
