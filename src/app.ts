import Fastify, { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { appConfig } from './config/env.js';
import { logger } from './logger.js';
import { buildTwiml } from './services/tts/twiml.js';

const fallbackVoiceError = () =>
  buildTwiml(
    'I am unable to process that right now. Please try again.',
    `${appConfig.APP_WEBHOOK_BASE_URL}/voice/inbound`,
    true,
  );

const resolveRequestId = (request: FastifyRequest): string => {
  const header = request.headers['x-request-id'];
  if (Array.isArray(header)) {
    return header[0] || request.id;
  }

  if (typeof header === 'string' && header.trim().length > 0) {
    return header;
  }

  return request.id;
};

const isVoiceRequest = (request: FastifyRequest): boolean => request.url.startsWith('/voice/');

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: false });

  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_request, body, done) => {
      try {
        const rawBody = typeof body === 'string' ? body : body.toString();
        if (!rawBody) {
          done(null, {});
          return;
        }
        const data = new URLSearchParams(rawBody);
        const parsed = Object.fromEntries(data.entries());
        done(null, parsed);
      } catch (error) {
        logger.warn({ err: (error as Error).message }, 'formbody_parse_error');
        done(null, {});
      }
    },
  );

  app.get('/', async () => {
    return {
      status: 'ok',
      service: 'bank-voice-agent',
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/health', async () => {
    return {
      status: 'ok',
      service: 'bank-voice-agent',
      timestamp: new Date().toISOString(),
    };
  });

  app.setErrorHandler((error, _request, reply) => {
    const requestId = resolveRequestId(_request);
    logger.error({ err: error, reqId: requestId, path: _request.url }, 'Unhandled request error');

    if (isVoiceRequest(_request)) {
      reply.header('Content-Type', 'text/xml');
      reply.header('x-request-id', requestId);
      reply.code(500).send(fallbackVoiceError());
      return;
    }

    reply.status(500).send({
      error: 'internal_server_error',
      message: 'The service encountered an unexpected error.',
      requestId,
    });
  });

  app.addHook('onRequest', async (request, reply) => {
    const requestId = resolveRequestId(request);
    reply.header('x-request-id', requestId);
    logger.info({ reqId: requestId, path: request.url, method: request.method }, 'request_started');
  });

  app.addHook('onSend', async (request: FastifyRequest, reply: FastifyReply) => {
    if (!reply.getHeader('x-request-id')) {
      reply.header('x-request-id', resolveRequestId(request));
    }
  });

  return app;
}
