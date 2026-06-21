import { createClient, type RedisClientType } from 'redis';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

type Getter<T> = () => Promise<T>;

let client: RedisClientType | null = null;
let connecting: Promise<void> | null = null;

async function getClient(): Promise<RedisClientType | null> {
  if (!env.REDIS_URL) return null;
  if (client) return client;
  if (connecting) {
    await connecting;
    return client;
  }
  connecting = (async () => {
    const c = createClient({ url: env.REDIS_URL });
    c.on('error', (err) => logger.error({ err }, 'Redis error'));
    await c.connect();
    client = c as RedisClientType;
    logger.info('Redis cache connected');
  })().catch((err) => {
    logger.warn({ err }, 'Redis unavailable — falling back to in-memory cache');
  });
  await connecting;
  connecting = null;
  return client;
}

// In-memory fallback (per-process, expires on TTL)
interface MemEntry {
  value: string;
  expiresAt: number;
}
const memCache = new Map<string, MemEntry>();

async function readCache(key: string): Promise<string | null> {
  const c = await getClient();
  if (c) {
    return c.get(key);
  }
  const entry = memCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    memCache.delete(key);
    return null;
  }
  return entry.value;
}

async function writeCache(key: string, value: string, ttlSeconds: number): Promise<void> {
  const c = await getClient();
  if (c) {
    await c.set(key, value, { EX: ttlSeconds });
    return;
  }
  memCache.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

/**
 * Cache-aside helper. Stores JSON-serialized result for ttlSeconds.
 * Cache misses run the getter and store the result.
 */
export async function cached<T>(
  key: string,
  ttlSeconds: number,
  getter: Getter<T>
): Promise<T> {
  const hit = await readCache(key);
  if (hit !== null) {
    try {
      return JSON.parse(hit) as T;
    } catch {
      // fall through and recompute
    }
  }
  const value = await getter();
  await writeCache(key, JSON.stringify(value), ttlSeconds);
  return value;
}
