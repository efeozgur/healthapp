import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { pool } from './db/pool.js';
import { runMigrations } from './db/migrate.js';

async function bootstrap(): Promise<void> {
  try {
    logger.info('Running database migrations…');
    await runMigrations();
  } catch (err) {
    logger.fatal({ err }, 'Migrations failed — refusing to start');
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, '🚀 Backend listening');
  });
  attachShutdown(server);
}

function attachShutdown(server: import('node:http').Server): void {
  function shutdown(signal: string): void {
    logger.info({ signal }, 'Shutting down gracefully');
    server.close(async (err) => {
      if (err) {
        logger.error({ err }, 'Error during server.close');
      }
      try {
        await pool.end();
        logger.info('DB pool closed');
      } catch (e) {
        logger.error({ err: e }, 'Error closing DB pool');
      }
      process.exit(err ? 1 : 0);
    });

    setTimeout(() => {
      logger.warn('Force exit after 10s');
      process.exit(1);
    }, 10_000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    logger.error({ reason }, 'Unhandled promise rejection');
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    shutdown('uncaughtException');
  });
}

bootstrap().catch((err) => {
  logger.fatal({ err }, 'Bootstrap failed');
  process.exit(1);
});

// Graceful shutdown is attached inside bootstrap() via attachShutdown().
