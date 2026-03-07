export type TwilioWebhookBody = {
  SpeechResult?: string;
  speechResult?: string;
};

export const extractTranscriptFromTwilio = (body?: Record<string, unknown>): string | null => {
  if (!body) {
    return null;
  }

  const raw =
    (body as TwilioWebhookBody).SpeechResult ||
    (body as TwilioWebhookBody).speechResult ||
    null;

  if (typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
};
