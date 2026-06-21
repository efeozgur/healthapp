import { pool } from '../../db/pool.js';
import { NotFoundError, AppError } from '../../middleware/errorHandler.js';
import type { ListRecordsQuery } from './records.schema.js';

export interface HealthRecord {
  id: number;
  userId: number;
  recordDate: string;
  heightCm: string | null;
  weightKg: string | null;
  bmi: string | null;
  categoryId: number | null;
  metrics: Record<string, unknown>;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RecordRow {
  id: string;
  user_id: string;
  record_date: Date;
  height_cm: string | null;
  weight_kg: string | null;
  bmi: string | null;
  category_id: string | null;
  metrics: Record<string, unknown>;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

function rowToRecord(row: RecordRow): HealthRecord {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    recordDate: row.record_date.toISOString().slice(0, 10),
    heightCm: row.height_cm,
    weightKg: row.weight_kg,
    bmi: row.bmi,
    categoryId: row.category_id ? Number(row.category_id) : null,
    metrics: row.metrics,
    notes: row.notes,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const SELECT_RECORD = `
  SELECT id, user_id, record_date, height_cm, weight_kg, bmi,
         category_id, metrics, notes, created_at, updated_at
  FROM records
`;

export async function listRecords(
  userId: number,
  q: ListRecordsQuery
): Promise<{ data: HealthRecord[]; total: number }> {
  const filters: string[] = ['user_id = $1'];
  const params: unknown[] = [userId];

  if (q.from) {
    params.push(q.from);
    filters.push(`record_date >= $${params.length}`);
  }
  if (q.to) {
    params.push(q.to);
    filters.push(`record_date <= $${params.length}`);
  }
  if (q.categoryId) {
    params.push(q.categoryId);
    filters.push(`category_id = $${params.length}`);
  }
  if (q.q) {
    params.push(`%${q.q}%`);
    filters.push(`notes ILIKE $${params.length}`);
  }

  const where = `WHERE ${filters.join(' AND ')}`;
  const order = q.sort === 'date_asc' ? 'record_date ASC' : 'record_date DESC, id DESC';

  // Count
  const countRes = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM records ${where}`,
    params
  );
  const total = Number(countRes.rows[0].count);

  // Page
  const offset = (q.page - 1) * q.pageSize;
  params.push(q.pageSize, offset);
  const dataRes = await pool.query<RecordRow>(
    `${SELECT_RECORD} ${where} ORDER BY ${order}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return { data: dataRes.rows.map(rowToRecord), total };
}

export async function getRecord(userId: number, id: number): Promise<HealthRecord> {
  const res = await pool.query<RecordRow>(`${SELECT_RECORD} WHERE id = $1 AND user_id = $2`, [
    id,
    userId,
  ]);
  if (!res.rowCount) throw new NotFoundError('Record');
  return rowToRecord(res.rows[0]);
}

async function verifyCategoryBelongsToUser(
  userId: number,
  categoryId: number | null | undefined
): Promise<void> {
  if (categoryId == null) return;
  const res = await pool.query<{ id: string }>(
    `SELECT id FROM categories WHERE id = $1 AND user_id = $2`,
    [categoryId, userId]
  );
  if (!res.rowCount) {
    throw new AppError(400, 'errors.INVALID_CATEGORY');
  }
}

export async function createRecord(
  userId: number,
  input: {
    recordDate: string;
    heightCm?: string | null;
    weightKg?: string | null;
    categoryId?: number | null;
    metrics?: Record<string, unknown>;
    notes?: string | null;
  }
): Promise<HealthRecord> {
  await verifyCategoryBelongsToUser(userId, input.categoryId);

  try {
    const res = await pool.query<RecordRow>(
      `INSERT INTO records
         (user_id, record_date, height_cm, weight_kg, category_id, metrics, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, user_id, record_date, height_cm, weight_kg, bmi,
                 category_id, metrics, notes, created_at, updated_at`,
      [
        userId,
        input.recordDate,
        input.heightCm ?? null,
        input.weightKg ?? null,
        input.categoryId ?? null,
        JSON.stringify(input.metrics ?? {}),
        input.notes ?? null,
      ]
    );
    return rowToRecord(res.rows[0]);
  } catch (err) {
    const e = err as { code?: string };
    if (e.code === '23505') {
      throw new AppError(409, 'errors.DUPLICATE_RECORD');
    }
    throw err;
  }
}

export async function updateRecord(
  userId: number,
  id: number,
  input: {
    recordDate?: string;
    heightCm?: string | null;
    weightKg?: string | null;
    categoryId?: number | null;
    metrics?: Record<string, unknown>;
    notes?: string | null;
  }
): Promise<HealthRecord> {
  // Ensure the record exists & belongs to the user
  await getRecord(userId, id);

  if (input.categoryId !== undefined && input.categoryId !== null) {
    await verifyCategoryBelongsToUser(userId, input.categoryId);
  }

  const sets: string[] = [];
  const params: unknown[] = [];
  let idx = 1;

  function addSet(col: string, val: unknown): void {
    sets.push(`${col} = $${idx}`);
    params.push(val);
    idx++;
  }

  if (input.recordDate !== undefined) addSet('record_date', input.recordDate);
  if (input.heightCm !== undefined) addSet('height_cm', input.heightCm);
  if (input.weightKg !== undefined) addSet('weight_kg', input.weightKg);
  if (input.categoryId !== undefined) addSet('category_id', input.categoryId);
  if (input.metrics !== undefined) addSet('metrics', JSON.stringify(input.metrics));
  if (input.notes !== undefined) addSet('notes', input.notes);

  if (sets.length === 0) {
    return getRecord(userId, id);
  }

  addSet('updated_at', 'now()');
  params.push(id, userId);

  try {
    const res = await pool.query<RecordRow>(
      `UPDATE records SET ${sets.join(', ')}
       WHERE id = $${idx++} AND user_id = $${idx}
       RETURNING id, user_id, record_date, height_cm, weight_kg, bmi,
                 category_id, metrics, notes, created_at, updated_at`,
      params
    );
    if (!res.rowCount) throw new NotFoundError('Record');
    return rowToRecord(res.rows[0]);
  } catch (err) {
    const e = err as { code?: string };
    if (e.code === '23505') {
      throw new AppError(409, 'errors.DUPLICATE_RECORD');
    }
    throw err;
  }
}

export async function deleteRecord(userId: number, id: number): Promise<void> {
  const res = await pool.query(`DELETE FROM records WHERE id = $1 AND user_id = $2`, [id, userId]);
  if (!res.rowCount) throw new NotFoundError('Record');
}

export async function bulkDeleteRecords(userId: number, ids: number[]): Promise<number> {
  const res = await pool.query(
    `DELETE FROM records WHERE user_id = $1 AND id = ANY($2::bigint[])`,
    [userId, ids]
  );
  return res.rowCount ?? 0;
}
