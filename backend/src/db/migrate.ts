import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './pool.js';
import { logger } from '../config/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// In the compiled output, migrations live next to the bundled JS.
const MIGRATIONS_DIR = path.resolve(__dirname, 'migrations');

/**
 * Run all pending SQL migrations in `migrations/` in alphabetical order.
 * Each migration runs inside its own transaction. Applied versions are
 * recorded in `schema_migrations`.
 */
export async function runMigrations(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const files = (await fs.readdir(MIGRATIONS_DIR))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (files.length === 0) {
    logger.info('No migration files found');
    return;
  }

  const { rows } = await pool.query<{ version: string }>(
    'SELECT version FROM schema_migrations'
  );
  const applied = new Set(rows.map((r) => r.version));

  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    if (applied.has(version)) {
      logger.debug({ version }, 'Migration already applied');
      continue;
    }

    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
      await client.query('COMMIT');
      logger.info({ version }, '✅ Migration applied');
    } catch (err) {
      await client.query('ROLLBACK');
      logger.error({ err, version }, '❌ Migration failed');
      throw err;
    } finally {
      client.release();
    }
  }
}
