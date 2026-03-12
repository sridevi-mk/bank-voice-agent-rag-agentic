import { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { appConfig } from '../config/env.js';
import { logger } from '../logger.js';
import { prisma } from '../services/banking/dbClient.js';
import { resetDemoData } from '../data/demoData.js';
import {
  clearAllSessions,
  clearSession,
  listHighRiskSessions,
  listSessions,
} from '../state/sessionState.js';
import { PendingWriteAction } from '../state/sessionState.js';
import { readAuditTrail, verifyAuditTrail } from '../services/audit/auditLogger.js';
import { getRequestMetrics, resetRequestMetrics } from '../services/metrics/requestMetrics.js';

type OperatorSessionSummary = {
  sessionKey: string;
  lastActivityAt: string | null;
  lastIntent: string | null;
  recentRiskedWrites: number;
  hasPendingWrite: boolean;
};

type OperatorHighRiskAction = {
  sessionKey: string;
  intent: string;
  amount?: number;
  currency?: string;
  challengeAttempts?: number;
  challengeMaxAttempts?: number;
  cardId?: string;
  sourceAccountId?: string;
  beneficiary?: string;
};

const resolveLimit = (value: unknown): number => {
  const parsed = Number.parseInt(String(value || ''), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 100;
  }

  return Math.min(parsed, 500);
};

const getAuthToken = (request: { headers: Record<string, string | string[] | undefined> }): string | undefined => {
  const header = request.headers['x-operator-token'];
  if (Array.isArray(header)) {
    return header[0];
  }

  return header;
};

const validateOperatorAccess = (token: string | undefined): boolean => {
  if (!appConfig.OPERATOR_API_KEY) {
    return true;
  }

  return token === appConfig.OPERATOR_API_KEY;
};

const buildSummaryFromState = (
  sessionKey: string,
  state: {
    lastActivityAt?: string;
    lastIntent?: string;
    recentRiskedWrites?: number;
    pendingWrite?: {
      requiresChallenge?: boolean;
      amount?: number;
      currency?: string;
      challengeAttempts?: number;
      challengeMaxAttempts?: number;
      cardId?: string;
      sourceAccountId?: string;
      beneficiary?: string;
      intent?: string;
    };
  },
): OperatorSessionSummary => ({
  sessionKey,
  lastActivityAt: state.lastActivityAt ?? null,
  lastIntent: state.lastIntent ?? null,
  recentRiskedWrites: state.recentRiskedWrites ?? 0,
  hasPendingWrite: Boolean(state.pendingWrite),
});

const buildHighRiskSummary = (items: Array<{ sessionKey: string; state: { pendingWrite?: PendingWriteAction } }>) =>
  items
    .map(({ sessionKey, state }) => {
      const action = state.pendingWrite;
      if (!action) {
        return null;
      }

      const summary: OperatorHighRiskAction = {
        sessionKey,
        intent: action.intent,
      };

      if (action.intent === 'transfer_funds') {
        summary.amount = action.amount;
        summary.currency = action.currency;
        summary.sourceAccountId = action.sourceAccountId;
        summary.beneficiary = action.beneficiary;
      }

      if (action.intent === 'block_card') {
        summary.cardId = action.cardId;
      }

      summary.challengeAttempts = action.challengeAttempts;
      summary.challengeMaxAttempts = action.challengeMaxAttempts;

      return summary;
    })
    .filter((item): item is OperatorHighRiskAction => item !== null);

export const registerOperatorRoutes: FastifyPluginAsync = async (app) => {
  const ensureAuthorized = async (request: FastifyRequest, reply: FastifyReply) => {
    const token = getAuthToken(request);
    if (validateOperatorAccess(token)) {
      return;
    }

    logger.warn(
      {
        path: request.url,
        providedToken: token ? '[redacted]' : null,
      },
      'operator_unauthorized',
    );

    return reply.code(401).send({ error: 'unauthorized', message: 'Invalid operator token' });
  };

  app.get(
    '/ops/sessions',
    { preValidation: ensureAuthorized },
    async (request, _reply) => {
      const limit = resolveLimit((request.query as { limit?: string }).limit);
      const sessions = listSessions()
        .sort((a, b) => (b.state.lastActivityAt || '').localeCompare(a.state.lastActivityAt || ''))
        .slice(0, limit)
        .map(({ sessionKey, state }) => buildSummaryFromState(sessionKey, state));

      _reply.header('Content-Type', 'application/json');
      return {
        total: sessions.length,
        sessions,
      };
    },
  );

  app.get(
    '/ops/high-risk-actions',
    { preValidation: ensureAuthorized },
    async () => {
      const highRisk = listHighRiskSessions();
      return {
        total: highRisk.length,
        actions: buildHighRiskSummary(highRisk),
      };
    },
  );

  app.get(
    '/ops/audit/trail',
    { preValidation: ensureAuthorized },
    async (request, _reply) => {
      const query = request.query as { limit?: string };
      const limit = resolveLimit(query.limit);
      const trail = readAuditTrail().slice(-limit).reverse();
      const verification = verifyAuditTrail();

      return {
        ok: verification.valid,
        verification: {
          total: verification.details.total,
          lastSequence: verification.details.lastSequence,
        },
        count: trail.length,
        entries: trail,
      };
    },
  );

  app.get(
    '/ops/audit/verify',
    { preValidation: ensureAuthorized },
    async () => {
      const verification = verifyAuditTrail();
      return {
        ok: verification.valid,
        ...verification,
      };
    },
  );

  app.get('/ops/ping', { preValidation: ensureAuthorized }, async () => ({ ok: true, operatorView: true }));

  app.get(
    '/ops/metrics',
    { preValidation: ensureAuthorized },
    async () => {
      return {
        ok: true,
        metrics: getRequestMetrics(),
      };
    },
  );

  app.post(
    '/ops/metrics/reset',
    { preValidation: ensureAuthorized },
    async () => {
      resetRequestMetrics();
      return {
        ok: true,
        message: 'Request metrics reset.',
      };
    },
  );

  app.post(
    '/ops/reset-demo-data',
    { preValidation: ensureAuthorized },
    async (request, _reply) => {
      try {
        await resetDemoData(prisma);

        logger.info({ path: request.url }, 'ops_reset_demo_data_success');

        _reply.header('Content-Type', 'application/json');
        return {
          ok: true,
          message: 'Demo data reset to default seed values.',
        };
      } catch (error) {
        logger.error({ err: error as Error, path: request.url }, 'ops_reset_demo_data_failed');
        return _reply.code(500).send({
          ok: false,
          error: 'internal_server_error',
          message: 'Failed to reset demo data.',
        });
      }
    },
  );

  app.post(
    '/ops/clear-session',
    { preValidation: ensureAuthorized },
    async (request, _reply) => {
      const body = (request.body as { sessionKey?: string }) || {};
      const sessionKey = typeof body.sessionKey === 'string' ? body.sessionKey.trim() : '';

      if (!sessionKey) {
        clearAllSessions();
        logger.info({ path: request.url }, 'ops_clear_all_sessions');
        return {
          ok: true,
          message: 'All in-memory sessions cleared.',
        };
      }

      clearSession(sessionKey);
      logger.info({ path: request.url, sessionKey }, 'ops_clear_session');
      return {
        ok: true,
        message: `Session ${sessionKey} cleared.`,
      };
    },
  );
};
