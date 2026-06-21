// Mock for `pg` pool. Exposes a `state` object the tests can poke at and a
// `setHandler` to register a per-query response function.

import { jest } from '@jest/globals';

export interface MockState {
  users: Array<{
    id: number;
    email: string;
    password_hash: string;
    display_name: string;
    locale: 'tr' | 'en';
    theme: 'light' | 'dark' | 'system';
    units: 'metric' | 'imperial';
    created_at: Date;
    deleted_at: Date | null;
  }>;
  refreshTokens: Array<{
    id: number;
    user_id: number;
    token_hash: string;
    user_agent: string | null;
    ip: string | null;
    created_at: Date;
    expires_at: Date;
    revoked_at: Date | null;
    replaced_by_id: number | null;
  }>;
  categories: Array<{
    id: number;
    user_id: number;
    name: string;
    color: string | null;
    icon: string | null;
  }>;
  records: Array<{
    id: number;
    user_id: number;
    record_date: Date;
    height_cm: string | null;
    weight_kg: string | null;
    bmi: string | null;
    category_id: number | null;
    metrics: Record<string, unknown>;
    notes: string | null;
    created_at: Date;
    updated_at: Date;
  }>;
  resetTokens: Array<{
    id: number;
    user_id: number;
    token_hash: string;
    expires_at: Date;
    used_at: Date | null;
  }>;
  // monotonically increasing id counters
  nextId: { users: number; refreshTokens: number; categories: number; records: number; resetTokens: number };
}

export const state: MockState = {
  users: [],
  refreshTokens: [],
  categories: [],
  records: [],
  resetTokens: [],
  nextId: { users: 1, refreshTokens: 1, categories: 1, records: 1, resetTokens: 1 },
};

export function resetState(): void {
  state.users = [];
  state.refreshTokens = [];
  state.categories = [];
  state.records = [];
  state.resetTokens = [];
  state.nextId = { users: 1, refreshTokens: 1, categories: 1, records: 1, resetTokens: 1 };
}

/**
 * Route an incoming SQL string to a mock handler. The default handler falls
 * back to interpreting a tiny SQL DSL so most queries "just work" without
 * a per-test handler. Tests can override by setting `handler` for a SQL
 * fragment.
 */
type RowBag = Record<string, unknown>;
type QueryHandler = (params: unknown[]) => { rows: RowBag[]; rowCount: number };

let handler: QueryHandler | null = null;

export function setHandler(h: QueryHandler | null): void {
  handler = h;
}

function match(sql: string, pattern: RegExp): RegExpMatchArray | null {
  return sql.match(pattern);
}

function defaultHandler(sql: string, params: unknown[]): { rows: RowBag[]; rowCount: number } {
  const trimmed = sql.replace(/\s+/g, ' ').trim();

  // SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL
  let m = match(trimmed, /SELECT id FROM users WHERE email = \$(\d+) AND deleted_at IS NULL/i);
  if (m) {
    const email = params[Number(m[1]) - 1];
    const u = state.users.find((x) => x.email === email && !x.deleted_at);
    return { rows: u ? [{ id: u.id }] : [], rowCount: u ? 1 : 0 };
  }

  // SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL
  m = match(trimmed, /SELECT id FROM users WHERE id = \$(\d+) AND deleted_at IS NULL/i);
  if (m) {
    const id = Number(params[Number(m[1]) - 1]);
    const u = state.users.find((x) => x.id === id && !x.deleted_at);
    return { rows: u ? [{ id: u.id }] : [], rowCount: u ? 1 : 0 };
  }

  // INSERT INTO users (...)
  m = match(trimmed, /^INSERT INTO users/i);
  if (m) {
    const [email, password_hash, display_name, locale] = params as [string, string, string, 'tr' | 'en'];
    const id = state.nextId.users++;
    const u = {
      id,
      email,
      password_hash,
      display_name,
      locale,
      theme: 'system' as const,
      units: 'metric' as const,
      created_at: new Date(),
      deleted_at: null,
    };
    state.users.push(u);
    return { rows: [u as unknown as RowBag], rowCount: 1 };
  }

  // SELECT * FROM users WHERE id = $1  (login / getUserById)
  m = match(trimmed, /SELECT \* FROM users WHERE id = \$(\d+)/i);
  if (m) {
    const id = Number(params[Number(m[1]) - 1]);
    const u = state.users.find((x) => x.id === id);
    return { rows: u ? [u as unknown as RowBag] : [], rowCount: u ? 1 : 0 };
  }

  // SELECT id, email, password_hash, display_name, locale, theme, units, created_at, deleted_at FROM users WHERE email = $1 AND deleted_at IS NULL
  m = match(trimmed, /SELECT id, email, password_hash, display_name, locale, theme, units, created_at, deleted_at FROM users WHERE email = \$(\d+) AND deleted_at IS NULL/i);
  if (m) {
    const email = params[Number(m[1]) - 1];
    const u = state.users.find((x) => x.email === email && !x.deleted_at);
    return { rows: u ? [u as unknown as RowBag] : [], rowCount: u ? 1 : 0 };
  }

  // SELECT FROM users WHERE id = $1  (generic - getUserById)
  m = match(trimmed, /SELECT .* FROM users WHERE id = \$(\d+) AND deleted_at IS NULL/i);
  if (m) {
    const id = Number(params[Number(m[1]) - 1]);
    const u = state.users.find((x) => x.id === id && !x.deleted_at);
    return { rows: u ? [u as unknown as RowBag] : [], rowCount: u ? 1 : 0 };
  }

  // SELECT id, name, color, icon FROM categories WHERE user_id = $1
  m = match(trimmed, /SELECT id, name, color, icon FROM categories WHERE user_id = \$(\d+)/i);
  if (m) {
    const userId = Number(params[Number(m[1]) - 1]);
    const rows = state.categories.filter((c) => c.user_id === userId);
    return { rows: rows as unknown as RowBag[], rowCount: rows.length };
  }

  // SELECT id, name FROM categories WHERE user_id = $1
  m = match(trimmed, /SELECT id, name FROM categories WHERE user_id = \$(\d+)/i);
  if (m) {
    const userId = Number(params[Number(m[1]) - 1]);
    const rows = state.categories.filter((c) => c.user_id === userId).map((c) => ({ id: c.id, name: c.name }));
    return { rows: rows as unknown as RowBag[], rowCount: rows.length };
  }

  // SELECT id FROM categories WHERE id = $1 AND user_id = $2
  m = match(trimmed, /SELECT id FROM categories WHERE id = \$(\d+) AND user_id = \$(\d+)/i);
  if (m) {
    const id = Number(params[Number(m[1]) - 1]);
    const userId = Number(params[Number(m[2]) - 1]);
    const c = state.categories.find((x) => x.id === id && x.user_id === userId);
    return { rows: c ? [{ id: c.id }] : [], rowCount: c ? 1 : 0 };
  }

  // INSERT INTO categories (...)
  m = match(trimmed, /^INSERT INTO categories/i);
  if (m) {
    const [user_id, name] = params as [number, string];
    const id = state.nextId.categories++;
    const c = { id, user_id, name, color: null, icon: null };
    state.categories.push(c);
    return { rows: [c as unknown as RowBag], rowCount: 1 };
  }

  // SELECT id, token_hash FROM refresh_tokens WHERE id = $1 AND revoked_at IS NULL
  m = match(trimmed, /SELECT .* FROM refresh_tokens WHERE id = \$(\d+) AND revoked_at IS NULL/i);
  if (m) {
    const id = Number(params[Number(m[1]) - 1]);
    const t = state.refreshTokens.find((x) => x.id === id && !x.revoked_at);
    return { rows: t ? [t as unknown as RowBag] : [], rowCount: t ? 1 : 0 };
  }

  // INSERT INTO refresh_tokens
  m = match(trimmed, /^INSERT INTO refresh_tokens/i);
  if (m) {
    const [user_id, token_hash, user_agent, ip, expires_at] = params as [number, string, string | null, string | null, Date];
    const id = state.nextId.refreshTokens++;
    const t = { id, user_id, token_hash, user_agent, ip, created_at: new Date(), expires_at, revoked_at: null, replaced_by_id: null };
    state.refreshTokens.push(t);
    return { rows: [{ id } as unknown as RowBag], rowCount: 1 };
  }

  // UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1
  m = match(trimmed, /UPDATE refresh_tokens SET revoked_at = now\(\) WHERE id = \$(\d+)/i);
  if (m) {
    const id = Number(params[Number(m[1]) - 1]);
    const t = state.refreshTokens.find((x) => x.id === id);
    if (t) t.revoked_at = new Date();
    return { rows: [], rowCount: t ? 1 : 0 };
  }

  // UPDATE refresh_tokens SET revoked_at = now(), replaced_by_id = $N WHERE id = $M
  m = match(trimmed, /UPDATE refresh_tokens SET .*replaced_by_id = \$(\d+).* WHERE id = \$(\d+)/i);
  if (m) {
    const replacedBy = Number(params[Number(m[1]) - 1]);
    const id = Number(params[Number(m[2]) - 1]);
    const t = state.refreshTokens.find((x) => x.id === id);
    if (t) {
      t.revoked_at = new Date();
      t.replaced_by_id = replacedBy;
    }
    return { rows: [], rowCount: t ? 1 : 0 };
  }

  // UPDATE users SET theme = $1 WHERE id = $2
  m = match(trimmed, /UPDATE users SET theme = \$(\d+) WHERE id = \$(\d+)/i);
  if (m) {
    const theme = params[Number(m[1]) - 1] as 'light' | 'dark' | 'system';
    const id = Number(params[Number(m[2]) - 1]);
    const u = state.users.find((x) => x.id === id);
    if (u) u.theme = theme;
    return { rows: [], rowCount: u ? 1 : 0 };
  }

  // SELECT COUNT(*) FROM records WHERE user_id = $1 (BEFORE generic SELECT FROM records)
  m = match(trimmed, /SELECT COUNT\(\*\)::text AS count FROM records WHERE user_id = \$(\d+)/i);
  if (m) {
    const userId = Number(params[Number(m[1]) - 1]);
    const count = state.records.filter((r) => r.user_id === userId).length;
    return { rows: [{ count: String(count) }], rowCount: 1 };
  }

  // SELECT id FROM records WHERE id = $1 AND user_id = $2
  m = match(trimmed, /SELECT id FROM records WHERE id = \$(\d+) AND user_id = \$(\d+)/i);
  if (m) {
    const id = Number(params[Number(m[1]) - 1]);
    const userId = Number(params[Number(m[2]) - 1]);
    const r = state.records.find((x) => x.id === id && x.user_id === userId);
    return { rows: r ? [{ id: r.id }] : [], rowCount: r ? 1 : 0 };
  }

  // INSERT INTO records
  m = match(trimmed, /^INSERT INTO records/i);
  if (m) {
    // Determine which columns this INSERT uses by looking at the column list.
    const colList = trimmed.match(/INSERT INTO records \(([^)]+)\)/i)?.[1] ?? '';
    const cols = colList.split(',').map((s) => s.trim());
    const idx = (name: string): number => cols.indexOf(name);
    const user_id = Number(params[idx('user_id')]);
    const record_date = new Date(params[idx('record_date')] as string);
    const height_cm = (params[idx('height_cm')] ?? null) as string | null;
    const weight_kg = (params[idx('weight_kg')] ?? null) as string | null;
    const category_id = params[idx('category_id')] != null ? Number(params[idx('category_id')]) : null;
    const notes = (params[idx('notes')] ?? null) as string | null;
    const metricsRaw = params[idx('metrics')];
    let metrics: Record<string, unknown> = {};
    if (typeof metricsRaw === 'string' && metricsRaw.length > 0) {
      try { metrics = JSON.parse(metricsRaw) as Record<string, unknown>; } catch { metrics = {}; }
    }
    const id = state.nextId.records++;
    // mock BMI = weight / (height/100)^2
    let bmi: string | null = null;
    if (height_cm && weight_kg) {
      const h = Number(height_cm) / 100;
      const w = Number(weight_kg);
      bmi = (w / (h * h)).toFixed(1);
    }
    const r = { id, user_id, record_date, height_cm, weight_kg, bmi, category_id, metrics, notes, created_at: new Date(), updated_at: new Date() };
    state.records.push(r);
    return { rows: [r as unknown as RowBag], rowCount: 1 };
  }

  // SELECT FROM records WHERE user_id = $1 ... ORDER BY ...
  m = match(trimmed, /SELECT .* FROM records .*user_id = \$(\d+)/i);
  if (m) {
    const userId = Number(params[Number(m[1]) - 1]);
    // Export query: returns aliased columns (recordDate/weightKg/etc) — use a
    // different row shape so the CSV/JSON serializer gets the friendly names.
    const isExport = /AS "recordDate"/i.test(trimmed);
    const rows = state.records
      .filter((r) => r.user_id === userId)
      .sort((a, b) => b.record_date.getTime() - a.record_date.getTime() || b.id - a.id)
      .map((r) => {
        if (!isExport) {
          return {
            id: r.id,
            user_id: r.user_id,
            record_date: r.record_date,
            height_cm: r.height_cm,
            weight_kg: r.weight_kg,
            bmi: r.bmi,
            category_id: r.category_id,
            metrics: r.metrics,
            notes: r.notes,
            created_at: r.created_at,
            updated_at: r.updated_at,
          };
        }
        return {
          recordDate: r.record_date.toISOString().slice(0, 10),
          heightCm: r.height_cm,
          weightKg: r.weight_kg,
          bmi: r.bmi,
          categoryName: r.category_id
            ? state.categories.find((c) => c.id === r.category_id)?.name ?? null
            : null,
          notes: r.notes,
        };
      });
    return { rows: rows as unknown as RowBag[], rowCount: rows.length };
  }

  // DELETE FROM records WHERE user_id = $1  (used by replace-mode import)
  m = match(trimmed, /^DELETE FROM records WHERE user_id = \$(\d+)$/i);
  if (m) {
    const userId = Number(params[Number(m[1]) - 1]);
    const before = state.records.length;
    state.records = state.records.filter((r) => r.user_id !== userId);
    return { rows: [], rowCount: before - state.records.length };
  }

  // DELETE FROM records WHERE user_id = $1 AND id = ANY($2::bigint[])
  m = match(trimmed, /DELETE FROM records WHERE user_id = \$(\d+) AND id = ANY\(\$(\d+)::bigint\[\]\)/i);
  if (m) {
    const userId = Number(params[Number(m[1]) - 1]);
    const ids = params[Number(m[2]) - 1] as number[];
    let count = 0;
    state.records = state.records.filter((r) => {
      if (r.user_id === userId && ids.includes(r.id)) {
        count++;
        return false;
      }
      return true;
    });
    return { rows: [], rowCount: count };
  }

  // DELETE FROM records WHERE id = $1 AND user_id = $2
  m = match(trimmed, /DELETE FROM records WHERE id = \$(\d+) AND user_id = \$(\d+)/i);
  if (m) {
    const id = Number(params[Number(m[1]) - 1]);
    const userId = Number(params[Number(m[2]) - 1]);
    const before = state.records.length;
    state.records = state.records.filter((r) => !(r.id === id && r.user_id === userId));
    return { rows: [], rowCount: before - state.records.length };
  }

  // UPDATE users SET deleted_at = now() WHERE id = $1
  m = match(trimmed, /UPDATE users SET deleted_at = now\(\) WHERE id = \$(\d+)/i);
  if (m) {
    const id = Number(params[Number(m[1]) - 1]);
    const u = state.users.find((x) => x.id === id);
    if (u) u.deleted_at = new Date();
    return { rows: [], rowCount: u ? 1 : 0 };
  }

  // UPDATE users SET password_hash = $1 WHERE id = $2
  m = match(trimmed, /UPDATE users SET password_hash = \$(\d+) WHERE id = \$(\d+)/i);
  if (m) {
    const hash = params[Number(m[1]) - 1] as string;
    const id = Number(params[Number(m[2]) - 1]);
    const u = state.users.find((x) => x.id === id);
    if (u) u.password_hash = hash;
    return { rows: [], rowCount: u ? 1 : 0 };
  }

  // INSERT INTO password_resets
  m = match(trimmed, /^INSERT INTO password_resets/i);
  if (m) {
    const [user_id, token_hash, expires_at] = params as [number, string, Date];
    const id = state.nextId.resetTokens++;
    const t = { id, user_id, token_hash, expires_at, used_at: null };
    state.resetTokens.push(t);
    return { rows: [{ id } as unknown as RowBag], rowCount: 1 };
  }

  // SELECT FROM password_resets WHERE id = $1 AND used_at IS NULL AND expires_at > now()
  m = match(trimmed, /SELECT .* FROM password_resets WHERE id = \$(\d+)/i);
  if (m) {
    const id = Number(params[Number(m[1]) - 1]);
    const t = state.resetTokens.find((x) => x.id === id && !x.used_at && x.expires_at > new Date());
    return { rows: t ? [t as unknown as RowBag] : [], rowCount: t ? 1 : 0 };
  }

  // UPDATE password_resets SET used_at = now() WHERE id = $1
  m = match(trimmed, /UPDATE password_resets SET used_at = now\(\) WHERE id = \$(\d+)/i);
  if (m) {
    const id = Number(params[Number(m[1]) - 1]);
    const t = state.resetTokens.find((x) => x.id === id);
    if (t) t.used_at = new Date();
    return { rows: [], rowCount: t ? 1 : 0 };
  }

  // Default: empty result (so tests fail loudly if they hit unhandled SQL)
  return { rows: [], rowCount: 0 };
}

export const poolMock = {
  query: jest.fn((sql: string, params: unknown[] = []) => {
    if (handler) return handler(params);
    return Promise.resolve(defaultHandler(sql, params));
  }),
  connect: jest.fn(async () => {
    const client = {
      query: jest.fn((sql: string, params: unknown[] = []) => {
        if (handler) return Promise.resolve(handler(params));
        return Promise.resolve(defaultHandler(sql, params));
      }),
      release: () => undefined,
    };
    return client;
  }),
};
