const normalizeDigitsToDigits = (value: string): string | null => {
  const compact = value.replace(/\s+/g, '');
  if (!/^\d{3,}$/.test(compact)) {
    return null;
  }

  return compact;
};

export const extractAccountId = (transcript: string): string | null => {
  const cleaned = transcript
    .toLowerCase()
    .replace(/\ba\s+c\s+c\b/g, 'acc')
    .replace(/\s+/g, ' ')
    .trim();

  const direct = cleaned.match(/\bacc[-\s]*(\d{3,})\b/);
  if (direct?.[1]) {
    const digits = normalizeDigitsToDigits(direct[1]);
    if (digits) {
      return digits;
    }
  }

  const withLabel = cleaned.match(
    /\b(?:account|account number|account no|account num|acct|acc)\s*(?:number|no|:|is|from|to|,|-)?\s*(\d{3,})\b/,
  );
  if (withLabel?.[1]) {
    const digits = normalizeDigitsToDigits(withLabel[1]);
    if (digits) {
      return digits;
    }
  }

  const afterKeyword = cleaned.match(/\b(?:for|of|from|account|transfer|send)\s+(\d{3,})\b/);
  if (afterKeyword?.[1]) {
    const digits = normalizeDigitsToDigits(afterKeyword[1]);
    if (digits && /\b(balance|transactions|transaction|statement|account|acct|transfer|send)\b/.test(cleaned)) {
      return digits;
    }
  }

  return null;
};
