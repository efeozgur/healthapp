import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { pinoHttp } from 'pino-http';

import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { pingDatabase } from './db/pool.js';
import { requestId } from './middleware/requestId.js';
import { localeMiddleware } from './middleware/locale.js';
import { errorHandler, NotFoundError } from './middleware/errorHandler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { categoriesRouter } from './modules/categories/categories.routes.js';
import { recordsRouter } from './modules/records/records.routes.js';
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { importExportRouter } from './modules/importExport/importExport.routes.js';

export function createApp(): express.Express {
  const app = express();

  // Trust first proxy (nginx) for correct client IPs and rate-limit
  app.set('trust proxy', 1);

  // 1) Request id (used in every log line and error envelope)
  app.use(requestId);

  // 2) Locale detection (used by error handler to translate messages)
  app.use(localeMiddleware);

  // 3) HTTP logging
  app.use(
    pinoHttp({
      logger,
      customProps: (req) => ({ requestId: (req as express.Request).requestId }),
      serializers: {
        req(req) {
          return { method: req.method, url: req.url, id: (req as express.Request).requestId };
        },
        res(res) {
          return { statusCode: res.statusCode };
        },
      },
    })
  );

  // 4) Security headers
  app.use(helmet());

  // 5) CORS
  const allowList = env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true); // server-to-server / curl
        if (allowList.includes(origin)) return cb(null, true);
        return cb(new Error(`CORS: origin ${origin} not allowed`));
      },
      credentials: true,
    })
  );

  // 6) Compression
  app.use(compression());

  // 7) Body parsing
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // 8) Global rate limit
  const globalLimiter = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'errors.RATE_LIMITED', message: 'Too many requests, please slow down.' } },
  });
  app.use('/api', globalLimiter);

  // ---- Health endpoints (public) ----
  app.get('/api/healthz', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  app.get('/api/readyz', async (_req, res, next) => {
    try {
      const dbUp = await pingDatabase();
      if (!dbUp) {
        res.status(503).json({ status: 'starting', db: 'down' });
        return;
      }
      res.json({ status: 'ok', db: 'up' });
    } catch (err) {
      next(err);
    }
  });

  // 9) Routes

  // ---- Routes ----
  app.get('/api', (_req, res) => {
    res.json({ name: 'health-tracker-api', version: '1.0.0' });
  });

  // Auth (register/login/refresh/logout/forgot/reset/me)
  app.use('/api/auth', authRouter);

  // Users (update own password, etc.)
  app.use('/api/users', usersRouter);

  // Categories
  app.use('/api/categories', categoriesRouter);

  // Records
  app.use('/api/records', recordsRouter);

  // Analytics
  app.use('/api/analytics', analyticsRouter);

  // Import / Export
  app.use('/api', importExportRouter);

  // 404 for unknown /api paths
  app.use('/api', (_req, _res, next) => {
    next(new NotFoundError('Endpoint'));
  });

  // Central error handler
  app.use(errorHandler);

  return app;
}
