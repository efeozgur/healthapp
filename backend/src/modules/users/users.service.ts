import { pool } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import type { PublicUser } from '../auth/auth.service.js';
import { getUserById } from '../auth/auth.service.js';
import type { UpdateProfileInput } from './users.schema.js';

export async function updateProfile(
  userId: number,
  input: UpdateProfileInput
): Promise<PublicUser> {
  const sets: string[] = [];
  const params: unknown[] = [];
  let idx = 1;

  function addSet(col: string, val: unknown): void {
    sets.push(`${col} = $${idx}`);
    params.push(val);
    idx++;
  }

  if (input.displayName !== undefined) addSet('display_name', input.displayName);
  if (input.locale !== undefined) addSet('locale', input.locale);
  if (input.theme !== undefined) addSet('theme', input.theme);
  if (input.units !== undefined) addSet('units', input.units);

  if (sets.length === 0) {
    const u = await getUserById(userId);
    if (!u) throw new AppError(404, 'NOT_FOUND', 'User not found');
    return u;
  }

  addSet('updated_at', 'now()');
  params.push(userId);

  await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = $${idx}`, params);

  const updated = await getUserById(userId);
  if (!updated) throw new AppError(404, 'NOT_FOUND', 'User not found');
  return updated;
}

/**
 * Soft delete the user. Cascade-revoke refresh tokens; categories/records are
 * left in place so an accidental delete can theoretically be recovered by an
 * admin (out of scope for the SPA, but a future safety net).
 */
export async function softDeleteUser(userId: number, password: string): Promise<void> {
  const result = await pool.query<{ password_hash: string }>(
    'SELECT password_hash FROM users WHERE id = $1 AND deleted_at IS NULL',
    [userId]
  );
  const row = result.rows[0];
  if (!row) throw new AppError(404, 'NOT_FOUND', 'User not found');

  // Verify password to prevent account hijack via XSS / stolen access token.
  const bcrypt = await import('bcrypt');
  const ok = await bcrypt.compare(password, row.password_hash);
  if (!ok) throw new AppError(401, 'INVALID_PASSWORD', 'Password is incorrect');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE users SET deleted_at = now() WHERE id = $1', [userId]);
    await client.query(
      'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId]
    );
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
