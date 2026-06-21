import { Readable } from 'node:stream';
import Papa from 'papaparse';
import { pool } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { importRowSchema, type ImportRow, type ImportMode } from './importExport.schema.js';

interface ExportFilters {
  from?: string;
  to?: string;
}

interface ExportRow {
  recordDate: string;
  heightCm: string | null;
  weightKg: string | null;
  bmi: string | null;
  categoryName: string | null;
  notes: string | null;
}

const EXPORT_SELECT = `
  SELECT
    to_char(r.record_date, 'YYYY-MM-DD') AS "recordDate",
    r.height_cm                  AS "heightCm",
    r.weight_kg                  AS "weightKg",
    r.bmi                        AS "bmi",
    c.name                       AS "categoryName",
    r.notes                      AS "notes"
  FROM records r
  LEFT JOIN categories c ON c.id = r.category_id
`;

/** Stream the user's records as CSV (or JSON array) filtered by date range. */
export async function exportRecords(
  userId: number,
  format: 'csv' | 'json',
  filters: ExportFilters
): Promise<{ stream: Readable; filename: string; contentType: string }> {
  const where: string[] = ['r.user_id = $1'];
  const params: unknown[] = [userId];
  if (filters.from) {
    params.push(filters.from);
    where.push(`r.record_date >= $${params.length}`);
  }
  if (filters.to) {
    params.push(filters.to);
    where.push(`r.record_date <= $${params.length}`);
  }
  const sql = `${EXPORT_SELECT} WHERE ${where.join(' AND ')} ORDER BY r.record_date DESC, r.id DESC`;

  const { rows } = await pool.query<ExportRow>(sql, params);
  const dateTag = new Date().toISOString().slice(0, 10);

  if (format === 'json') {
    const payload = JSON.stringify(rows, null, 2);
    return {
      stream: Readable.from([payload]),
      filename: `health-records-${dateTag}.json`,
      contentType: 'application/json; charset=utf-8',
    };
  }

  // CSV: use papaparse to get a clean string with proper escaping
  const csv = Papa.unparse(rows, { header: true, newline: '\r\n' });
  return {
    stream: Readable.from([csv]),
    filename: `health-records-${dateTag}.csv`,
    contentType: 'text/csv; charset=utf-8',
  };
}

interface ImportError {
  line: number;
  code: string;
  message: string;
}

interface ImportResult {
  valid: number;
  imported: number;
  errors: ImportError[];
  mode: ImportMode;
}

/**
 * Parse CSV/JSON text into rows. Returns rows and per-line errors.
 * CSV: 1-indexed lines where line 1 is the header.
 * JSON: array of objects; if top-level is array, line index is the array index.
 */
function parseInput(text: string, format: 'csv' | 'json'): { rows: unknown[]; errors: ImportError[] } {
  if (format === 'json') {
    try {
      const data = JSON.parse(text);
      if (!Array.isArray(data)) {
        return { rows: [], errors: [{ line: 0, code: 'errors.INVALID_JSON', message: 'Top-level value must be an array' }] };
      }
      return { rows: data, errors: [] };
    } catch (e) {
      return { rows: [], errors: [{ line: 0, code: 'errors.INVALID_JSON', message: (e as Error).message }] };
    }
  }

  // CSV
  const parsed = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
  });
  const errors: ImportError[] = parsed.errors.map((e) => ({
    line: (e.row ?? 0) + 2, // +1 for header, +1 for 1-indexed
    code: e.code,
    message: e.message,
  }));
  return { rows: parsed.data, errors };
}

/**
 * Import records. In merge mode, conflicts on (user_id, record_date, category_id)
 * are upserted. In replace mode, the user's existing records are wiped first.
 *
 * Validation runs row-by-row; rows that fail are reported in `errors` and
 * skipped. Transactional: either all-or-nothing for valid rows.
 */
export async function importRecords(
  userId: number,
  text: string,
  format: 'csv' | 'json',
  mode: ImportMode
): Promise<ImportResult> {
  const { rows: rawRows, errors: parseErrors } = parseInput(text, format);

  // Validate every row and collect (index, row) pairs that pass
  const validated: Array<{ idx: number; row: ImportRow }> = [];
  const errors: ImportError[] = [...parseErrors];
  rawRows.forEach((raw, idx) => {
    const lineNumber = format === 'csv' ? idx + 2 : idx + 1; // +2 for header+1-index, +1 for json array index
    const result = importRowSchema.safeParse(raw);
    if (!result.success) {
      const issue = result.error.issues[0];
      errors.push({
        line: lineNumber,
        code: 'errors.INVALID_ROW',
        message: issue ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid row',
      });
      return;
    }
    validated.push({ idx, row: result.data });
  });

  if (validated.length === 0) {
    return { valid: 0, imported: 0, errors, mode };
  }

  const client = await pool.connect();
  let imported = 0;
  try {
    await client.query('BEGIN');

    if (mode === 'replace') {
      await client.query('DELETE FROM records WHERE user_id = $1', [userId]);
    }

    // Cache categories by name (lower) → id
    const catCache = new Map<string, number>();
    const catRows = await client.query<{ id: string; name: string }>(
      'SELECT id, name FROM categories WHERE user_id = $1',
      [userId]
    );
    catRows.rows.forEach((r) => catCache.set(r.name.toLowerCase(), Number(r.id)));

    async function ensureCategoryId(name: string | null | undefined): Promise<number | null> {
      if (!name) return null;
      const key = name.toLowerCase();
      if (catCache.has(key)) return catCache.get(key)!;
      // Create on-the-fly
      const ins = await client.query<{ id: string }>(
        'INSERT INTO categories (user_id, name) VALUES ($1, $2) RETURNING id',
        [userId, name]
      );
      const id = Number(ins.rows[0].id);
      catCache.set(key, id);
      return id;
    }

    for (const { row } of validated) {
      const categoryId = await ensureCategoryId(row.categoryName ?? null);
      await client.query(
        `INSERT INTO records (user_id, record_date, height_cm, weight_kg, category_id, notes)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id, record_date, category_id) DO UPDATE SET
           height_cm = EXCLUDED.height_cm,
           weight_kg = EXCLUDED.weight_kg,
           notes     = EXCLUDED.notes,
           updated_at = now()`,
        [
          userId,
          row.recordDate,
          row.heightCm || null,
          row.weightKg || null,
          categoryId,
          row.notes || null,
        ]
      );
      imported++;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw new AppError(500, 'errors.IMPORT_FAILED', (err as Error).message);
  } finally {
    client.release();
  }

  return {
    valid: validated.length,
    imported,
    errors,
    mode,
  };
}
