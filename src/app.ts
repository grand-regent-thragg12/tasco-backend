import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import routes from './routes';
import webhookRoutes from './routes/webhook.routes';
import { logger } from './utils/logger';
import { defaultRateLimiter } from './middleware/rateLimit.middleware';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.middleware';

export function createApp(): Express {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(pinoHttp({ logger }));
  app.use(defaultRateLimiter);

  // Webhook routes need the raw body for HMAC verification, so they're
  // mounted (with their own express.raw() parser) before the global
  // express.json() parser below ever touches the request body.
  app.use('/api/v1/webhooks', webhookRoutes);

  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/v1', routes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
