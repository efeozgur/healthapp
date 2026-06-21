import { pool } from '../../db/pool.js';
import { cached } from '../../utils/cache.js';

interface SummaryResult {
  totalRecords: number;
  recordsInRange: number;
  avgWeightKg: string | null;
  latestWeightKg: string | null;
  latestBmi: string | null;
  latestDate: string | null;
  startWeightKg: string | null;
  weightChangeKg: string | null;
  weightChangePct: string | null;
}

interface TrendPoint {
  date: string;
  value: number;
}

interface DistributionBucket {
  categoryId: number | null;
  name: string;
  color: string | null;
  count: number;
}

interface BmiDistribution {
  underweight: number;
  normal: number;
  overweight: number;
  obese: number;
}

const TTL = 60; // seconds

function rangeKey(userId: number, range: number, suffix: string): string {
  return `analytics:${userId}:${range}d:${suffix}`;
}

export async function getSummary(userId: number, rangeDays: number): Promise<SummaryResult> {
  return cached(rangeKey(userId, rangeDays, 'summary'), TTL, async () => {
    const overall = await pool.query<{
      total_records: string;
      avg_weight: string | null;
      latest_weight: string | null;
      latest_bmi: string | null;
      latest_date: Date | null;
      start_weight: string | null;
    }>(
      `SELECT
         COUNT(*)::text AS total_records,
         AVG(weight_kg)::text AS avg_weight,
         (SELECT weight_kg FROM records WHERE user_id = $1 ORDER BY record_date DESC, id DESC LIMIT 1) AS latest_weight,
         (SELECT bmi FROM records WHERE user_id = $1 ORDER BY record_date DESC, id DESC LIMIT 1) AS latest_bmi,
         (SELECT record_date FROM records WHERE user_id = $1 ORDER BY record_date DESC, id DESC LIMIT 1) AS latest_date,
         (SELECT weight_kg FROM records WHERE user_id = $1 AND record_date >= CURRENT_DATE - $2::int ORDER BY record_date ASC, id ASC LIMIT 1) AS start_weight
       FROM records
       WHERE user_id = $1`,
      [userId, rangeDays]
    );

    const inRange = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM records WHERE user_id = $1 AND record_date >= CURRENT_DATE - $2::int`,
      [userId, rangeDays]
    );

    const r = overall.rows[0];
    const latestW = r.latest_weight ? Number(r.latest_weight) : null;
    const startW = r.start_weight ? Number(r.start_weight) : null;
    const changeKg = latestW != null && startW != null ? latestW - startW : null;
    const changePct =
      latestW != null && startW != null && startW !== 0 ? (changeKg! / startW) * 100 : null;

    return {
      totalRecords: Number(r.total_records),
      recordsInRange: Number(inRange.rows[0].count),
      avgWeightKg: r.avg_weight,
      latestWeightKg: r.latest_weight,
      latestBmi: r.latest_bmi,
      latestDate: r.latest_date ? r.latest_date.toISOString().slice(0, 10) : null,
      startWeightKg: r.start_weight,
      weightChangeKg: changeKg != null ? changeKg.toFixed(2) : null,
      weightChangePct: changePct != null ? changePct.toFixed(1) : null,
    };
  });
}

export async function getTrends(
  userId: number,
  rangeDays: number,
  metric: 'weight' | 'bmi'
): Promise<TrendPoint[]> {
  return cached(rangeKey(userId, rangeDays, `trends:${metric}`), TTL, async () => {
    const col = metric === 'weight' ? 'weight_kg' : 'bmi';
    const res = await pool.query<{ bucket: Date; avg_value: string }>(
      `SELECT
         date_trunc('day', record_date)::date AS bucket,
         AVG(${col})::text AS avg_value
       FROM records
       WHERE user_id = $1
         AND record_date >= CURRENT_DATE - $2::int
         AND ${col} IS NOT NULL
       GROUP BY bucket
       ORDER BY bucket ASC`,
      [userId, rangeDays]
    );

    return res.rows.map((r) => ({
      date: r.bucket.toISOString().slice(0, 10),
      value: Number(r.avg_value),
    }));
  });
}

export async function getCategoryDistribution(
  userId: number,
  rangeDays: number
): Promise<DistributionBucket[]> {
  return cached(rangeKey(userId, rangeDays, 'dist:cat'), TTL, async () => {
    const res = await pool.query<{
      category_id: string | null;
      name: string | null;
      color: string | null;
      count: string;
    }>(
      `SELECT
         r.category_id,
         c.name,
         c.color,
         COUNT(*)::text AS count
       FROM records r
       LEFT JOIN categories c ON c.id = r.category_id
       WHERE r.user_id = $1
         AND r.record_date >= CURRENT_DATE - $2::int
       GROUP BY r.category_id, c.name, c.color
       ORDER BY COUNT(*) DESC`,
      [userId, rangeDays]
    );

    return res.rows.map((r) => ({
      categoryId: r.category_id ? Number(r.category_id) : null,
      name: r.name ?? 'Uncategorized',
      color: r.color,
      count: Number(r.count),
    }));
  });
}

export async function getBmiDistribution(
  userId: number,
  rangeDays: number
): Promise<BmiDistribution> {
  return cached(rangeKey(userId, rangeDays, 'dist:bmi'), TTL, async () => {
    const res = await pool.query<{ bucket: string; count: string }>(
      `SELECT
         CASE
           WHEN bmi < 18.5 THEN 'underweight'
           WHEN bmi < 25   THEN 'normal'
           WHEN bmi < 30   THEN 'overweight'
           ELSE 'obese'
         END AS bucket,
         COUNT(*)::text AS count
       FROM records
       WHERE user_id = $1
         AND record_date >= CURRENT_DATE - $2::int
         AND bmi IS NOT NULL
       GROUP BY bucket`,
      [userId, rangeDays]
    );

    const out: BmiDistribution = { underweight: 0, normal: 0, overweight: 0, obese: 0 };
    for (const r of res.rows) {
      out[r.bucket as keyof BmiDistribution] = Number(r.count);
    }
    return out;
  });
}
