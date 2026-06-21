/* eslint-disable no-console */
// Seed script — generates realistic weight + BMI history for a target user.
// Usage:
//   npx tsx src/db/seed.ts <email> <password> [days] [startWeight]
//
// Examples:
//   npx tsx src/db/seed.ts alice@test.com Alice1234 180 78
//
// If the user does not exist, it is registered first.

import 'dotenv/config';
import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { pool } from './pool.js';
import { env } from '../config/env.js';

async function ensureUser(email: string, password: string, displayName: string): Promise<number> {
  const existing = await pool.query<{ id: string }>(
    'SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL',
    [email]
  );
  if (existing.rowCount) return Number(existing.rows[0].id);

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  const inserted = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, display_name, locale)
     VALUES ($1, $2, $3, 'en') RETURNING id`,
    [email, passwordHash, displayName]
  );
  return Number(inserted.rows[0].id);
}

async function getOrCreateCategory(userId: number, name: string): Promise<number> {
  const existing = await pool.query<{ id: string }>(
    'SELECT id FROM categories WHERE user_id = $1 AND name = $2',
    [userId, name]
  );
  if (existing.rowCount) return Number(existing.rows[0].id);
  const inserted = await pool.query<{ id: string }>(
    'INSERT INTO categories (user_id, name, color, icon) VALUES ($1, $2, $3, $4) RETURNING id',
    [userId, name, '#10b981', 'activity']
  );
  return Number(inserted.rows[0].id);
}

function randomInRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

async function seed(): Promise<void> {
  const [email, password, daysArg, startWeightArg] = process.argv.slice(2);
  if (!email || !password) {
    console.error('Usage: tsx src/db/seed.ts <email> <password> [days] [startWeight]');
    process.exit(1);
  }
  const days = Number(daysArg ?? '180');
  const startWeight = Number(startWeightArg ?? '78');

  const userId = await ensureUser(email, password, email.split('@')[0] ?? 'seeded');
  const generalCat = await getOrCreateCategory(userId, 'General');

  // Seed weight trend: drift down ~5kg over `days`, with daily noise.
  const today = new Date();
  const records: Array<{
    recordDate: string;
    weight: number;
    height: number;
    notes: string;
  }> = [];

  const startHeight = 175;
  const totalDrop = 5; // kg
  for (let i = days; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const dateStr = d.toISOString().slice(0, 10);
    const progress = 1 - i / days;
    const trend = startWeight - totalDrop * progress;
    const noise = randomInRange(-0.4, 0.4);
    const weight = Math.max(40, +(trend + noise).toFixed(2));
    // Skip some days to simulate missed entries (~20% skip rate)
    if (Math.random() < 0.2) continue;
    records.push({
      recordDate: dateStr,
      weight,
      height: startHeight,
      notes: i === 0 ? 'Today' : i % 14 === 0 ? 'Monthly check-in' : '',
    });
  }

  console.log(`Seeding ${records.length} records for user ${userId} (${email})…`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Wipe existing seed records for this user first (idempotent reseed)
    await client.query('DELETE FROM records WHERE user_id = $1', [userId]);
    for (const r of records) {
      await client.query(
        `INSERT INTO records (user_id, record_date, height_cm, weight_kg, category_id, notes)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id, record_date, category_id) DO UPDATE
           SET weight_kg = EXCLUDED.weight_kg,
               height_cm = EXCLUDED.height_cm,
               notes     = EXCLUDED.notes,
               updated_at = now()`,
        [userId, r.recordDate, String(r.height), String(r.weight), generalCat, r.notes || null]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  console.log(`✅ Seeded ${records.length} records over ${days} days (category=General, height=${startHeight}cm).`);
  console.log(`   Weight: ${startWeight}kg → ~${(startWeight - totalDrop).toFixed(1)}kg with daily noise.`);
  await pool.end();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});

// Avoid tree-shake warning: randomBytes used to keep import live for future hashing helpers.
void randomBytes;
