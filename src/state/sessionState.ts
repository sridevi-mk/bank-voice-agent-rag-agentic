export type RiskDecision = 'auto_approve' | 'challenge' | 'block';

export type PendingWriteAction =
  | {
      intent: 'transfer_funds';
      sourceAccountId: string;
      beneficiary: string;
      amount: number;
      currency: string;
      requiresChallenge?: boolean;
      challengeCode?: string;
      challengeAttempts?: number;
      challengeMaxAttempts?: number;
    }
  | {
      intent: 'block_card';
      cardId: string;
      requiresChallenge?: boolean;
      challengeCode?: string;
      challengeAttempts?: number;
      challengeMaxAttempts?: number;
    };

export type SessionState = {
  pendingWrite?: PendingWriteAction;
  pendingClarification?: {
    intent: 'get_balance' | 'get_recent_transactions' | 'card_status' | 'transfer_funds' | 'block_card';
    slots: {
      account_id: string | null;
      beneficiary: string | null;
      amount: number | null;
      card_id: string | null;
      currency: string | null;
    };
    missingSlots: string[];
    lastPrompt: string;
  };
  recentRiskedWrites?: number;
  lastRiskedWriteAt?: string;
  lastWriteIntent?: 'transfer_funds' | 'block_card';
  lastWriteAmount?: number;
  lastWriteBeneficiary?: string;
  lastActivityAt?: string;
  lastIntent?: string;
};

const sessions = new Map<string, SessionState>();

export const getSessionKey = (callSid?: string, from?: string): string => {
  const candidate = callSid?.trim() || from?.trim();
  return candidate?.length ? candidate : 'anonymous';
};

export const getSession = (key: string): SessionState => {
  const existing = sessions.get(key);
  if (!existing) {
    const created: SessionState = {};
    sessions.set(key, created);
    return created;
  }
  return existing;
};

export const setPendingWriteAction = (key: string, action: PendingWriteAction): void => {
  const state = getSession(key);
  state.pendingWrite = action;
  state.lastActivityAt = new Date().toISOString();
  state.lastIntent = action.intent;
};

export const getPendingWriteAction = (key: string): PendingWriteAction | undefined => {
  const state = getSession(key);
  return state.pendingWrite;
};

export const clearPendingWriteAction = (key: string): void => {
  const state = getSession(key);
  delete state.pendingWrite;
  state.lastActivityAt = new Date().toISOString();
  sessions.set(key, state);
};

export const setPendingClarification = (
  key: string,
  value: SessionState['pendingClarification'],
): void => {
  const state = getSession(key);
  state.pendingClarification = value;
  state.lastActivityAt = new Date().toISOString();
  sessions.set(key, state);
};

export const getPendingClarification = (key: string): SessionState['pendingClarification'] | undefined => {
  const state = getSession(key);
  return state.pendingClarification;
};

export const clearPendingClarification = (key: string): void => {
  const state = getSession(key);
  delete state.pendingClarification;
  state.lastActivityAt = new Date().toISOString();
  sessions.set(key, state);
};

export const clearSession = (key: string): void => {
  sessions.delete(key);
};

export const clearAllSessions = (): void => {
  sessions.clear();
};

export const touchSession = (key: string, updates?: Partial<SessionState>): void => {
  const state = getSession(key);
  state.lastActivityAt = new Date().toISOString();

  if (updates) {
    if (updates.lastIntent !== undefined) {
      state.lastIntent = updates.lastIntent;
    }

    if (updates.recentRiskedWrites !== undefined) {
      state.recentRiskedWrites = updates.recentRiskedWrites;
    }

    if (updates.lastRiskedWriteAt !== undefined) {
      state.lastRiskedWriteAt = updates.lastRiskedWriteAt;
    }

    if (updates.lastWriteIntent !== undefined) {
      state.lastWriteIntent = updates.lastWriteIntent;
    }

    if (updates.lastWriteAmount !== undefined) {
      state.lastWriteAmount = updates.lastWriteAmount;
    }

    if (updates.lastWriteBeneficiary !== undefined) {
      state.lastWriteBeneficiary = updates.lastWriteBeneficiary;
    }
  }

  sessions.set(key, state);
};

export const listSessions = (): Array<{ sessionKey: string; state: SessionState }> => {
  return Array.from(sessions.entries()).map(([sessionKey, state]) => ({
    sessionKey,
    state: { ...state },
  }));
};

export const listHighRiskSessions = (): Array<{ sessionKey: string; state: SessionState }> => {
  return listSessions().filter(({ state }) => state.pendingWrite?.requiresChallenge);
};
