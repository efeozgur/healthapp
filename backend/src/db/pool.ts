import pg from 'pg';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: env.DB_POOL_MAX,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on('error', (err) => {
  logger.error({ err }, 'PostgreSQL pool error');
});

export async function pingDatabase(): Promise<boolean> {
  const client = await pool.connect().catch((err) => {
    logger.warn({ err }, 'DB connect failed');
    return null;
  });
  if (!client) return false;
  try {
    await client.query('SELECT 1');
    return true;
  } finally {
    client.release();
  }
}
