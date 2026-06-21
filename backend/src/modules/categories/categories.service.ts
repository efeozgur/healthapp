import { pool } from '../../db/pool.js';
import { ConflictError, NotFoundError } from '../../middleware/errorHandler.js';

export interface Category {
  id: number;
  name: string;
  color: string;
  icon: string | null;
  createdAt: string;
}

interface CategoryRow {
  id: string;
  name: string;
  color: string;
  icon: string | null;
  created_at: Date;
}

function rowToCategory(row: CategoryRow): Category {
  return {
    id: Number(row.id),
    name: row.name,
    color: row.color,
    icon: row.icon,
    createdAt: row.created_at.toISOString(),
  };
}

export async function seedDefaultsForUser(userId: number): Promise<void> {
  const defaults = [
    { name: 'General', color: '#64748b', icon: 'activity' },
    { name: 'Sport', color: '#10b981', icon: 'dumbbell' },
    { name: 'Sleep', color: '#6366f1', icon: 'moon' },
    { name: 'Blood Pressure', color: '#ef4444', icon: 'heart' },
  ];
  for (const c of defaults) {
    await pool.query(
      `INSERT INTO categories (user_id, name, color, icon)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, name) DO NOTHING`,
      [userId, c.name, c.color, c.icon]
    );
  }
}

export async function listCategories(userId: number): Promise<Category[]> {
  const result = await pool.query<CategoryRow>(
    `SELECT id, name, color, icon, created_at
     FROM categories WHERE user_id = $1 ORDER BY name ASC`,
    [userId]
  );
  return result.rows.map(rowToCategory);
}

export async function createCategory(
  userId: number,
  input: { name: string; color?: string; icon?: string }
): Promise<Category> {
  try {
    const result = await pool.query<CategoryRow>(
      `INSERT INTO categories (user_id, name, color, icon)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, color, icon, created_at`,
      [userId, input.name, input.color ?? '#64748b', input.icon ?? null]
    );
    return rowToCategory(result.rows[0]);
  } catch (err) {
    const e = err as { code?: string };
    if (e.code === '23505') {
      throw new ConflictError('Category name already exists');
    }
    throw err;
  }
}

export async function updateCategory(
  userId: number,
  id: number,
  input: { name?: string; color?: string; icon?: string | null }
): Promise<Category> {
  const existing = await pool.query<{ id: string }>(
    `SELECT id FROM categories WHERE id = $1 AND user_id = $2`,
    [id, userId]
  );
  if (!existing.rowCount) throw new NotFoundError('Category');

  const result = await pool.query<CategoryRow>(
    `UPDATE categories
     SET name = COALESCE($3, name),
         color = COALESCE($4, color),
         icon = CASE WHEN $5::boolean THEN $6 ELSE icon END
     WHERE id = $1 AND user_id = $2
     RETURNING id, name, color, icon, created_at`,
    [id, userId, input.name ?? null, input.color ?? null, input.icon !== undefined, input.icon ?? null]
  );
  return rowToCategory(result.rows[0]);
}

export async function deleteCategory(userId: number, id: number): Promise<void> {
  const result = await pool.query(
    `DELETE FROM categories WHERE id = $1 AND user_id = $2`,
    [id, userId]
  );
  if (!result.rowCount) throw new NotFoundError('Category');
}
