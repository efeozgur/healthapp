import { z } from 'zod';

export const rangeSchema = z.coerce.number().int().positive().max(3650).default(30);
export type RangeDays = number;

export const trendMetricSchema = z.enum(['weight', 'bmi']).default('weight');
export type TrendMetric = z.infer<typeof trendMetricSchema>;

export const trendsQuerySchema = z.object({
  range: rangeSchema,
  metric: trendMetricSchema,
});
export type TrendsQuery = z.infer<typeof trendsQuerySchema>;

export const summaryQuerySchema = z.object({
  range: rangeSchema,
});
export type SummaryQuery = z.infer<typeof summaryQuerySchema>;

export const distributionQuerySchema = z.object({
  range: rangeSchema,
});
export type DistributionQuery = z.infer<typeof distributionQuerySchema>;
