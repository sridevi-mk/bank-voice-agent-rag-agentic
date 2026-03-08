import { buildApp } from './app.js';
import { appConfig } from './config/env.js';
import { logger } from './logger.js';
import { registerOperatorRoutes } from './plugins/operator.routes.js';
import { registerVoiceRoutes } from './plugins/voice.routes.js';
import { registerWebRoutes } from './plugins/web.routes.js';

const start = async () => {
  try {
    logger.info(
      {
        service: 'bank-voice-agent',
        nodeEnv: appConfig.NODE_ENV,
        port: appConfig.PORT,
        host: appConfig.HOST,
      },
      'service_bootstrap_init',
    );

    const app = buildApp();
    app.register(registerVoiceRoutes);
    app.register(registerWebRoutes);
    app.register(registerOperatorRoutes);

    const url = await app.listen({
      port: appConfig.PORT,
      host: appConfig.HOST,
    });
    const displayHost = appConfig.HOST === '0.0.0.0' ? '127.0.0.1' : appConfig.HOST;
    const displayUrl = `http://${displayHost}:${appConfig.PORT}/web`;

    logger.info(
      {
        url,
        displayUrl,
        readyAt: new Date().toISOString(),
      },
      'service_ready',
    );
  } catch (error) {
    logger.fatal({ err: error as Error }, 'Failed to start server');
    process.exit(1);
  }
}

start();
