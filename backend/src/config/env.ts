import 'dotenv/config';
import { z } from 'zod';

// In test mode, skip dotenv so test setup files can fully control env.
if (process.env.NODE_ENV !== 'test') {
  // already loaded via 'dotenv/config' import above
}

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // Database
  DATABASE_URL: z.string().url().or(z.string().regex(/^postgres(ql)?:\/\//)),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),

  // Auth
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

  // CORS / cookies
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost'),
  COOKIE_DOMAIN: z.string().optional().default(''),
  COOKIE_SECURE: z
    .union([z.literal('true'), z.literal('false')])
    .transform((v) => v === 'true')
    .default('true'),

  // Rate limit
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),

  // Redis (optional in dev — falls back to in-memory limiter)
  REDIS_URL: z.string().optional(),

  // Public URL (used in emails)
  APP_PUBLIC_URL: z.string().url().default('http://localhost'),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  if (process.env.NODE_ENV === 'test') {
    // Tests are responsible for providing the required env via setupFiles.
    // If something is still missing, surface it as a thrown error rather
    // than killing the worker (so jest can report multiple failures).
    throw new Error(
      'Invalid env in test mode: ' + JSON.stringify(parsed.error.flatten().fieldErrors)
    );
  }
  // eslint-disable-next-line no-console
  console.error('❌ Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export type Env = z.infer<typeof EnvSchema>;
