import pino from 'pino';
import { appConfig } from './config/env.js';

const createDevTransport = (): pino.TransportSingleOptions => ({
  target: 'pino-pretty',
  options: {
    colorize: true,
    translateTime: 'SYS:standard',
  },
});

const buildTransport = (): pino.TransportSingleOptions | undefined => {
  if (appConfig.NODE_ENV !== 'development') {
    return undefined;
  }

  return createDevTransport();
};

const createLogger = () => {
  const transport = buildTransport();

  if (!transport) {
    return pino({ level: appConfig.LOG_LEVEL });
  }

  try {
    return pino({
      level: appConfig.LOG_LEVEL,
      transport,
    });
  } catch {
    return pino({
      level: appConfig.LOG_LEVEL,
    });
  }
};

export const logger = createLogger();
